import type { LessonSlot } from '../src/types';

/**
 * Ignite Driving Academy — Intelligent Location-Based Travel-Time Scheduler
 *
 * Enforces a minimum 25-minute turnaround between consecutive lessons or the
 * live journey duration PLUS a mandatory 10-minute safety allowance, whichever
 * is greater:
 *
 *   requiredTravelBufferMinutes = Math.max(25, estimatedDrivingMinutes + 10)
 *
 * Uses the modern Google Maps Platform Routes API v2 (computeRoutes) with
 * TRAFFIC_AWARE live traffic estimates on the server.
 * Doc: https://developers.google.com/maps/documentation/routes/compute_route_directions?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */

export const MIN_APPOINTMENT_GAP_MINUTES = 25;
export const SAFETY_ALLOWANCE_MINUTES = 10;
export const SUGGESTED_TRAFFIC_DELAY_MESSAGE =
  "Hi, I'm currently experiencing some unexpected traffic and may be slightly delayed for your lesson. I'll keep you updated. Thank you for your understanding.";

const ROUTES_API_ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const SOLUTION_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const CACHE_TTL_MS = 10 * 60_000; // 10 minutes — keeps live traffic fresh & controls API cost
const ERROR_LATCH_MS = 2 * 60_000; // Halt on 429/403/400 (no automatic retries)

export type JourneySource =
  | 'google_maps_routes_live'
  | 'google_maps_routes_static'
  | 'coventry_district_estimate'
  | 'same_location'
  | 'api_unavailable';

export interface JourneyEstimate {
  origin: string;
  destination: string;
  estimatedMinutes: number;
  staticMinutes: number;
  trafficDelayMinutes: number;
  safetyAllowanceMinutes: number;
  requiredBufferMinutes: number;
  distanceMeters: number | null;
  source: JourneySource;
  verified: boolean;
  trafficAware: boolean;
  navigationUrl: string;
  warning?: string;
}

export interface SmartSlotConflict {
  type: 'overlap' | 'insufficient_travel_before' | 'insufficient_travel_after' | 'travel_api_unavailable';
  message: string;
  relatedLessonId?: string;
  relatedLessonTime?: string;
  relatedLessonEndTime?: string;
  relatedLocation?: string;
  journey?: JourneyEstimate;
  earliestAvailableTime?: string;
  latestFinishTime?: string;
}

export interface SmartSlotEvaluation {
  available: boolean;
  instructorId: string;
  date: string;
  time: string;
  endTime: string;
  durationHours: number;
  pickupLocation: string;
  dropoffLocation: string;
  beforeJourney: JourneyEstimate | null;
  afterJourney: JourneyEstimate | null;
  requiredBufferBeforeMinutes: number;
  requiredBufferAfterMinutes: number;
  actualGapBeforeMinutes: number | null;
  actualGapAfterMinutes: number | null;
  conflict: SmartSlotConflict | null;
}

export interface ScheduleLegAnalysis {
  previousLessonId: string;
  previousLessonTime: string;
  previousLessonEndTime: string;
  previousLabel: string;
  previousLocation: string;
  previousPostcode: string;
  nextLessonId: string;
  nextLessonTime: string;
  nextLessonEndTime: string;
  nextLabel: string;
  nextLocation: string;
  nextPostcode: string;
  googleEstimatedMinutes: number;
  staticMinutes: number;
  trafficDelayMinutes: number;
  safetyAllowanceMinutes: number;
  requiredBufferMinutes: number;
  actualGapMinutes: number;
  availableNextBookingTime: string;
  hasConflict: boolean;
  trafficWarning: boolean;
  conflictReason: string | null;
  navigationUrl: string;
  source: JourneySource;
  verified: boolean;
  trafficAware: boolean;
}

interface CacheEntry {
  estimate: JourneyEstimate;
  expiresAt: number;
}

const routeCache = new Map<string, CacheEntry>();
const latchedErrorKeys = new Map<string, { expiresAt: number; reason: string }>();

