import type { Express, Request } from 'express';
import { z } from 'zod';

interface DiaryNotificationRouteDeps {
  isValidStaffSession: (req: Request) => boolean;
  extractBearerToken: (req: Request) => string | null;
  appendAudit: (actor: string, action: string, summary: string) => void;
  cleanText: (raw: unknown, maxLen?: number) => string;
}

const DEFAULT_BUSINESS_EMAIL = 'ignitedrivingacademyy@gmail.com';
const DEFAULT_PHONE = '0786 66 77 66 7';

function escHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LessonEventSchema = z.object({
  eventType: z.enum(['booked', 'amended', 'cancelled', 'completed', 'no_show']),
  learnerName: z.string().min(1).max(120),
  learnerEmail: z.string().email().max(180),
  instructorName: z.string().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  durationHours: z.number().positive().max(12),
  pickupAddress: z.string().max(180).optional(),
  postcode: z.string().max(16).optional(),
  lessonType: z.string().max(120).optional(),
  grading: z.string().max(60).optional(),
  comment: z.string().max(1600).optional(),
  previousDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  previousTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

const DirectEmailSchema = z.object({
  learnerName: z.string().min(1).max(120),
  learnerEmail: z.string().email().max(180),
  instructorName: z.string().min(1).max(120),
  subject: z.string().min(2).max(140),
  message: z.string().min(2).max(2000),
});

const STATUS_META: Record<
  z.infer<typeof LessonEventSchema>['eventType'],
  { badge: string; bg: string; fg: string; heading: string; intro: string }
> = {
  booked: {
    badge: 'Confirmed',
    bg: '#e0f2fe',
    fg: '#0369a1',
    heading: 'Your Driving Lesson Is Confirmed',
    intro: 'Your driving lesson has been booked in your instructor’s diary. Please review your details below:',
  },
  amended: {
    badge: 'Updated',
    bg: '#fef3c7',
    fg: '#92400e',
    heading: 'Your Driving Lesson Time Has Been Updated',
    intro: 'Your instructor has amended your upcoming driving lesson slot. Here are the updated details:',
  },
  cancelled: {
    badge: 'Cancelled',
    bg: '#fee2e2',
    fg: '#991b1b',
    heading: 'Driving Lesson Cancelled',
    intro: 'Your scheduled driving lesson below has been marked as cancelled. Please reply or WhatsApp us to arrange your next slot.',
  },
  completed: {
    badge: 'Lesson Recap',
    bg: '#d1fae5',
    fg: '#065f46',
    heading: 'Great Lesson — Here Is Your Progress Recap',
    intro: 'Well done on completing today’s driving lesson with Ignite Driving Academy! Here is your lesson summary and DVSA progress grading:',
  },
  no_show: {
    badge: 'Missed Lesson',
    bg: '#ffedd5',
    fg: '#9a3412',
    heading: 'Missed Driving Lesson Notice',
    intro: 'Your instructor recorded the following lesson slot as a missed lesson / no show. Please contact us if you need to discuss this.',
  },
};

async function verifySupabaseJwt(token: string): Promise<{ email: string; id: string } | null> {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  try {
    const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
    });
    if (!authRes.ok) return null;
    const data = (await authRes.json()) as { id?: string; email?: string };
    if (!data?.id) return null;
    return { id: data.id, email: data.email || 'instructor' };
  } catch {
    return null;
  }
}

function buildBrandedDiaryEmailHtml(params: {
  badge: string;
  badgeBg: string;
  badgeFg: string;
  heading: string;
  learnerName: string;
  intro: string;
  rows: Array<{ label: string; value: string }>;
  commentTitle?: string;
  commentBody?: string;
  instructorName: string;
}): string {
  const rowsHtml = params.rows
    .map(
      (r) => `
      <tr>
        <td style="padding:8px 0;color:#475569;border-bottom:1px solid #e0f2fe;font-size:13px;">${escHtml(r.label)}</td>
        <td style="padding:8px 0;color:#0a1b4d;font-weight:600;text-align:right;border-bottom:1px solid #e0f2fe;font-size:13px;">${escHtml(r.value)}</td>
      </tr>`
    )
    .join('');

  const commentBlock = params.commentBody?.trim()
    ? `
      <div style="margin:18px 0;background:#f0f9ff;border-left:4px solid #0284c7;border-radius:8px;padding:14px 16px;">
        <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#0369a1;">${escHtml(params.commentTitle || 'Instructor Notes & Recap')}</p>
        <p style="margin:0;font-size:14px;line-height:1.6;color:#0f172a;white-space:pre-line;">${escHtml(params.commentBody.trim())}</p>
      </div>`
    : '';

  return `<!doctype html>
<html lang="en-GB">
<body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f0f9ff;padding:24px;color:#0f172a;margin:0;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #bae6fd;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(2,132,199,0.08);">
    <div style="background:linear-gradient(135deg,#0369a1 0%,#0284c7 60%,#0a1b4d 100%);color:#ffffff;padding:22px 24px;">
      <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${escHtml(params.badgeBg)};color:${escHtml(params.badgeFg)};font-size:11px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">
        ${escHtml(params.badge)}
      </div>
      <h1 style="margin:10px 0 0;font-size:20px;line-height:1.3;color:#ffffff;">${escHtml(params.heading)}</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#e0f2fe;">Ignite Driving Academy · Coventry (CV1–CV6)</p>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 12px;">Hi <strong>${escHtml(params.learnerName)}</strong>,</p>
      <p style="margin:0 0 16px;color:#334155;">${escHtml(params.intro)}</p>
      <table style="width:100%;border-collapse:collapse;margin:12px 0;">
        ${rowsHtml}
      </table>
      ${commentBlock}
      <p style="margin:18px 0 0;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:14px;">
        Instructor: <strong style="color:#0f172a;">${escHtml(params.instructorName)}</strong> · Ignite Driving Academy<br/>
        Need to amend or cancel? Please give at least <strong>24 hours&apos; notice</strong> on ${escHtml(DEFAULT_PHONE)} (call or WhatsApp) or reply to ${escHtml(DEFAULT_BUSINESS_EMAIL)}.
      </p>
    </div>
  </div>
</body>
</html>`;
}

