import { formatMinutesToTime, parseTimeMinutes } from './travelScheduler.ts';

/**
 * Ignite Driving Academy — Rolling 7-Day Advance Booking & Working Hours Engine
 *
 * All calculations use Europe/London local calendar date by default so the
 * rolling 7-day window flips automatically at midnight UK time — never by
 * calendar week.
 *
 * Example: If today is 2026-12-21, standard booking starts 2026-12-28 (7 full
 * days ahead). Dates within 0–6 days are short-notice and permitted ONLY via
 * genuinely empty, travel-safe slots (or instructor-authorised slot releases).
 */

export const DEFAULT_ADVANCE_NOTICE_DAYS = 7;
export const DEFAULT_EARLIEST_START = '09:00'; // Summer working hours: 9:00 AM
export const DEFAULT_LATEST_FINISH = '19:00';  // Summer working hours: 7:00 PM

export interface SlotOverrideRecord {
  id: string;
  instructorId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  durationHours: number;
  mode: 'open' | 'closed';
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface SchedulingConfig {
  earliestStartTime: string; // HH:MM (default 09:00)
  latestFinishTime: string;  // HH:MM (default 19:00)
  advanceNoticeDays: number; // default 7 rolling full days
  autoReleaseShortNoticeEmptySlots: boolean; // default false (strictly 7 full days ahead)
  showPreferredTimeSlot?: boolean; // default false (hide static time picker in checkout)
  blockedDates: string[];    // YYYY-MM-DD dates closed for all bookings
  slotOverrides: SlotOverrideRecord[];
  updatedAt: string;
  updatedBy?: string;
}

export const DEFAULT_SCHEDULING_CONFIG: SchedulingConfig = {
  earliestStartTime: DEFAULT_EARLIEST_START,
  latestFinishTime: DEFAULT_LATEST_FINISH,
  advanceNoticeDays: DEFAULT_ADVANCE_NOTICE_DAYS,
  autoReleaseShortNoticeEmptySlots: false,
  showPreferredTimeSlot: false,
  blockedDates: [],
  slotOverrides: [],
  updatedAt: '2026-12-21T00:00:00.000Z',
  updatedBy: 'system',
};

export type AvailabilityWindowType = 'standard' | 'short_notice_gap' | 'instructor_released';

export interface WorkingHoursCheck {
  ok: boolean;
  earliestStartTime: string;
  latestFinishTime: string;
  latestStartTime: string;
  endTime: string;
  reason?: string;
}

export interface BookingWindowCheck {
  allowed: boolean;
  date: string;
  todayUk: string;
  standardBookingStartsDate: string;
  daysAhead: number;
  withinAdvanceWindow: boolean;
  availabilityType: AvailabilityWindowType | 'blocked';
  blockCode?:
    | 'past_date'
    | 'blocked_date'
    | 'outside_working_hours'
    | 'slot_closed_by_instructor'
    | 'within_7_day_window';
  reason?: string;
  earliestStartTime: string;
  latestFinishTime: string;
  latestStartTime: string;
  endTime: string;
  matchedOverride?: SlotOverrideRecord | null;
}

/**
 * Returns YYYY-MM-DD for the given instant in Europe/London timezone.
 */
export function getTodayUkDate(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

export function addCalendarDays(dateStr: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Exact full calendar day difference (targetDate - baseDate).
 * e.g., diffCalendarDays('2026-12-21', '2026-12-28') === 7
 */
export function diffCalendarDays(baseDateStr: string, targetDateStr: string): number {
  const baseMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseDateStr.trim());
  const targetMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDateStr.trim());
  if (!baseMatch || !targetMatch) return 0;
  const baseMs = Date.UTC(Number(baseMatch[1]), Number(baseMatch[2]) - 1, Number(baseMatch[3]));
  const targetMs = Date.UTC(Number(targetMatch[1]), Number(targetMatch[2]) - 1, Number(targetMatch[3]));
  return Math.round((targetMs - baseMs) / 86_400_000);
}

export function normalizeSchedulingConfig(raw: Partial<SchedulingConfig> | null | undefined): SchedulingConfig {
  const earliest =
    typeof raw?.earliestStartTime === 'string' && /^\d{2}:\d{2}$/.test(raw.earliestStartTime)
      ? raw.earliestStartTime
      : DEFAULT_EARLIEST_START;
  const latest =
    typeof raw?.latestFinishTime === 'string' && /^\d{2}:\d{2}$/.test(raw.latestFinishTime)
      ? raw.latestFinishTime
      : DEFAULT_LATEST_FINISH;
  const noticeDays =
    typeof raw?.advanceNoticeDays === 'number' && Number.isFinite(raw.advanceNoticeDays)
      ? Math.max(0, Math.min(30, Math.round(raw.advanceNoticeDays)))
      : DEFAULT_ADVANCE_NOTICE_DAYS;
  const blockedDates = Array.isArray(raw?.blockedDates)
    ? Array.from(new Set(raw.blockedDates.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort()
    : [];
  const slotOverrides = Array.isArray(raw?.slotOverrides)
    ? raw.slotOverrides.filter(
        (o): o is SlotOverrideRecord =>
          Boolean(
            o &&
              typeof o.id === 'string' &&
              typeof o.instructorId === 'string' &&
              typeof o.date === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(o.date) &&
              typeof o.time === 'string' &&
              /^\d{2}:\d{2}$/.test(o.time) &&
              (o.mode === 'open' || o.mode === 'closed')
          )
      )
    : [];

  return {
    earliestStartTime: earliest,
    latestFinishTime: latest,
    advanceNoticeDays: noticeDays,
    autoReleaseShortNoticeEmptySlots: raw?.autoReleaseShortNoticeEmptySlots === true,
    showPreferredTimeSlot: raw?.showPreferredTimeSlot === true,
    blockedDates,
    slotOverrides,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : DEFAULT_SCHEDULING_CONFIG.updatedAt,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : 'system',
  };
}

/**
 * Generates 30-minute candidate start times fitting inside working hours for the given duration.
 */
export function buildCandidateStartTimes(
  config: SchedulingConfig,
  durationHours: number,
  stepMinutes = 30
): string[] {
  const earliestMins = parseTimeMinutes(config.earliestStartTime);
  const latestFinishMins = parseTimeMinutes(config.latestFinishTime);
  const durationMins = Math.round(durationHours * 60);
  const latestStartMins = latestFinishMins - durationMins;
  if (latestStartMins < earliestMins) return [];

  const times: string[] = [];
  for (let m = earliestMins; m <= latestStartMins; m += stepMinutes) {
    times.push(formatMinutesToTime(m));
  }
  return times;
}

export function getLatestStartTime(config: SchedulingConfig, durationHours: number): string {
  const latestFinishMins = parseTimeMinutes(config.latestFinishTime);
  const durationMins = Math.round(durationHours * 60);
  return formatMinutesToTime(Math.max(0, latestFinishMins - durationMins));
}

export function checkWorkingHours(
  config: SchedulingConfig,
  time: string,
  durationHours: number
): WorkingHoursCheck {
  const earliestMins = parseTimeMinutes(config.earliestStartTime);
  const latestFinishMins = parseTimeMinutes(config.latestFinishTime);
  const startMins = parseTimeMinutes(time);
  const endMins = startMins + Math.round(durationHours * 60);
  const latestStartTime = getLatestStartTime(config, durationHours);
  const endTime = formatMinutesToTime(endMins);

  if (startMins < earliestMins) {
    return {
      ok: false,
      earliestStartTime: config.earliestStartTime,
      latestFinishTime: config.latestFinishTime,
      latestStartTime,
      endTime,
      reason: `Lessons cannot start before ${config.earliestStartTime} (working hours ${config.earliestStartTime}–${config.latestFinishTime}).`,
    };
  }
  if (endMins > latestFinishMins) {
    return {
      ok: false,
      earliestStartTime: config.earliestStartTime,
      latestFinishTime: config.latestFinishTime,
      latestStartTime,
      endTime,
      reason: `A ${durationHours}h lesson starting at ${time} finishes at ${endTime}, after the ${config.latestFinishTime} closing time. Latest start for ${durationHours}h is ${latestStartTime}.`,
    };
  }
  return {
    ok: true,
    earliestStartTime: config.earliestStartTime,
    latestFinishTime: config.latestFinishTime,
    latestStartTime,
    endTime,
  };
}

export function findMatchingSlotOverride(
  config: SchedulingConfig,
  instructorId: string,
  date: string,
  time: string,
  durationHours: number
): SlotOverrideRecord | null {
  const startMins = parseTimeMinutes(time);
  const endMins = startMins + Math.round(durationHours * 60);

  // Prefer exact time match first, then overlapping closed override
  const exact = config.slotOverrides.find(
    (o) => o.instructorId === instructorId && o.date === date && o.time === time
  );
  if (exact) return exact;

  const overlappingClosed = config.slotOverrides.find((o) => {
    if (o.mode !== 'closed' || o.instructorId !== instructorId || o.date !== date) return false;
    const oStart = parseTimeMinutes(o.time);
    const oEnd = oStart + Math.round((o.durationHours || 0.5) * 60);
    return startMins < oEnd && oStart < endMins;
  });
  return overlappingClosed || null;
}

/**
 * Evaluates date window (rolling 7 full days), blocked dates, working hours,
 * and manual instructor slot overrides (open/closed).
 *
 * NOTE: Caller MUST ALSO run evaluateSmartSlot() for overlap & Google Maps
 * travel-time (+5 min safety) checks — this rule engine never permits overlaps!
 */
export function evaluateBookingWindow(params: {
  config: SchedulingConfig;
  instructorId: string;
  date: string;
  time: string;
  durationHours: number;
  todayUk?: string;
  allowInstructorOverride?: boolean;
}): BookingWindowCheck {
  const todayUk = params.todayUk || getTodayUkDate();
  const daysAhead = diffCalendarDays(todayUk, params.date);
  const standardBookingStartsDate = addCalendarDays(todayUk, params.config.advanceNoticeDays);
  const withinAdvanceWindow = daysAhead >= 0 && daysAhead < params.config.advanceNoticeDays;
  const wh = checkWorkingHours(params.config, params.time, params.durationHours);
  const matchedOverride = findMatchingSlotOverride(
    params.config,
    params.instructorId,
    params.date,
    params.time,
    params.durationHours
  );

  // 1. Past dates are always blocked unless explicit instructor override
  if (daysAhead < 0 && !params.allowInstructorOverride) {
    return {
      allowed: false,
      date: params.date,
      todayUk,
      standardBookingStartsDate,
      daysAhead,
      withinAdvanceWindow: false,
      availabilityType: 'blocked',
      blockCode: 'past_date',
      reason: `Cannot book a past date (${params.date}). Earliest standard booking date is ${standardBookingStartsDate}.`,
      earliestStartTime: wh.earliestStartTime,
      latestFinishTime: wh.latestFinishTime,
      latestStartTime: wh.latestStartTime,
      endTime: wh.endTime,
      matchedOverride,
    };
  }

  // 2. Manually blocked full date
  if (params.config.blockedDates.includes(params.date) && !params.allowInstructorOverride) {
    return {
      allowed: false,
      date: params.date,
      todayUk,
      standardBookingStartsDate,
      daysAhead,
      withinAdvanceWindow,
      availabilityType: 'blocked',
      blockCode: 'blocked_date',
      reason: `${params.date} is manually blocked by the instructor and unavailable for booking.`,
      earliestStartTime: wh.earliestStartTime,
      latestFinishTime: wh.latestFinishTime,
      latestStartTime: wh.latestStartTime,
      endTime: wh.endTime,
      matchedOverride,
    };
  }

  // 3. Working hours check (09:00–19:00 default)
  if (!wh.ok && !params.allowInstructorOverride) {
    return {
      allowed: false,
      date: params.date,
      todayUk,
      standardBookingStartsDate,
      daysAhead,
      withinAdvanceWindow,
      availabilityType: 'blocked',
      blockCode: 'outside_working_hours',
      reason: wh.reason,
      earliestStartTime: wh.earliestStartTime,
      latestFinishTime: wh.latestFinishTime,
      latestStartTime: wh.latestStartTime,
      endTime: wh.endTime,
      matchedOverride,
    };
  }

  // 4. Individual slot closed by instructor
  if (matchedOverride?.mode === 'closed' && !params.allowInstructorOverride) {
    return {
      allowed: false,
      date: params.date,
      todayUk,
      standardBookingStartsDate,
      daysAhead,
      withinAdvanceWindow,
      availabilityType: 'blocked',
      blockCode: 'slot_closed_by_instructor',
      reason: matchedOverride.note
        ? `This slot is closed by the instructor: ${matchedOverride.note}`
        : `This ${params.time} slot on ${params.date} is closed by the instructor.`,
      earliestStartTime: wh.earliestStartTime,
      latestFinishTime: wh.latestFinishTime,
      latestStartTime: wh.latestStartTime,
      endTime: wh.endTime,
      matchedOverride,
    };
  }

  // 5. Rolling 7-day advance booking rule
  if (withinAdvanceWindow) {
    if (matchedOverride?.mode === 'open') {
      return {
        allowed: true,
        date: params.date,
        todayUk,
        standardBookingStartsDate,
        daysAhead,
        withinAdvanceWindow: true,
        availabilityType: 'instructor_released',
        earliestStartTime: wh.earliestStartTime,
        latestFinishTime: wh.latestFinishTime,
        latestStartTime: wh.latestStartTime,
        endTime: wh.endTime,
        matchedOverride,
      };
    }
    if (params.config.autoReleaseShortNoticeEmptySlots || params.allowInstructorOverride) {
      return {
        allowed: true,
        date: params.date,
        todayUk,
        standardBookingStartsDate,
        daysAhead,
        withinAdvanceWindow: true,
        availabilityType: params.allowInstructorOverride ? 'instructor_released' : 'short_notice_gap',
        earliestStartTime: wh.earliestStartTime,
        latestFinishTime: wh.latestFinishTime,
        latestStartTime: wh.latestStartTime,
        endTime: wh.endTime,
        matchedOverride,
      };
    }
    return {
      allowed: false,
      date: params.date,
      todayUk,
      standardBookingStartsDate,
      daysAhead,
      withinAdvanceWindow: true,
      availabilityType: 'blocked',
      blockCode: 'within_7_day_window',
      reason: `Online bookings are only available after ${params.config.advanceNoticeDays} full days from today (earliest date: ${standardBookingStartsDate}). No immediate bookings are available unless released by the instructor.`,
      earliestStartTime: wh.earliestStartTime,
      latestFinishTime: wh.latestFinishTime,
      latestStartTime: wh.latestStartTime,
      endTime: wh.endTime,
      matchedOverride,
    };
  }

  // 6. Standard advance booking (>= 7 full days from today)
  return {
    allowed: true,
    date: params.date,
    todayUk,
    standardBookingStartsDate,
    daysAhead,
    withinAdvanceWindow: false,
    availabilityType: 'standard',
    earliestStartTime: wh.earliestStartTime,
    latestFinishTime: wh.latestFinishTime,
    latestStartTime: wh.latestStartTime,
    endTime: wh.endTime,
    matchedOverride,
  };
}