export type RouteFetcherFn = (
  origin: string,
  destination: string,
  departureTimeIso?: string
) => Promise<JourneyEstimate>;

export function clearTravelSchedulerCaches(): void {
  routeCache.clear();
  latchedErrorKeys.clear();
}

export function normalizeUkPostcode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^CV[1-6]\d[A-Z]{2}$/.test(cleaned)) {
    return `${cleaned.slice(0, 3)} ${cleaned.slice(3)}`;
  }
  if (/^CV[1-6]$/.test(cleaned)) {
    return cleaned;
  }
  return raw.trim().toUpperCase().replace(/\s+/g, ' ');
}

export function isCoventryPickupPostcode(raw: string): boolean {
  return /^CV[1-6](?:\s?\d[A-Z]{2})?$/i.test(raw.trim());
}

export function isFullCoventryPostcode(raw: string): boolean {
  return /^CV[1-6]\s?\d[A-Z]{2}$/i.test(raw.trim());
}

export function cleanAddressPart(raw: string, maxLen = 160): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function formatLocationLabel(address: string, postcode: string): string {
  const pc = normalizeUkPostcode(postcode);
  const addr = cleanAddressPart(address, 140);
  if (!addr) return pc ? `${pc}, Coventry, UK` : 'Coventry, UK';
  if (pc && !addr.toUpperCase().includes(pc)) {
    return `${addr}, ${pc}, Coventry, UK`;
  }
  return addr.toLowerCase().includes('coventry') || addr.toLowerCase().includes('warwick') || addr.toLowerCase().includes('nuneaton')
    ? `${addr}, UK`
    : `${addr}, Coventry, UK`;
}

