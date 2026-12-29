import { getApiUrl } from './portalConfig';
import { buildWhatsAppDirectUrl } from './whatsappDebrief';
import type { DiaryNotificationEvent } from '../types/diarySystem';

export interface LessonNotificationPayload {
  eventType: DiaryNotificationEvent;
  learnerName: string;
  learnerEmail: string;
  learnerPhone: string;
  instructorName: string;
  date: string;
  time: string;
  durationHours: number;
  pickupAddress?: string;
  postcode?: string;
  lessonType?: string | null;
  grading?: string | null;
  comment?: string | null;
  previousDate?: string;
  previousTime?: string;
}

export interface EmailSendResult {
  sent: boolean;
  mode: 'resend' | 'missing_api_key' | 'failed' | 'skipped';
  message: string;
}

export function buildLessonWhatsAppMessage(payload: LessonNotificationPayload): string {
  const firstName = (payload.learnerName || 'there').trim().split(/\s+/)[0] || 'there';
  const durationLabel = `${payload.durationHours}h`;
  const lines: string[] = [];

  if (payload.eventType === 'booked') {
    lines.push(
      `Hi ${firstName}! Your driving lesson with Ignite Driving Academy is CONFIRMED.`,
      '',
      `Instructor: ${payload.instructorName}`,
      `Date: ${payload.date}`,
      `Time: ${payload.time} (${durationLabel})`
    );
    if (payload.pickupAddress || payload.postcode) {
      lines.push(`Pickup: ${[payload.pickupAddress, payload.postcode].filter(Boolean).join(', ')}`);
    }
    if (payload.comment?.trim()) {
      lines.push('', `Notes: ${payload.comment.trim()}`);
    }
    lines.push('', 'Need to reschedule? Please give at least 24 hours’ notice. See you then!');
  } else if (payload.eventType === 'amended') {
    lines.push(
      `Hi ${firstName}, your Ignite Driving Academy driving lesson has been UPDATED.`,
      ''
    );
    if (payload.previousDate) {
      lines.push(
        `Previous: ${payload.previousDate}${payload.previousTime ? ` at ${payload.previousTime}` : ''}`
      );
    }
    lines.push(
      `New Date: ${payload.date}`,
      `New Time: ${payload.time} (${durationLabel})`,
      `Instructor: ${payload.instructorName}`
    );
    if (payload.comment?.trim()) {
      lines.push('', `Notes: ${payload.comment.trim()}`);
    }
    lines.push('', 'Please reply to confirm this new slot works for you.');
  } else if (payload.eventType === 'cancelled') {
    lines.push(
      `Hi ${firstName}, your Ignite Driving Academy lesson on ${payload.date} at ${payload.time} (${durationLabel}) with ${payload.instructorName} has been CANCELLED.`
    );
    if (payload.comment?.trim()) {
      lines.push('', `Note: ${payload.comment.trim()}`);
    }
    lines.push('', 'Please reply whenever you are ready to book your next lesson.');
  } else if (payload.eventType === 'no_show') {
    lines.push(
      `Hi ${firstName}, your lesson on ${payload.date} at ${payload.time} (${durationLabel}) with ${payload.instructorName} was marked as a missed lesson / no show.`
    );
    if (payload.comment?.trim()) {
      lines.push('', `Note: ${payload.comment.trim()}`);
    }
    lines.push('', 'Please message us if you need to rebook or discuss this.');
  } else {
    lines.push(
      `Well done today ${firstName}! Here is your Ignite Driving Academy lesson recap:`,
      '',
      `Instructor: ${payload.instructorName}`,
      `Date: ${payload.date} · ${payload.time} (${durationLabel})`
    );
    if (payload.lessonType) lines.push(`Lesson Type: ${payload.lessonType}`);
    if (payload.grading) lines.push(`Progress Grading: ${payload.grading}`);
    if (payload.comment?.trim()) {
      lines.push('', `Recap & Next Steps:`, payload.comment.trim());
    }
    lines.push('', 'Keep up the great work — see you on your next lesson!');
  }

  return lines.join('\n');
}

export function buildLessonWhatsAppUrl(payload: LessonNotificationPayload): string {
  const message = buildLessonWhatsAppMessage(payload);
  return buildWhatsAppDirectUrl(payload.learnerPhone, message);
}

export async function sendLessonNotificationEmail(
  payload: LessonNotificationPayload,
  authToken: string | null
): Promise<EmailSendResult> {
  if (!payload.learnerEmail || !payload.learnerEmail.includes('@')) {
    return { sent: false, mode: 'skipped', message: 'No valid email saved for this learner. Send via WhatsApp instead.' };
  }
  if (!authToken) {
    return {
      sent: false,
      mode: 'skipped',
      message: 'Preview mode — connect Supabase & RESEND_API_KEY to send automatic emails. Use WhatsApp button now.',
    };
  }
  try {
    const res = await fetch(getApiUrl('/api/diary-notifications/lesson-email'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        eventType: payload.eventType,
        learnerName: payload.learnerName,
        learnerEmail: payload.learnerEmail,
        instructorName: payload.instructorName,
        date: payload.date,
        time: payload.time,
        durationHours: payload.durationHours,
        pickupAddress: payload.pickupAddress,
        postcode: payload.postcode,
        lessonType: payload.lessonType || undefined,
        grading: payload.grading || undefined,
        comment: payload.comment || undefined,
        previousDate: payload.previousDate,
        previousTime: payload.previousTime,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        mode: 'failed',
        message: (data as { error?: string }).error || 'Email could not be sent. Use WhatsApp as backup.',
      };
    }
    return {
      sent: Boolean((data as { sent?: boolean }).sent),
      mode: (data as { mode?: EmailSendResult['mode'] }).mode || 'failed',
      message: (data as { message?: string }).message || 'Notification processed.',
    };
  } catch {
    return {
      sent: false,
      mode: 'failed',
      message: 'Unable to reach email service. Use the WhatsApp button to notify the learner.',
    };
  }
}

export async function sendDirectLearnerEmail(
  params: {
    learnerName: string;
    learnerEmail: string;
    instructorName: string;
    subject: string;
    message: string;
  },
  authToken: string | null
): Promise<EmailSendResult> {
  if (!authToken) {
    return {
      sent: false,
      mode: 'skipped',
      message: 'Preview mode — connect Supabase & RESEND_API_KEY to send emails directly.',
    };
  }
  try {
    const res = await fetch(getApiUrl('/api/diary-notifications/direct-email'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        mode: 'failed',
        message: (data as { error?: string }).error || 'Could not send email.',
      };
    }
    return {
      sent: Boolean((data as { sent?: boolean }).sent),
      mode: (data as { mode?: EmailSendResult['mode'] }).mode || 'failed',
      message: (data as { message?: string }).message || 'Email processed.',
    };
  } catch {
    return {
      sent: false,
      mode: 'failed',
      message: 'Unable to reach email server.',
    };
  }
}
