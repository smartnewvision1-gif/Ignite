import { afterEach, describe, expect, it } from 'vitest';
import {
  analyzeInstructorDaySchedule,
  buildGoogleMapsDirectionsUrl,
  clearTravelSchedulerCaches,
  estimateJourneyMinutes,
  evaluateSmartSlot,
  isCoventryPickupPostcode,
  MIN_APPOINTMENT_GAP_MINUTES,
  normalizeUkPostcode,
  SAFETY_ALLOWANCE_MINUTES,
  SUGGESTED_TRAFFIC_DELAY_MESSAGE,
  type JourneyEstimate,
  type RouteFetcherFn,
} from '../server/travelScheduler';
import type { LessonSlot } from '../src/types';

afterEach(() => {
  clearTravelSchedulerCaches();
});

function makeMockJourney(
  origin: string,
  destination: string,
  estimatedMinutes: number,
  opts?: {
    staticMinutes?: number;
    source?: JourneyEstimate['source'];
    verified?: boolean;
    trafficAware?: boolean;
    warning?: string;
  }
): JourneyEstimate {
  const staticMins = opts?.staticMinutes ?? estimatedMinutes;
  return {
    origin,
    destination,
    estimatedMinutes,
    staticMinutes: staticMins,
    trafficDelayMinutes: Math.max(0, estimatedMinutes - staticMins),
    safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
    requiredBufferMinutes: Math.max(MIN_APPOINTMENT_GAP_MINUTES, estimatedMinutes + SAFETY_ALLOWANCE_MINUTES),
    distanceMeters: estimatedMinutes * 450,
    source: opts?.source ?? 'google_maps_routes_live',
    verified: opts?.verified ?? true,
    trafficAware: opts?.trafficAware ?? true,
    navigationUrl: buildGoogleMapsDirectionsUrl(origin, destination),
    ...(opts?.warning ? { warning: opts.warning } : {}),
  };
}

function makeLesson(overrides: Partial<LessonSlot>): LessonSlot {
  return {
    id: overrides.id ?? 'les-1',
    date: overrides.date ?? '2026-12-22',
    time: overrides.time ?? '09:00',
    durationHours: overrides.durationHours ?? 2,
    studentId: overrides.studentId ?? 'stu-1',
    instructorId: overrides.instructorId ?? 'inst-1',
    pickupAddress: overrides.pickupAddress ?? '10 High Street',
    postcode: overrides.postcode ?? 'CV1 2GT',
    dropoffAddress: overrides.dropoffAddress,
    dropoffPostcode: overrides.dropoffPostcode,
    entryType: overrides.entryType ?? 'lesson',
    transmission: overrides.transmission ?? 'Manual',
    focusTopic: overrides.focusTopic ?? 'Roundabouts',
    mockTestDaysAway: overrides.mockTestDaysAway ?? null,
    status: overrides.status ?? 'Scheduled',
    dispatchSent: overrides.dispatchSent ?? false,
  };
}

