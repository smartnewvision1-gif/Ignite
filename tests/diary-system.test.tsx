// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiarySystemApp } from '../src/components/diary/DiarySystemApp';
import { LessonCompleteModal } from '../src/components/diary/LessonCompleteModal';
import {
  buildLessonWhatsAppMessage,
  buildLessonWhatsAppUrl,
} from '../src/lib/diaryNotifications';
import * as diaryDataService from '../src/lib/diaryDataService';
import {
  LESSON_GRADING_OPTIONS,
  LESSON_STATUS_DROPDOWN,
  LESSON_TYPE_OPTIONS,
} from '../src/types/diarySystem';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Multi-Instructor Diary System', () => {
  it('builds exact WhatsApp confirmation & completed recap links', () => {
    const bookedUrl = buildLessonWhatsAppUrl({
      eventType: 'booked',
      learnerName: 'Angela Bello',
      learnerEmail: 'angela@example.com',
      learnerPhone: '07700 900123',
      instructorName: 'Mohammed Khan',
      date: '2026-12-30',
      time: '10:00',
      durationHours: 2,
      pickupAddress: '12 High St',
      postcode: 'CV1 2GT',
    });
    expect(bookedUrl).toContain('https://wa.me/447700900123?text=');
    expect(decodeURIComponent(bookedUrl)).toContain('CONFIRMED');
    expect(decodeURIComponent(bookedUrl)).toContain('2026-12-30');

    const completedMsg = buildLessonWhatsAppMessage({
      eventType: 'completed',
      learnerName: 'Angela Bello',
      learnerEmail: 'angela@example.com',
      learnerPhone: '07700900123',
      instructorName: 'Mohammed Khan',
      date: '2026-12-30',
      time: '10:00',
      durationHours: 2,
      lessonType: 'Roundabouts',
      grading: 'Prompted',
      comment: 'Strong lane discipline today!',
    });
    expect(completedMsg).toContain('Lesson Type: Roundabouts');
    expect(completedMsg).toContain('Progress Grading: Prompted');
    expect(completedMsg).toContain('Strong lane discipline today!');
  });

  it('exposes all required Lesson Complete dropdown options and triggers AI Recap + Save', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        headline: 'Great progress on roundabouts',
        recapMessage: 'Very calm approach speeds and mirror checks.',
        takeaways: ['Smooth clutch control', 'Good lane selection'],
        nextFocus: 'Independent driving with sat-nav',
      }),
    } as Response);

    const onSaveLesson = vi.fn().mockResolvedValue({
      emailMessage: 'Email sent via Resend.',
      whatsappUrl: 'https://wa.me/447700900123?text=Recap',
    });

    render(
      <LessonCompleteModal
        lesson={{
          id: 'les-1',
          instructorId: 'inst-1',
          learnerId: 'stu-1',
          learnerName: 'Angela Bello',
          date: '2026-12-30',
          time: '10:00',
          durationHours: 2,
          status: 'booked',
          lessonType: 'Roundabouts',
          grading: 'Guided',
          notes: 'Needs earlier braking',
          aiRecap: null,
          pickupAddress: '12 High St',
          postcode: 'CV1 2GT',
        }}
        learner={{
          id: 'stu-1',
          instructorId: 'inst-1',
          fullName: 'Angela Bello',
          address: '12 High St',
          postcode: 'CV1 2GT',
          phone: '07700 900123',
          email: 'angela@example.com',
          transmission: 'Manual',
          notes: '',
          dateAdded: '2026-12-01',
        }}
        instructorName="Mohammed Khan"
        isAdmin={false}
        onClose={vi.fn()}
        onSaveLesson={onSaveLesson}
      />
    );

    expect(LESSON_STATUS_DROPDOWN.map((o) => o.label)).toEqual([
      'LESSON TAKEN',
      'CANCELLED',
      'NO SHOW',
      'BOOKED',
    ]);
    expect(LESSON_TYPE_OPTIONS.length).toBe(12);
    expect(LESSON_GRADING_OPTIONS).toEqual(['Introduced', 'Guided', 'Prompted', 'Independent']);

    fireEvent.click(screen.getByRole('button', { name: /Generate AI Lesson Recap/i }));
    await waitFor(() => {
      expect(screen.getByDisplayValue(/Great progress on roundabouts/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mark completed' }));
    await waitFor(() => {
      expect(onSaveLesson).toHaveBeenCalledWith(
        expect.objectContaining({
          lessonId: 'les-1',
          eventType: 'completed',
          rebookAfter: false,
        })
      );
      expect(screen.getByRole('link', { name: /Send WhatsApp to Learner/i })).toBeInTheDocument();
    });
  });

  it('enforces role-based UI: hides Admin & Security and instructor switcher for instructor role', async () => {
    vi.spyOn(diaryDataService, 'isDiarySupabaseLive').mockReturnValue(false);
    render(<DiarySystemApp />);

    // Email/password login screen shown first (no shared PIN lock screen)
    expect(await screen.findByText('Sign in to your diary')).toBeInTheDocument();

    // Enter preview as Instructor
    fireEvent.click(screen.getByRole('button', { name: /Preview as Instructor/i }));
    await waitFor(() => {
      expect(screen.getByText('My Driving Diary')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Admin & Security' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Switch instructor diary')).not.toBeInTheDocument();

    // Sign out and enter as Admin
    fireEvent.click(screen.getAllByRole('button', { name: /Sign Out/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('Sign in to your diary')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Preview as Admin/i }));
    await waitFor(() => {
      expect(screen.getByText('School Driving Diary')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Admin & Security' })).toBeInTheDocument();
    expect(screen.getByLabelText('Switch instructor diary')).toBeInTheDocument();
  });
});
