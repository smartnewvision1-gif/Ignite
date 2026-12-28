import type { SiteSettings } from '../types';

/**
 * Safe JSON response reader that reads raw text first so empty or non-JSON
 * error bodies never crash with "Unexpected end of JSON input".
 */
export interface SafeJsonResult<T = Record<string, unknown>> {
  data: T | null;
  text: string;
  parseError: boolean;
}

export async function readJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<SafeJsonResult<T>> {
  if (typeof res.text !== 'function') {
    if (typeof res.json === 'function') {
      try {
        const parsed = (await res.json()) as T;
        return { data: parsed, text: JSON.stringify(parsed ?? ''), parseError: false };
      } catch {
        return { data: null, text: '', parseError: true };
      }
    }
    return { data: null, text: '', parseError: false };
  }
  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed) {
    return { data: null, text: '', parseError: false };
  }
  try {
    return { data: JSON.parse(trimmed) as T, text, parseError: false };
  } catch {
    return { data: null, text, parseError: true };
  }
}

export const safeReadJsonResponse = readJsonSafe;

export function extractResponseError(
  res: Response,
  data: unknown,
  text: string,
  fallback: string
): string {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    if (typeof record.error === 'string' && record.error.trim()) {
      return record.error.trim();
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
  }

  const trimmed = text.trim();
  const statusLabel = `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`;

  if (!res.ok) {
    if (trimmed && !trimmed.startsWith('<') && trimmed.length <= 220) {
      return `${trimmed} (${statusLabel})`;
    }
    return `${fallback} (${statusLabel})`;
  }

  if (!trimmed) {
    return `Server returned an empty response (${statusLabel}). Please try again.`;
  }

  return `Server returned an unexpected response (${statusLabel}). Please try again.`;
}

export function getUkTodayDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addUkCalendarDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return getUkTodayDate();
  }
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Verified client-side FAQ fallback for Alisha when a proxy/host returns an empty or non-JSON reply.
 * Strictly mirrors Ignite Driving Academy pricing, CV1–CV6 coverage, and policies.
 */
export function matchClientFaqFallback(
  settings: Pick<SiteSettings, 'phoneNumber' | 'businessEmail' | 'promoCode' | 'discountPct'>,
  question: string
): string | null {
  const q = question.toLowerCase();
  const phone = settings.phoneNumber || '0786 66 77 66 7';
  const email = settings.businessEmail || 'ignitedrivingacademyy@gmail.com';

  if (/postcode|cv1|cv2|cv3|cv4|cv5|cv6|area|cover|pick.?up|warwick|nuneaton|coventry/.test(q)) {
    return `We cover pick-up strictly in Coventry postcodes only (CV1–CV6). We can take you to Warwick or Nuneaton for practice and test preparation, with no pick-up outside Coventry. To check availability, call or WhatsApp ${phone}.`;
  }

  if (/price|cost|how much|rate|block|hour|single|deal|package|intensive|test day|car hire/.test(q)) {
    return [
      'Here are our current Ignite Driving Academy prices (all-inclusive, £0 card surcharge):',
      '• Manual lessons: 1 hr £36 · 2 hrs £68 · 5 hrs £170 · 10 hrs £330 · 20 hrs £640',
      '• Intensive courses: 10 hrs £500 · 20 hrs £900 · 30 hrs £1,300 · 40 hrs £1,700 (Practical test fee is not included.)',
      '• Test day car hire (current Ignite learners only): 2 hrs £68 · 2.5 hrs £85',
      `Book online or call/WhatsApp ${phone} (${email}).`,
    ].join('\n');
  }

  if (/cancel|refund|reschedule|notice|24|14 day/.test(q)) {
    return `Free cancellation or rescheduling with 24+ hours' notice. Late cancellations inside 24 hours are charged in full with no refund. Unused hours also carry a 14-day cancellation right. Contact us on ${phone}.`;
  }

  if (/student|discount|offer|promo/.test(q)) {
    return `We offer ${settings.discountPct ?? 10}% off 5, 10, and 20-hour block bookings for verified students paid in full (valid UK Student ID / NUS card / .ac.uk email required, code ${settings.promoCode || 'IGNITE10'}).`;
  }

  if (/automatic|manual|gear/.test(q)) {
    return `We currently provide Manual driving lessons and intensive courses in Coventry (CV1–CV6). Call or WhatsApp ${phone} to check the latest availability.`;
  }

  if (/contact|phone|call|whatsapp|email|speak|human|instructor/.test(q)) {
    return `You can reach Ignite Driving Academy on ${phone} (call or WhatsApp) or email ${email}.`;
  }

  return null;
}