describe('Intelligent Travel-Time Scheduler (max(25, journey + 10) buffer)', () => {
  it('applies exact rule: requiredBuffer = max(25, estimatedDrivingMinutes + 10) for 5, 10, 15, 20, 30, and 45 min journeys', async () => {
    const cases = [
      { drive: 5, expectedBuffer: 25 },
      { drive: 10, expectedBuffer: 25 },
      { drive: 15, expectedBuffer: 25 },
      { drive: 20, expectedBuffer: 30 },
      { drive: 30, expectedBuffer: 40 },
      { drive: 45, expectedBuffer: 55 },
    ];

    for (const c of cases) {
      const fetcher: RouteFetcherFn = async (origin, dest) =>
        makeMockJourney(origin, dest, c.drive);

      const est = await estimateJourneyMinutes('10 High St, CV1 2GT', '22 Foleshill Rd, CV6 5HN', {
        routeFetcher: fetcher,
      });

      expect(est.estimatedMinutes).toBe(c.drive);
      expect(est.safetyAllowanceMinutes).toBe(10);
      expect(est.requiredBufferMinutes).toBe(c.expectedBuffer);
      expect(est.navigationUrl).toContain('https://www.google.com/maps/dir/?');
    }
  });

  it('enforces the 25-minute minimum gap at the same postcode (allows 25-min gap, blocks 10-min gap)', async () => {
    const existing = [
      makeLesson({
        id: 'les-a',
        time: '09:00',
        durationHours: 2, // ends 11:00
        pickupAddress: '42 Earlsdon Street',
        postcode: 'CV5 6EJ',
      }),
    ];

    const blocked = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:10', // 10 min gap < 25 min minimum
      durationHours: 1,
      pickupAddress: '42 Earlsdon Street',
      pickupPostcode: 'CV5 6EJ',
    });
    expect(blocked.available).toBe(false);
    expect(blocked.requiredBufferBeforeMinutes).toBe(25);

    const allowed = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:25', // 25 min gap meets minimum
      durationHours: 1,
      pickupAddress: '42 Earlsdon Street',
      pickupPostcode: 'CV5 6EJ',
    });
    expect(allowed.available).toBe(true);
    expect(allowed.requiredBufferBeforeMinutes).toBe(25);
    expect(allowed.actualGapBeforeMinutes).toBe(25);
  });

  it('blocks a 30-min gap when journey is 35 min (needs 40-min buffer) and reports earliest safe time', async () => {
    const existing = [
      makeLesson({
        id: 'les-cv6',
        time: '09:00',
        durationHours: 2, // ends 11:00
        pickupAddress: '100 Holbrook Lane',
        postcode: 'CV6 4AB',
        dropoffAddress: 'Warwick Test Centre',
        dropoffPostcode: 'CV34 4AN',
      }),
    ];

    const fetcher: RouteFetcherFn = async (origin, dest) =>
      makeMockJourney(origin, dest, 35); // max(25, 35 + 10) = 45 min buffer required

    const evaluation = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:30', // only 30 min gap
      durationHours: 2,
      pickupAddress: '10 Broadgate',
      pickupPostcode: 'CV1 1NH',
      routeFetcher: fetcher,
    });

    expect(evaluation.available).toBe(false);
    expect(evaluation.conflict?.type).toBe('insufficient_travel_before');
    expect(evaluation.requiredBufferBeforeMinutes).toBe(45);
    expect(evaluation.conflict?.earliestAvailableTime).toBe('11:45');
  });

  it('blocks bookings whose drop-off leaves insufficient travel time before the next lesson', async () => {
    const existing = [
      makeLesson({
        id: 'les-later',
        time: '14:00',
        durationHours: 2,
        pickupAddress: '88 Walsgrave Road',
        postcode: 'CV2 4ED',
      }),
    ];

    const fetcher: RouteFetcherFn = async (origin, dest) =>
      makeMockJourney(origin, dest, 25); // max(25, 25 + 10) = 35 min buffer required

    const evaluation = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:45',
      durationHours: 2, // ends 13:45 -> only 15 min gap before 14:00
      pickupAddress: '10 High St',
      pickupPostcode: 'CV1 2GT',
      routeFetcher: fetcher,
    });

    expect(evaluation.available).toBe(false);
    expect(evaluation.conflict?.type).toBe('insufficient_travel_after');
    expect(evaluation.requiredBufferAfterMinutes).toBe(35);
    expect(evaluation.conflict?.latestFinishTime).toBe('13:25');
  });

  it('rejects direct overlapping appointments on the same instructor', async () => {
    const existing = [
      makeLesson({ id: 'les-1', time: '10:00', durationHours: 2 }), // 10:00–12:00
    ];

    const evaluation = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:00',
      durationHours: 1.5,
      pickupAddress: '12 Albany Road',
      pickupPostcode: 'CV5 6JQ',
    });

    expect(evaluation.available).toBe(false);
    expect(evaluation.conflict?.type).toBe('overlap');
    expect(evaluation.conflict?.relatedLessonId).toBe('les-1');
  });

  it('allows booking over a cancelled lesson slot', async () => {
    const existing = [
      makeLesson({ id: 'les-cancelled', time: '10:00', durationHours: 2, status: 'Cancelled' }),
    ];

    const evaluation = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '10:00',
      durationHours: 2,
      pickupAddress: '12 Albany Road',
      pickupPostcode: 'CV5 6JQ',
    });

    expect(evaluation.available).toBe(true);
    expect(evaluation.conflict).toBeNull();
  });

  it('prevents bookings overlapping manual blocks and breaks', async () => {
    const existing = [
      makeLesson({
        id: 'blk-lunch',
        time: '12:00',
        durationHours: 1,
        entryType: 'break',
        focusTopic: 'Lunch break',
      }),
    ];

    const evaluation = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:30',
      durationHours: 1,
      pickupAddress: '10 High Street',
      pickupPostcode: 'CV1 2GT',
    });

    expect(evaluation.available).toBe(false);
    expect(evaluation.conflict?.type).toBe('overlap');
    expect(evaluation.conflict?.message).toContain('blocked');
  });

  it('fails closed (never allows unverified unsafe booking) when Google Maps API is unavailable', async () => {
    const existing = [
      makeLesson({ id: 'les-prev', time: '09:00', durationHours: 2, postcode: 'CV6 4AB' }),
    ];

    const failingFetcher: RouteFetcherFn = async (origin, dest) =>
      makeMockJourney(origin, dest, 0, {
        source: 'api_unavailable',
        verified: false,
        trafficAware: false,
        warning: 'Google Maps Routes API returned HTTP 503. Booking verification paused for safety.',
      });

    const evaluation = await evaluateSmartSlot({
      lessons: existing,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:30',
      durationHours: 2,
      pickupAddress: '20 Kenpas Highway',
      pickupPostcode: 'CV3 6PB',
      routeFetcher: failingFetcher,
    });

    expect(evaluation.available).toBe(false);
    expect(evaluation.conflict?.type).toBe('travel_api_unavailable');
  });

  it('flags live traffic delay warnings without auto-cancelling confirmed appointments', async () => {
    const lessons = [
      makeLesson({
        id: 'les-1',
        time: '09:00',
        durationHours: 2, // ends 11:00
        pickupAddress: '10 High St',
        postcode: 'CV1 2GT',
      }),
      makeLesson({
        id: 'les-2',
        time: '11:20', // 20 min gap was fine for static 12 min (+5 = 17), but NOT for live 20 min (+5 = 25)
        durationHours: 2,
        pickupAddress: '55 Holbrook Lane',
        postcode: 'CV6 4AB',
      }),
    ];

    const trafficFetcher: RouteFetcherFn = async (origin, dest) =>
      makeMockJourney(origin, dest, 20, { staticMinutes: 12, trafficAware: true });

    const report = await analyzeInstructorDaySchedule({
      lessons,
      instructorId: 'inst-1',
      date: '2026-12-22',
      routeFetcher: trafficFetcher,
    });

    expect(report.conflictCount).toBe(1);
    expect(report.trafficAlertCount).toBe(1);
    expect(report.legs[0].trafficWarning).toBe(true);
    expect(report.legs[0].googleEstimatedMinutes).toBe(20);
    expect(report.legs[0].trafficDelayMinutes).toBe(8);
    expect(report.legs[0].requiredBufferMinutes).toBe(30);
    expect(report.legs[0].actualGapMinutes).toBe(20);
    expect(report.legs[0].availableNextBookingTime).toBe('11:30');
    // Original lesson must remain Scheduled (never auto-cancelled!)
    expect(lessons[1].status).toBe('Scheduled');
    expect(SUGGESTED_TRAFFIC_DELAY_MESSAGE).toContain('unexpected traffic');
  });

  it('re-validates conflict when a lesson pickup/dropoff location changes', async () => {
    const fetcher: RouteFetcherFn = async (origin, dest) => {
      if (origin.includes('CV6') && dest.includes('CV3')) {
        return makeMockJourney(origin, dest, 25); // 30-min buffer
      }
      return makeMockJourney(origin, dest, 8); // 13-min buffer
    };

    const closeLesson = [
      makeLesson({ id: 'les-1', time: '09:00', durationHours: 2, postcode: 'CV1 2GT' }),
    ];
    const farLesson = [
      makeLesson({ id: 'les-1', time: '09:00', durationHours: 2, postcode: 'CV6 4AB' }),
    ];

    const closeEval = await evaluateSmartSlot({
      lessons: closeLesson,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:25', // 25-min gap passes close trip (max(25, 8+10)=25)
      durationHours: 2,
      pickupAddress: '20 Kenpas Highway',
      pickupPostcode: 'CV3 6PB',
      routeFetcher: fetcher,
    });
    const farEval = await evaluateSmartSlot({
      lessons: farLesson,
      instructorId: 'inst-1',
      date: '2026-12-22',
      time: '11:25', // same 25-min gap now fails because origin changed to CV6 (max(25, 25+10)=35)
      durationHours: 2,
      pickupAddress: '20 Kenpas Highway',
      pickupPostcode: 'CV3 6PB',
      routeFetcher: fetcher,
    });

    expect(closeEval.available).toBe(true);
    expect(farEval.available).toBe(false);
    expect(farEval.conflict?.type).toBe('insufficient_travel_before');
  });

  it('normalizes Coventry postcodes and enforces CV1–CV6 pickup rule', () => {
    expect(normalizeUkPostcode('cv12gt')).toBe('CV1 2GT');
    expect(isCoventryPickupPostcode('CV1 2GT')).toBe(true);
    expect(isCoventryPickupPostcode('CV6 4AB')).toBe(true);
    expect(isCoventryPickupPostcode('CV34 4AN')).toBe(false);
    expect(isCoventryPickupPostcode('CV11 4AQ')).toBe(false);
  });
});