export function buildGoogleMapsDirectionsUrl(origin: string, destination: string): string {
  const params = new URLSearchParams({
    api: '1',
    origin: origin.trim(),
    destination: destination.trim(),
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function parseTimeMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 9 * 60;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return h * 60 + min;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function extractDistrictCode(location: string): string {
  const match = /\b(CV[1-6])\b/i.exec(location);
  if (match) return match[1].toUpperCase();
  if (/bayton road|bedworth|exhall/i.test(location)) return 'CV7';
  if (/warwick|wedgnock/i.test(location)) return 'WARWICK';
  if (/nuneaton|vernon/i.test(location)) return 'NUNEATON';
  return 'CV1';
}

function extractFullPostcode(location: string): string | null {
  const match = /\b(CV[1-7]\s?\d[A-Z]{2})\b/i.exec(location);
  return match ? normalizeUkPostcode(match[1]) : null;
}

/**
 * Deterministic Coventry district-to-district drive-time fallback.
 * Used ONLY when GOOGLE_MAPS_API_KEY is not configured in the environment.
 * Always produces realistic location-dependent times (never a fixed 25-min gap).
 * Note: When GOOGLE_MAPS_API_KEY IS configured and fails, the scheduler fails closed
 * instead of silently falling back to an unverified estimate.
 */
const COVENTRY_DRIVE_MINUTES: Record<string, Record<string, number>> = {
  CV1: { CV1: 10, CV2: 12, CV3: 14, CV4: 15, CV5: 13, CV6: 14, CV7: 20, WARWICK: 28, NUNEATON: 26 },
  CV2: { CV1: 12, CV2: 10, CV3: 15, CV4: 22, CV5: 18, CV6: 15, CV7: 16, WARWICK: 32, NUNEATON: 22 },
  CV3: { CV1: 14, CV2: 15, CV3: 10, CV4: 18, CV5: 18, CV6: 25, CV7: 25, WARWICK: 24, NUNEATON: 32 },
  CV4: { CV1: 15, CV2: 22, CV3: 18, CV4: 10, CV5: 14, CV6: 22, CV7: 28, WARWICK: 22, NUNEATON: 35 },
  CV5: { CV1: 13, CV2: 18, CV3: 18, CV4: 14, CV5: 10, CV6: 14, CV7: 22, WARWICK: 27, NUNEATON: 28 },
  CV6: { CV1: 14, CV2: 15, CV3: 25, CV4: 22, CV5: 14, CV6: 10, CV7: 12, WARWICK: 35, NUNEATON: 20 },
  CV7: { CV1: 20, CV2: 16, CV3: 25, CV4: 28, CV5: 22, CV6: 12, CV7: 10, WARWICK: 38, NUNEATON: 15 },
  WARWICK: { CV1: 28, CV2: 32, CV3: 24, CV4: 22, CV5: 27, CV6: 35, CV7: 38, WARWICK: 12, NUNEATON: 42 },
  NUNEATON: { CV1: 26, CV2: 22, CV3: 32, CV4: 35, CV5: 28, CV6: 20, CV7: 15, WARWICK: 42, NUNEATON: 12 },
};

function parseDurationSeconds(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(raw.trim());
  if (!match) return null;
  const secs = Number(match[1]);
  return Number.isFinite(secs) && secs >= 0 ? secs : null;
}

function buildEstimate(opts: {
  origin: string;
  destination: string;
  estimatedMinutes: number;
  staticMinutes?: number;
  distanceMeters?: number | null;
  source: JourneySource;
  verified: boolean;
  trafficAware: boolean;
  warning?: string;
}): JourneyEstimate {
  const est = Math.max(0, Math.round(opts.estimatedMinutes));
  const stat = Math.max(0, Math.round(opts.staticMinutes ?? est));
  return {
    origin: opts.origin,
    destination: opts.destination,
    estimatedMinutes: est,
    staticMinutes: stat,
    trafficDelayMinutes: Math.max(0, est - stat),
    safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
    requiredBufferMinutes: Math.max(MIN_APPOINTMENT_GAP_MINUTES, est + SAFETY_ALLOWANCE_MINUTES),
    distanceMeters: opts.distanceMeters ?? null,
    source: opts.source,
    verified: opts.verified,
    trafficAware: opts.trafficAware,
    navigationUrl: buildGoogleMapsDirectionsUrl(opts.origin, opts.destination),
    ...(opts.warning ? { warning: opts.warning } : {}),
  };
}

function buildFutureDepartureIso(date: string, time: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return undefined;
  // Treat scheduled UK time safely; only pass future departureTime > now + 2m & < now + 30d
  const parsed = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  const diffMs = parsed.getTime() - Date.now();
  if (diffMs > 2 * 60_000 && diffMs < 30 * 86_400_000) {
    return parsed.toISOString();
  }
  return undefined;
}

export async function estimateJourneyMinutes(
  originRaw: string,
  destinationRaw: string,
  options?: {
    departureTimeIso?: string;
    apiKey?: string;
    routeFetcher?: RouteFetcherFn;
  }
): Promise<JourneyEstimate> {
  const origin = cleanAddressPart(originRaw, 200) || 'Coventry, UK';
  const destination = cleanAddressPart(destinationRaw, 200) || 'Coventry, UK';

  // Exact same full address/postcode requires 0 driving minutes -> 25-min minimum appointment gap
  const normOrigin = origin.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normDest = destination.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normOrigin === normDest) {
    return buildEstimate({
      origin,
      destination,
      estimatedMinutes: 0,
      staticMinutes: 0,
      distanceMeters: 0,
      source: 'same_location',
      verified: true,
      trafficAware: false,
    });
  }

  // Test/override injection hook (keeps unit tests hermetic & deterministic)
  if (options?.routeFetcher) {
    return options.routeFetcher(origin, destination, options.departureTimeIso);
  }

  const timeBucket = options?.departureTimeIso ? options.departureTimeIso.slice(0, 13) : 'now';
  const cacheKey = `${normOrigin}::${normDest}::${timeBucket}`;

  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.estimate;
  }

  const apiKey = (options?.apiKey ?? process.env.GOOGLE_MAPS_API_KEY ?? '').trim();

  // When GOOGLE_MAPS_API_KEY is NOT yet configured, use realistic Coventry district estimates
  // (explicitly marked unverified so the dashboard clearly prompts adding the key for live traffic).
  if (!apiKey) {
    const oPc = extractFullPostcode(origin);
    const dPc = extractFullPostcode(destination);
    if (oPc && dPc && oPc === dPc) {
      return buildEstimate({
        origin,
        destination,
        estimatedMinutes: 0,
        staticMinutes: 0,
        distanceMeters: 0,
        source: 'same_location',
        verified: false,
        trafficAware: false,
        warning: 'Same postcode estimate — configure GOOGLE_MAPS_API_KEY for live Google Maps traffic.',
      });
    }
    const oDist = extractDistrictCode(origin);
    const dDist = extractDistrictCode(destination);
    const baseMins = COVENTRY_DRIVE_MINUTES[oDist]?.[dDist] ?? 15;
    // Slight realistic variance if same district but different full postcodes
    const sameDistrict = oDist === dDist;
    const estMins = sameDistrict && oPc && dPc && oPc !== dPc ? Math.max(8, baseMins) : baseMins;
    const estimate = buildEstimate({
      origin,
      destination,
      estimatedMinutes: estMins,
      staticMinutes: estMins,
      source: 'coventry_district_estimate',
      verified: false,
      trafficAware: false,
      warning: 'Using Coventry postcode-district estimate. Add GOOGLE_MAPS_API_KEY on the server for live Google Maps traffic times.',
    });
    routeCache.set(cacheKey, { estimate, expiresAt: Date.now() + CACHE_TTL_MS });
    return estimate;
  }

  // Respect latched 429/403/400 errors (no automatic retries)
  const latched = latchedErrorKeys.get(cacheKey) || latchedErrorKeys.get('__global__');
  if (latched && latched.expiresAt > Date.now()) {
    return buildEstimate({
      origin,
      destination,
      estimatedMinutes: 0,
      source: 'api_unavailable',
      verified: false,
      trafficAware: false,
      warning: latched.reason,
    });
  }

  try {
    const body: Record<string, unknown> = {
      origin: { address: origin },
      destination: { address: destination },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      languageCode: 'en-GB',
      units: 'IMPERIAL',
    };
    if (options?.departureTimeIso) {
      body.departureTime = options.departureTimeIso;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    let response: Response;
    try {
      response = await fetch(ROUTES_API_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters',
          'X-Goog-Maps-Solution-ID': SOLUTION_ATTRIBUTION_ID,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const reason = `Google Maps Routes API returned HTTP ${response.status}. Booking verification paused for safety.`;
      if (response.status === 429 || response.status === 403 || response.status === 400) {
        const keyToLatch = response.status === 400 ? cacheKey : '__global__';
        latchedErrorKeys.set(keyToLatch, { expiresAt: Date.now() + ERROR_LATCH_MS, reason });
      }
      return buildEstimate({
        origin,
        destination,
        estimatedMinutes: 0,
        source: 'api_unavailable',
        verified: false,
        trafficAware: false,
        warning: reason,
      });
    }

    const data = (await response.json()) as {
      routes?: Array<{
        duration?: string;
        staticDuration?: string;
        distanceMeters?: number;
      }>;
    };
    const primaryRoute = data.routes?.[0];
    const durationSec = parseDurationSeconds(primaryRoute?.duration);
    if (durationSec === null) {
      return buildEstimate({
        origin,
        destination,
        estimatedMinutes: 0,
        source: 'api_unavailable',
        verified: false,
        trafficAware: false,
        warning: 'Google Maps could not find a valid driving route between those addresses.',
      });
    }
    const staticSec = parseDurationSeconds(primaryRoute?.staticDuration) ?? durationSec;
    const estMins = Math.max(1, Math.ceil(durationSec / 60));
    const staticMins = Math.max(1, Math.ceil(staticSec / 60));
    const estimate = buildEstimate({
      origin,
      destination,
      estimatedMinutes: estMins,
      staticMinutes: staticMins,
      distanceMeters: typeof primaryRoute?.distanceMeters === 'number' ? primaryRoute.distanceMeters : null,
      source: 'google_maps_routes_live',
      verified: true,
      trafficAware: true,
    });
    routeCache.set(cacheKey, { estimate, expiresAt: Date.now() + CACHE_TTL_MS });
    return estimate;
  } catch {
    return buildEstimate({
      origin,
      destination,
      estimatedMinutes: 0,
      source: 'api_unavailable',
      verified: false,
      trafficAware: false,
      warning: 'Unable to reach Google Maps Routes API. Check network or API quota before confirming.',
    });
  }
}

export function getLessonPickupLocation(lesson: LessonSlot): string {
  return formatLocationLabel(lesson.pickupAddress, lesson.postcode);
}

export function getLessonDropoffLocation(lesson: LessonSlot): string {
  if (lesson.dropoffAddress || lesson.dropoffPostcode) {
    return formatLocationLabel(lesson.dropoffAddress || lesson.pickupAddress, lesson.dropoffPostcode || lesson.postcode);
  }
  return getLessonPickupLocation(lesson);
}

export async function evaluateSmartSlot(params: {
  lessons: LessonSlot[];
  instructorId: string;
  date: string;
  time: string;
  durationHours: number;
  pickupAddress: string;
  pickupPostcode: string;
  dropoffAddress?: string;
  dropoffPostcode?: string;
  excludeLessonId?: string;
  apiKey?: string;
  routeFetcher?: RouteFetcherFn;
  allowUnverifiedApiFailure?: boolean;
}): Promise<SmartSlotEvaluation> {
  const reqStart = parseTimeMinutes(params.time);
  const reqEnd = reqStart + Math.round(params.durationHours * 60);
  const endTime = formatMinutesToTime(reqEnd);
  const pickupLocation = formatLocationLabel(params.pickupAddress, params.pickupPostcode);
  const dropoffLocation =
    params.dropoffAddress || params.dropoffPostcode
      ? formatLocationLabel(params.dropoffAddress || params.pickupAddress, params.dropoffPostcode || params.pickupPostcode)
      : pickupLocation;

  const activeDayLessons = params.lessons
    .filter(
      (l) =>
        l.instructorId === params.instructorId &&
        l.date === params.date &&
        l.status !== 'Cancelled' &&
        (!params.excludeLessonId || l.id !== params.excludeLessonId)
    )
    .map((l) => ({
      lesson: l,
      start: parseTimeMinutes(l.time),
      end: parseTimeMinutes(l.time) + Math.round(l.durationHours * 60),
    }))
    .sort((a, b) => a.start - b.start);

  // 1. Direct overlap check (prevents double-booking the same instructor)
  for (const item of activeDayLessons) {
    if (reqStart < item.end && item.start < reqEnd) {
      const label = item.lesson.entryType === 'block' || item.lesson.entryType === 'break'
        ? `blocked (${item.lesson.focusTopic || 'Unavailable'})`
        : `booked at ${item.lesson.time}–${formatMinutesToTime(item.end)}`;
      return {
        available: false,
        instructorId: params.instructorId,
        date: params.date,
        time: params.time,
        endTime,
        durationHours: params.durationHours,
        pickupLocation,
        dropoffLocation,
        beforeJourney: null,
        afterJourney: null,
        requiredBufferBeforeMinutes: 0,
        requiredBufferAfterMinutes: 0,
        actualGapBeforeMinutes: null,
        actualGapAfterMinutes: null,
        conflict: {
          type: 'overlap',
          message: `Time overlap on ${params.date}: instructor is already ${label} (${item.lesson.postcode}).`,
          relatedLessonId: item.lesson.id,
          relatedLessonTime: item.lesson.time,
          relatedLessonEndTime: formatMinutesToTime(item.end),
          relatedLocation: getLessonDropoffLocation(item.lesson),
        },
      };
    }
  }

  // 2. Find immediate previous & next relevant bookings/blocks
  const prevItem = [...activeDayLessons].reverse().find((i) => i.end <= reqStart) || null;
  const nextItem = activeDayLessons.find((i) => i.start >= reqEnd) || null;

  let beforeJourney: JourneyEstimate | null = null;
  let afterJourney: JourneyEstimate | null = null;
  let requiredBufferBeforeMinutes = 0;
  let requiredBufferAfterMinutes = 0;
  let actualGapBeforeMinutes: number | null = null;
  let actualGapAfterMinutes: number | null = null;

  if (prevItem) {
    const prevIsBreak = prevItem.lesson.entryType === 'break' || prevItem.lesson.entryType === 'block';
    actualGapBeforeMinutes = reqStart - prevItem.end;
    if (!prevIsBreak) {
      const origin = getLessonDropoffLocation(prevItem.lesson);
      beforeJourney = await estimateJourneyMinutes(origin, pickupLocation, {
        departureTimeIso: buildFutureDepartureIso(params.date, formatMinutesToTime(prevItem.end)),
        apiKey: params.apiKey,
        routeFetcher: params.routeFetcher,
      });

      if (beforeJourney.source === 'api_unavailable' && !params.allowUnverifiedApiFailure) {
        return {
          available: false,
          instructorId: params.instructorId,
          date: params.date,
          time: params.time,
          endTime,
          durationHours: params.durationHours,
          pickupLocation,
          dropoffLocation,
          beforeJourney,
          afterJourney: null,
          requiredBufferBeforeMinutes: 0,
          requiredBufferAfterMinutes: 0,
          actualGapBeforeMinutes,
          actualGapAfterMinutes: null,
          conflict: {
            type: 'travel_api_unavailable',
            message: beforeJourney.warning || 'Unable to verify travel time from previous lesson. Booking held for safety.',
            relatedLessonId: prevItem.lesson.id,
            relatedLessonTime: prevItem.lesson.time,
            relatedLessonEndTime: formatMinutesToTime(prevItem.end),
            relatedLocation: origin,
            journey: beforeJourney,
          },
        };
      }

      requiredBufferBeforeMinutes = beforeJourney.requiredBufferMinutes;
      if (actualGapBeforeMinutes < requiredBufferBeforeMinutes) {
        const earliestMins = prevItem.end + requiredBufferBeforeMinutes;
        const earliestAvailableTime = formatMinutesToTime(earliestMins);
        return {
          available: false,
          instructorId: params.instructorId,
          date: params.date,
          time: params.time,
          endTime,
          durationHours: params.durationHours,
          pickupLocation,
          dropoffLocation,
          beforeJourney,
          afterJourney: null,
          requiredBufferBeforeMinutes,
          requiredBufferAfterMinutes: 0,
          actualGapBeforeMinutes,
          actualGapAfterMinutes: null,
          conflict: {
            type: 'insufficient_travel_before',
            message: `Insufficient travel time from ${prevItem.lesson.postcode} (ends ${formatMinutesToTime(prevItem.end)}): journey is ${beforeJourney.estimatedMinutes} min + ${SAFETY_ALLOWANCE_MINUTES} min safety (min ${MIN_APPOINTMENT_GAP_MINUTES} min gap) = ${requiredBufferBeforeMinutes} min buffer required (only ${actualGapBeforeMinutes} min gap). Earliest available time: ${earliestAvailableTime}.`,
            relatedLessonId: prevItem.lesson.id,
            relatedLessonTime: prevItem.lesson.time,
            relatedLessonEndTime: formatMinutesToTime(prevItem.end),
            relatedLocation: origin,
            journey: beforeJourney,
            earliestAvailableTime,
          },
        };
      }
    }
  }

  if (nextItem) {
    const nextIsBreak = nextItem.lesson.entryType === 'break' || nextItem.lesson.entryType === 'block';
    actualGapAfterMinutes = nextItem.start - reqEnd;
    if (!nextIsBreak) {
      const dest = getLessonPickupLocation(nextItem.lesson);
      afterJourney = await estimateJourneyMinutes(dropoffLocation, dest, {
        departureTimeIso: buildFutureDepartureIso(params.date, endTime),
        apiKey: params.apiKey,
        routeFetcher: params.routeFetcher,
      });

      if (afterJourney.source === 'api_unavailable' && !params.allowUnverifiedApiFailure) {
        return {
          available: false,
          instructorId: params.instructorId,
          date: params.date,
          time: params.time,
          endTime,
          durationHours: params.durationHours,
          pickupLocation,
          dropoffLocation,
          beforeJourney,
          afterJourney,
          requiredBufferBeforeMinutes,
          requiredBufferAfterMinutes: 0,
          actualGapBeforeMinutes,
          actualGapAfterMinutes,
          conflict: {
            type: 'travel_api_unavailable',
            message: afterJourney.warning || 'Unable to verify travel time to next lesson. Booking held for safety.',
            relatedLessonId: nextItem.lesson.id,
            relatedLessonTime: nextItem.lesson.time,
            relatedLessonEndTime: formatMinutesToTime(nextItem.end),
            relatedLocation: dest,
            journey: afterJourney,
          },
        };
      }

      requiredBufferAfterMinutes = afterJourney.requiredBufferMinutes;
      if (actualGapAfterMinutes < requiredBufferAfterMinutes) {
        const latestFinishMins = nextItem.start - requiredBufferAfterMinutes;
        const latestFinishTime = formatMinutesToTime(latestFinishMins);
        return {
          available: false,
          instructorId: params.instructorId,
          date: params.date,
          time: params.time,
          endTime,
          durationHours: params.durationHours,
          pickupLocation,
          dropoffLocation,
          beforeJourney,
          afterJourney,
          requiredBufferBeforeMinutes,
          requiredBufferAfterMinutes,
          actualGapBeforeMinutes,
          actualGapAfterMinutes,
          conflict: {
            type: 'insufficient_travel_after',
            message: `Insufficient travel time to next lesson in ${nextItem.lesson.postcode} (starts ${nextItem.lesson.time}): journey is ${afterJourney.estimatedMinutes} min + ${SAFETY_ALLOWANCE_MINUTES} min safety (min ${MIN_APPOINTMENT_GAP_MINUTES} min gap) = ${requiredBufferAfterMinutes} min buffer required (only ${actualGapAfterMinutes} min gap). Lesson must finish by ${latestFinishTime}.`,
            relatedLessonId: nextItem.lesson.id,
            relatedLessonTime: nextItem.lesson.time,
            relatedLessonEndTime: formatMinutesToTime(nextItem.end),
            relatedLocation: dest,
            journey: afterJourney,
            latestFinishTime,
          },
        };
      }
    }
  }

  return {
    available: true,
    instructorId: params.instructorId,
    date: params.date,
    time: params.time,
    endTime,
    durationHours: params.durationHours,
    pickupLocation,
    dropoffLocation,
    beforeJourney,
    afterJourney,
    requiredBufferBeforeMinutes,
    requiredBufferAfterMinutes,
    actualGapBeforeMinutes,
    actualGapAfterMinutes,
    conflict: null,
  };
}

export async function analyzeInstructorDaySchedule(params: {
  lessons: LessonSlot[];
  instructorId: string;
  date: string;
  studentNames?: Map<string, string>;
  apiKey?: string;
  routeFetcher?: RouteFetcherFn;
}): Promise<{
  legs: ScheduleLegAnalysis[];
  availableNextBookingTime: string | null;
  conflictCount: number;
  trafficAlertCount: number;
  liveApiConfigured: boolean;
}> {
  const dayLessons = params.lessons
    .filter(
      (l) =>
        l.instructorId === params.instructorId &&
        l.date === params.date &&
        l.status !== 'Cancelled' &&
        l.entryType !== 'break' &&
        l.entryType !== 'block'
    )
    .sort((a, b) => parseTimeMinutes(a.time) - parseTimeMinutes(b.time));

  const legs: ScheduleLegAnalysis[] = [];
  let conflictCount = 0;
  let trafficAlertCount = 0;

  for (let i = 0; i < dayLessons.length - 1; i++) {
    const prev = dayLessons[i];
    const next = dayLessons[i + 1];
    const prevStart = parseTimeMinutes(prev.time);
    const prevEnd = prevStart + Math.round(prev.durationHours * 60);
    const nextStart = parseTimeMinutes(next.time);
    const nextEnd = nextStart + Math.round(next.durationHours * 60);
    const actualGapMinutes = nextStart - prevEnd;

    const origin = getLessonDropoffLocation(prev);
    const destination = getLessonPickupLocation(next);
    const journey = await estimateJourneyMinutes(origin, destination, {
      departureTimeIso: buildFutureDepartureIso(params.date, formatMinutesToTime(prevEnd)),
      apiKey: params.apiKey,
      routeFetcher: params.routeFetcher,
    });

    const isOverlap = actualGapMinutes < 0;
    const isInsufficient = journey.source !== 'api_unavailable' && actualGapMinutes < journey.requiredBufferMinutes;
    const hasConflict = isOverlap || isInsufficient || journey.source === 'api_unavailable';
    const trafficWarning = journey.trafficDelayMinutes > 0 && actualGapMinutes < journey.requiredBufferMinutes;

    if (hasConflict) conflictCount += 1;
    if (trafficWarning) trafficAlertCount += 1;

    let conflictReason: string | null = null;
    if (isOverlap) {
      conflictReason = `Overlaps by ${Math.abs(actualGapMinutes)} minutes — reschedule or adjust duration.`;
    } else if (journey.source === 'api_unavailable') {
      conflictReason = journey.warning || 'Travel time could not be verified with Google Maps.';
    } else if (isInsufficient) {
      conflictReason = `Short by ${journey.requiredBufferMinutes - actualGapMinutes} minutes (need ${journey.requiredBufferMinutes} min buffer, have ${actualGapMinutes} min).`;
    }

    legs.push({
      previousLessonId: prev.id,
      previousLessonTime: prev.time,
      previousLessonEndTime: formatMinutesToTime(prevEnd),
      previousLabel: params.studentNames?.get(prev.studentId) || 'Learner',
      previousLocation: prev.dropoffAddress || prev.pickupAddress,
      previousPostcode: prev.dropoffPostcode || prev.postcode,
      nextLessonId: next.id,
      nextLessonTime: next.time,
      nextLessonEndTime: formatMinutesToTime(nextEnd),
      nextLabel: params.studentNames?.get(next.studentId) || 'Learner',
      nextLocation: next.pickupAddress,
      nextPostcode: next.postcode,
      googleEstimatedMinutes: journey.estimatedMinutes,
      staticMinutes: journey.staticMinutes,
      trafficDelayMinutes: journey.trafficDelayMinutes,
      safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
      requiredBufferMinutes: journey.requiredBufferMinutes,
      actualGapMinutes,
      availableNextBookingTime: formatMinutesToTime(prevEnd + journey.requiredBufferMinutes),
      hasConflict,
      trafficWarning,
      conflictReason,
      navigationUrl: journey.navigationUrl,
      source: journey.source,
      verified: journey.verified,
      trafficAware: journey.trafficAware,
    });
  }

  let availableNextBookingTime: string | null = '08:00';
  if (dayLessons.length > 0) {
    const last = dayLessons[dayLessons.length - 1];
    const lastEnd = parseTimeMinutes(last.time) + Math.round(last.durationHours * 60);
    // Estimate next booking slot time from last lesson dropoff toward central Coventry CV1
    const tailJourney = await estimateJourneyMinutes(getLessonDropoffLocation(last), 'Coventry, CV1, UK', {
      departureTimeIso: buildFutureDepartureIso(params.date, formatMinutesToTime(lastEnd)),
      apiKey: params.apiKey,
      routeFetcher: params.routeFetcher,
    });
    availableNextBookingTime = formatMinutesToTime(lastEnd + tailJourney.requiredBufferMinutes);
  }

  return {
    legs,
    availableNextBookingTime,
    conflictCount,
    trafficAlertCount,
    liveApiConfigured: Boolean((params.apiKey ?? process.env.GOOGLE_MAPS_API_KEY ?? '').trim()),
  };
}
