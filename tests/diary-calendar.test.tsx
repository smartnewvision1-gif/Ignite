// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiaryCalendarGrid, getWeekStartMonday } from '../src/components/DiaryCalendarGrid';
import type { Instructor, LessonSlot, Student } from '../src/types';

afterEach(() => {
  cleanup();
});

const mockInstructors: Instructor[] = [
  {
    id: 'inst-1',
    name: 'Mohammed Khan',
    adiBadge: 'ADI-1',
    grade: 'A',
    zones: 'CV1–CV6',
    transmission: 'Manual',
    vehicle: 'VW Golf',
    vehicleReg: 'IG26 IGN',
    hourlyRate: 36,
    hoursThisMonth: 110,
    passRate: 92,
    rating: 5,
    payrollStatus: 'Approved',
  },
  {
    id: 'inst-2',
    name: 'Sarah Patel',
    adiBadge: 'ADI-2',
    grade: 'A',
    zones: 'CV3–CV6',
    transmission: 'Automatic',
    vehicle: 'Toyota Yaris',
    vehicleReg: 'IG26 AUT',
    hourlyRate: 38,
    hoursThisMonth: 90,
    passRate: 90,
    rating: 4.9,
    payrollStatus: 'Pending',
  },
];

const mockStudents: Student[] = [
  {
    id: 'stu-1',
    name: 'Angela Bello',
    email: 'angela@example.com',
    phone: '07700900111',
    postcode: 'CV1 2GT',
    transmission: 'Manual',
    instructorId: 'inst-1',
    nextSlot: '2026-12-28 09:30',
    hoursCompleted: 10,
    hoursBooked: 20,
    attendanceRate: 100,
    syllabusProgress: 50,
    readinessScore: 60,
    status: 'Active',
  },
  {
    id: 'stu-2',
    name: 'Trisha Chaudhry',
    email: 'trisha@example.com',
    phone: '07700900222',
    postcode: 'CV2 4AB',
    transmission: 'Automatic',
    instructorId: 'inst-2',
    nextSlot: '2026-12-28 10:00',
    hoursCompleted: 8,
    hoursBooked: 20,
    attendanceRate: 95,
    syllabusProgress: 40,
    readinessScore: 55,
    status: 'Active',
  },
];

const mockLessons: LessonSlot[] = [
  {
    id: 'les-1',
    date: '2026-12-28',
    time: '09:30',
    durationHours: 2,
    studentId: 'stu-1',
    instructorId: 'inst-1',
    pickupAddress: '12 High St',
    postcode: 'CV1 2GT',
    transmission: 'Manual',
    focusTopic: 'Roundabouts',
    mockTestDaysAway: null,
    status: 'Scheduled',
    dispatchSent: false,
  },
  {
    id: 'les-2',
    date: '2026-12-28',
    time: '10:00',
    durationHours: 1.5,
    studentId: 'stu-2',
    instructorId: 'inst-2',
    pickupAddress: '45 Park Rd',
    postcode: 'CV2 4AB',
    transmission: 'Automatic',
    focusTopic: 'Parallel parking',
    mockTestDaysAway: null,
    status: 'En Route',
    dispatchSent: true,
  },
];

describe('DiaryCalendarGrid', () => {
  it('computes Monday start dates cleanly across year boundaries', () => {
    expect(getWeekStartMonday('2026-12-30')).toBe('2026-12-28');
    expect(getWeekStartMonday('2027-01-03')).toBe('2026-12-28');
    expect(getWeekStartMonday('2027-01-04')).toBe('2027-01-04');
  });

  it('renders Week view with range heading, side-by-side overlapping blocks, and instructor title', () => {
    const onSelectLesson = vi.fn();
    const onCreateAtSlot = vi.fn();
    const onBlockCalendar = vi.fn();

    render(
      <DiaryCalendarGrid
        instructors={mockInstructors}
        students={mockStudents}
        lessons={mockLessons}
        selectedDate="2026-12-29"
        selectedInstructorId="all"
        activeLessonId="les-1"
        onSelectDate={vi.fn()}
        onSelectInstructor={vi.fn()}
        onSelectLesson={onSelectLesson}
        onBlockCalendar={onBlockCalendar}
        onCreateAtSlot={onCreateAtSlot}
      />
    );

    expect(screen.getByText('Dec 28 2026 — Jan 3 2027')).toBeInTheDocument();
    expect(screen.getByText("All Instructors' Diary")).toBeInTheDocument();

    const angelaBtn = screen.getByRole('button', { name: /Angela Bello/i });
    const trishaBtn = screen.getByRole('button', { name: /Trisha Chaudhry/i });
    expect(angelaBtn).toBeInTheDocument();
    expect(trishaBtn).toBeInTheDocument();

    // Overlapping lessons should split horizontally into 50% columns
    expect(angelaBtn.getAttribute('style')).toContain('calc(50% - 4px)');
    expect(trishaBtn.getAttribute('style')).toContain('calc(50% - 4px)');

    fireEvent.click(angelaBtn);
    expect(onSelectLesson).toHaveBeenCalledWith(mockLessons[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Add lesson on 2026-12-29 at 14:00' }));
    expect(onCreateAtSlot).toHaveBeenCalledWith('2026-12-29', '14:00', 'inst-1');

    fireEvent.click(screen.getByRole('button', { name: 'Block Calendar' }));
    expect(onBlockCalendar).toHaveBeenCalledWith('2026-12-29', 'inst-1');
  });

  it('filters lessons by selected instructor and switches between day, week, and month views', () => {
    const onSelectDate = vi.fn();
    const onSelectInstructor = vi.fn();

    render(
      <DiaryCalendarGrid
        instructors={mockInstructors}
        students={mockStudents}
        lessons={mockLessons}
        selectedDate="2026-12-28"
        selectedInstructorId="inst-2"
        activeLessonId=""
        onSelectDate={onSelectDate}
        onSelectInstructor={onSelectInstructor}
        onSelectLesson={vi.fn()}
        onBlockCalendar={vi.fn()}
        onCreateAtSlot={vi.fn()}
      />
    );

    expect(screen.getByText("Sarah Patel's Diary")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Angela Bello/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trisha Chaudhry/i })).toBeInTheDocument();

    // Switch instructor via dropdown
    fireEvent.change(screen.getByLabelText('Switch instructor diary'), {
      target: { value: 'inst-1' },
    });
    expect(onSelectInstructor).toHaveBeenCalledWith('inst-1');

    // Step forward one week
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(onSelectDate).toHaveBeenCalledWith('2027-01-04');

    // Switch to Day view
    fireEvent.click(screen.getByRole('button', { name: 'day' }));
    expect(screen.getByText('Mon 28 Dec 2026')).toBeInTheDocument();

    // Switch to Month view
    fireEvent.click(screen.getByRole('button', { name: 'month' }));
    expect(screen.getByText('December 2026')).toBeInTheDocument();
  });
});