async function sendViaResend(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ sent: boolean; mode: 'resend' | 'missing_api_key' | 'failed'; message: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    return {
      sent: false,
      mode: 'missing_api_key',
      message: 'Saved. Add RESEND_API_KEY on the server to send emails automatically, or send via WhatsApp.',
    };
  }
  const fromAddress =
    process.env.RECEIPT_FROM_EMAIL?.trim() || 'bookings@ignitedrivingacademy.com';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        reply_to: DEFAULT_BUSINESS_EMAIL,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        sent: false,
        mode: 'failed',
        message: `Email provider returned ${res.status}. ${errText.slice(0, 100) || 'Please send via WhatsApp as backup.'}`,
      };
    }
    return {
      sent: true,
      mode: 'resend',
      message: `Email sent to ${params.to} via Resend.`,
    };
  } catch {
    return {
      sent: false,
      mode: 'failed',
      message: 'Could not reach Resend email service. Use WhatsApp as backup.',
    };
  }
}

export function mountDiaryNotificationRoutes(
  app: Express,
  deps: DiaryNotificationRouteDeps
): void {
  async function authorize(req: Request): Promise<string | null> {
    if (deps.isValidStaffSession(req)) return 'staff';
    const token = deps.extractBearerToken(req);
    if (!token) return null;
    const sbUser = await verifySupabaseJwt(token);
    if (sbUser) return sbUser.email || sbUser.id;
    return null;
  }

  app.post('/api/diary-notifications/lesson-email', async (req, res) => {
    const actor = await authorize(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required to send lesson notifications.' });
      return;
    }

    const parsed = LessonEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid lesson notification payload.', issues: parsed.error.issues });
      return;
    }

    const data = parsed.data;
    const meta = STATUS_META[data.eventType];
    const subject = `Ignite Driving Academy — ${meta.badge}: ${data.date} at ${data.time}`;
    const rows: Array<{ label: string; value: string }> = [
      { label: 'Instructor', value: deps.cleanText(data.instructorName, 120) },
      { label: 'Date', value: data.date },
      { label: 'Start Time', value: data.time },
      { label: 'Duration', value: `${data.durationHours}h` },
    ];
    if (data.eventType === 'amended' && data.previousDate) {
      rows.push({
        label: 'Previous Slot',
        value: `${data.previousDate}${data.previousTime ? ` at ${data.previousTime}` : ''}`,
      });
    }
    if (data.pickupAddress || data.postcode) {
      rows.push({
        label: 'Pickup',
        value: [data.pickupAddress, data.postcode].filter(Boolean).join(', '),
      });
    }
    if (data.eventType === 'completed') {
      if (data.lessonType) rows.push({ label: 'Lesson Type', value: deps.cleanText(data.lessonType, 120) });
      if (data.grading) rows.push({ label: 'DVSA Progress Grading', value: deps.cleanText(data.grading, 60) });
    }

    const html = buildBrandedDiaryEmailHtml({
      badge: meta.badge,
      badgeBg: meta.bg,
      badgeFg: meta.fg,
      heading: meta.heading,
      learnerName: deps.cleanText(data.learnerName, 120),
      intro: meta.intro,
      rows,
      commentTitle: data.eventType === 'completed' ? 'Lesson Recap & Next Steps' : 'Instructor Note',
      commentBody: data.comment ? deps.cleanText(data.comment, 1600) : undefined,
      instructorName: deps.cleanText(data.instructorName, 120),
    });

    const result = await sendViaResend({ to: data.learnerEmail, subject, html });
    deps.appendAudit(
      actor,
      `diary.email.${data.eventType}`,
      `${result.sent ? 'Sent' : result.mode} ${meta.badge} email to ${data.learnerEmail} (${data.date} ${data.time})`
    );
    res.json({ ...result, subject, recipientEmail: data.learnerEmail });
  });

  app.post('/api/diary-notifications/direct-email', async (req, res) => {
    const actor = await authorize(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required to message learners.' });
      return;
    }

    const parsed = DirectEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid message payload.' });
      return;
    }

    const data = parsed.data;
    const cleanSubject = `Ignite Driving Academy — ${deps.cleanText(data.subject, 120)}`;
    const html = buildBrandedDiaryEmailHtml({
      badge: 'Message',
      badgeBg: '#e0f2fe',
      badgeFg: '#0369a1',
      heading: deps.cleanText(data.subject, 120),
      learnerName: deps.cleanText(data.learnerName, 120),
      intro: `You have a new message from your instructor, ${deps.cleanText(data.instructorName, 120)}:`,
      rows: [{ label: 'From', value: `${deps.cleanText(data.instructorName, 120)} (Ignite Driving Academy)` }],
      commentTitle: 'Message',
      commentBody: deps.cleanText(data.message, 2000),
      instructorName: deps.cleanText(data.instructorName, 120),
    });

    const result = await sendViaResend({ to: data.learnerEmail, subject: cleanSubject, html });
    deps.appendAudit(
      actor,
      'diary.email.direct_message',
      `${result.sent ? 'Sent' : result.mode} direct email to ${data.learnerEmail}`
    );
    res.json({ ...result, subject: cleanSubject, recipientEmail: data.learnerEmail });
  });
}
