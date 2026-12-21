import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCHEDULING_CONFIG,
  addCalendarDays,
  buildCandidateStartTimes,
  checkWorkingHours,
  diffCalendarDays,
  evaluateBookingWindow,
  getLatestStartTime,
  getTodayUkDate,
  normalizeSchedulingConfig,
  type SchedulingConfig,
} from '../server/availabilityRules.ts';

function makeConfig(overrides: Partial<SchedulingConfig> = {}): SchedulingConfig {
  return normalizeSchedulingConfig({
    ...DEFAULT_SCHEDULING_CONFIG,
    ...overrides,
  });
}

describe('Ignite Driving Academy — Rolling 7-Day & Working Hours Rules', () => {
  it('calculates UK today in YYYY-MM-DD format and exact rolling day diffs', () => {
    const today = getTodayUkDate(new Date('2026-12-21T12:00:00Z'));
    expect(today).toBe('2026-12-21');
    expect(addCalendarDays('2026-12-21', 7)).toBe('2026-12-28');
    expect(diffCalendarDays('2026-12-21', '2026-12-28')).toBe(7);
    expect(diffCalendarDays('2026-12-21', '2026-12-27')).toBe(6);
    expect(diffCalendarDays('2026-12-21', '2026-12-20')).toBe(-1);
  });

  it('blocks tomorrow and all dates inside 7 days by default with no immediate availability', () => {
    const config = normalizeSchedulingConfig(DEFAULT_SCHEDULING_CONFIG);
    expect(config.autoReleaseShortNoticeEmptySlots).toBe(false);

    const tomorrow = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(tomorrow.allowed).toBe(false);
    expect(tomorrow.blockCode).toBe('within_7_day_window');
    expect(tomorrow.standardBookingStartsDate).toBe('2026-12-28');

    const day7 = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-28',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(day7.allowed).toBe(true);
    expect(day7.availabilityType).toBe('standard');
  });

  it('uses rolling 7 full days (not calendar weeks): 21 Dec -> standard booking starts 28 Dec', () => {
    const config = makeConfig({ autoReleaseShortNoticeEmptySlots: false });

    const past = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-20',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(past.allowed).toBe(false);
    expect(past.blockCode).toBe('past_date');

    // Day 6 (27 Dec, Sunday of same week) is still inside the rolling 7-day window
    const day6 = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-27',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(day6.allowed).toBe(false);
    expect(day6.withinAdvanceWindow).toBe(true);
    expect(day6.daysAhead).toBe(6);
    expect(day6.blockCode).toBe('within_7_day_window');
    expect(day6.standardBookingStartsDate).toBe('2026-12-28');

    // Day 7 (28 Dec) opens automatically for standard online booking
    const day7 = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-28',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(day7.allowed).toBe(true);
    expect(day7.withinAdvanceWindow).toBe(false);
    expect(day7.availabilityType).toBe('standard');
  });

  it('enforces rolling 7 days when today is mid-week (not snapping to next Monday)', () => {
    const config = makeConfig({ autoReleaseShortNoticeEmptySlots: false });
    // Wednesday 23 Dec -> standard opens Wednesday 30 Dec (NOT Monday 28 Dec)
    const monNextWeek = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-28',
      time: '11:00',
      durationHours: 2,
      todayUk: '2026-12-23',
    });
    expect(monNextWeek.allowed).toBe(false);
    expect(monNextWeek.daysAhead).toBe(5);
    expect(monNextWeek.standardBookingStartsDate).toBe('2026-12-30');

    const wedNextWeek = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-30',
      time: '11:00',
      durationHours: 2,
      todayUk: '2026-12-23',
    });
    expect(wedNextWeek.allowed).toBe(true);
    expect(wedNextWeek.availabilityType).toBe('standard');
  });

  it('permits genuinely empty short-notice gaps when autoReleaseShortNoticeEmptySlots is enabled', () => {
    const config = makeConfig({ autoReleaseShortNoticeEmptySlots: true });
    const gap = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-24',
      time: '13:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(gap.allowed).toBe(true);
    expect(gap.withinAdvanceWindow).toBe(true);
    expect(gap.availabilityType).toBe('short_notice_gap');
  });

  it('allows manual instructor release inside 7-day window even when auto-release is off', () => {
    const config = makeConfig({
      autoReleaseShortNoticeEmptySlots: false,
      slotOverrides: [
        {
          id: 'ovr-open-1',
          instructorId: 'inst-1',
          date: '2026-12-23',
          time: '14:00',
          durationHours: 2,
          mode: 'open',
          note: 'Late cancellation gap opened',
          createdBy: 'owner',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
    });

    const released = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-23',
      time: '14:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(released.allowed).toBe(true);
    expect(released.availabilityType).toBe('instructor_released');

    // Different time on same day remains blocked
    const other = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-23',
      time: '11:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(other.allowed).toBe(false);
    expect(other.blockCode).toBe('within_7_day_window');
  });

  it('blocks individual slots closed by the instructor including dates >= 7 days ahead', () => {
    const config = makeConfig({
      slotOverrides: [
        {
          id: 'ovr-closed-1',
          instructorId: 'inst-1',
          date: '2026-12-29',
          time: '10:00',
          durationHours: 2,
          mode: 'closed',
          note: 'Car MOT appointment',
          createdBy: 'owner',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
    });

    const exact = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-29',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(exact.allowed).toBe(false);
    expect(exact.blockCode).toBe('slot_closed_by_instructor');

    // Overlapping 1h booking at 11:00 inside closed 10:00-12:00 window is also blocked
    const overlap = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-29',
      time: '11:00',
      durationHours: 1,
      todayUk: '2026-12-21',
    });
    expect(overlap.allowed).toBe(false);
    expect(overlap.blockCode).toBe('slot_closed_by_instructor');

    // 12:00 slot right after the closed window is open
    const after = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-29',
      time: '12:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(after.allowed).toBe(true);
    expect(after.availabilityType).toBe('standard');
  });

  it('enforces full blocked dates for online booking', () => {
    const config = makeConfig({ blockedDates: ['2026-12-25', '2026-12-26'] });
    const xmas = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-25',
      time: '10:00',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(xmas.allowed).toBe(false);
    expect(xmas.blockCode).toBe('blocked_date');
  });

  it('enforces summer working hours 09:00–19:00 and dynamic latest start time by duration', () => {
    const config = makeConfig();
    expect(getLatestStartTime(config, 1)).toBe('18:00');
    expect(getLatestStartTime(config, 1.5)).toBe('17:30');
    expect(getLatestStartTime(config, 2)).toBe('17:00');
    expect(getLatestStartTime(config, 2.5)).toBe('16:30');
    expect(getLatestStartTime(config, 3)).toBe('16:00');

    expect(checkWorkingHours(config, '08:30', 1).ok).toBe(false);
    expect(checkWorkingHours(config, '09:00', 1).ok).toBe(true);
    expect(checkWorkingHours(config, '17:00', 2).ok).toBe(true);
    expect(checkWorkingHours(config, '17:30', 2).ok).toBe(false);
    expect(checkWorkingHours(config, '17:30', 1.5).ok).toBe(true);
    expect(checkWorkingHours(config, '18:00', 1).ok).toBe(true);
    expect(checkWorkingHours(config, '18:30', 1).ok).toBe(false);

    const beforeOpen = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-28',
      time: '08:30',
      durationHours: 1,
      todayUk: '2026-12-21',
    });
    expect(beforeOpen.allowed).toBe(false);
    expect(beforeOpen.blockCode).toBe('outside_working_hours');

    const afterClose = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-28',
      time: '17:30',
      durationHours: 2,
      todayUk: '2026-12-21',
    });
    expect(afterClose.allowed).toBe(false);
    expect(afterClose.blockCode).toBe('outside_working_hours');

    const twoHourTimes = buildCandidateStartTimes(config, 2, 30);
    expect(twoHourTimes[0]).toBe('09:00');
    expect(twoHourTimes[twoHourTimes.length - 1]).toBe('17:00');
    expect(twoHourTimes).not.toContain('08:00');
    expect(twoHourTimes).not.toContain('08:30');
    expect(twoHourTimes).not.toContain('17:30');

    const oneHourTimes = buildCandidateStartTimes(config, 1, 30);
    expect(oneHourTimes[0]).toBe('09:00');
    expect(oneHourTimes[oneHourTimes.length - 1]).toBe('18:00');
    expect(oneHourTimes).not.toContain('18:30');
  });

  it('supports authorised instructor overrides without failing window checks', () => {
    const config = makeConfig({
      blockedDates: ['2026-12-22'],
      autoReleaseShortNoticeEmptySlots: false,
    });
    const overridden = evaluateBookingWindow({
      config,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '08:30',
      durationHours: 2,
      todayUk: '2026-12-21',
      allowInstructorOverride: true,
    });
    expect(overridden.allowed).toBe(true);
    expect(overridden.availabilityType).toBe('instructor_released');
  });

  it('updates candidate windows dynamically when admin changes working hours', () => {
    const config = makeConfig({ earliestStartTime: '10:00', latestFinishTime: '18:00' });
    const twoHourTimes = buildCandidateStartTimes(config, 2, 30);
    expect(twoHourTimes[0]).toBe('10:00');
    expect(twoHourTimes[twoHourTimes.length - 1]).toBe('16:00');
  });
});
