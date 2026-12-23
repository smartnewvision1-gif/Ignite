import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  ShieldAlert,
} from 'lucide-react';
import type { Instructor } from '../types';
import { getApiUrl } from '../lib/portalConfig';

export interface SmartScheduleLeg {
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
  source: string;
  verified: boolean;
  trafficAware: boolean;
}

interface SmartScheduleResponse {
  date: string;
  instructorId: string;
  instructorName: string;
  safetyAllowanceMinutes: number;
  suggestedTrafficMessage: string;
  legs: SmartScheduleLeg[];
  availableNextBookingTime: string | null;
  conflictCount: number;
  trafficAlertCount: number;
  liveApiConfigured: boolean;
}

interface SmartSchedulingPanelProps {
  staffToken?: string | null;
  instructors: Instructor[];
  date: string;
  onChangeDate?: (nextDate: string) => void;
  selectedInstructorId?: string;
  onSelectInstructor?: (id: string) => void;
  refreshKey?: number;
  onOpenTrafficAlert?: (lessonId: string) => void;
  onOpenAddBlock?: () => void;
  onOpenDiary?: () => void;
}

export function SmartSchedulingPanel({
  staffToken,
  instructors,
  date,
  onChangeDate,
  selectedInstructorId,
  onSelectInstructor,
  refreshKey = 0,
  onOpenTrafficAlert,
  onOpenAddBlock,
  onOpenDiary,
}: SmartSchedulingPanelProps) {
  const [internalInstId, setInternalInstId] = useState(instructors[0]?.id || 'inst-1');
  const activeInstId =
    selectedInstructorId && selectedInstructorId !== 'all' ? selectedInstructorId : internalInstId;

  const [report, setReport] = useState<SmartScheduleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!staffToken || !activeInstId || !date) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ date, instructorId: activeInstId });
      const res = await fetch(getApiUrl(`/api/diary/smart-schedule?${qs.toString()}`), {
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load travel-time schedule analysis.');
      }
      if (Array.isArray(data.reports)) {
        const matched =
          data.reports.find((r: SmartScheduleResponse) => r.instructorId === activeInstId) ||
          data.reports[0];
        if (matched) {
          setReport({
            ...matched,
            safetyAllowanceMinutes: data.safetyAllowanceMinutes ?? 5,
            suggestedTrafficMessage: data.suggestedTrafficMessage || '',
            liveApiConfigured: Boolean(data.liveMapsConfigured),
          });
        } else {
          setReport({
            date,
            instructorId: activeInstId,
            instructorName: instructors.find((i) => i.id === activeInstId)?.name || 'Instructor',
            safetyAllowanceMinutes: data.safetyAllowanceMinutes ?? 5,
            suggestedTrafficMessage: data.suggestedTrafficMessage || '',
            legs: [],
            availableNextBookingTime: '09:00',
            conflictCount: 0,
            trafficAlertCount: 0,
            liveApiConfigured: Boolean(data.liveMapsConfigured),
          });
        }
      } else {
        setReport(data as SmartScheduleResponse);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach scheduling service.');
    } finally {
      setLoading(false);
    }
  }, [staffToken, activeInstId, date]);

  useEffect(() => {
    void loadReport();
  }, [loadReport, refreshKey]);

  const activeInstructor = instructors.find((i) => i.id === activeInstId) || instructors[0];

  return (
    <section
      aria-label="Intelligent travel-time scheduling"
      className="rounded-2xl border border-[#1B43B8]/30 bg-gradient-to-br from-[#040B20] via-[#0A1B4D] to-[#0E266B] text-white shadow-lg overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-5 py-4 border-b border-white/15 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#F2C144]">
            <Route className="w-4 h-4" aria-hidden="true" />
            <span>Intelligent Travel-Time Scheduling</span>
            <span className="text-white/40" aria-hidden="true">·</span>
            <span className="text-white/85 normal-case tracking-normal font-medium">
              Journey + 5 min safety allowance (No fixed 25-min gap)
            </span>
          </div>
          <h2 className="text-lg font-bold text-white">
            Consecutive Lesson Buffers &amp; Live Route Checks
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onChangeDate && (
            <input
              type="date"
              aria-label="Smart schedule date"
              value={date}
              onChange={(e) => onChangeDate(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white/10 border border-white/25 rounded-lg text-white focus:outline-none focus:border-[#F2C144]"
            />
          )}
          <select
            aria-label="Smart schedule instructor"
            value={activeInstId}
            onChange={(e) => {
              const next = e.target.value;
              setInternalInstId(next);
              onSelectInstructor?.(next);
            }}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-white/10 border border-white/25 rounded-lg text-white focus:outline-none focus:border-[#F2C144]"
          >
            {instructors.map((inst) => (
              <option key={inst.id} value={inst.id} className="text-slate-900 bg-white">
                {inst.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadReport()}
            disabled={loading || !staffToken}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#040B20] bg-[#F2C144] hover:bg-[#e5b537] disabled:opacity-60 rounded-lg transition-colors"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Refresh
          </button>
          {onOpenAddBlock && (
            <button
              type="button"
              onClick={onOpenAddBlock}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#2350cf] border border-white/20 rounded-lg transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              Add Break / Block
            </button>
          )}
          {onOpenDiary && (
            <button
              type="button"
              onClick={onOpenDiary}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors"
            >
              Open Full Diary
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {!staffToken ? (
          <p className="text-sm text-white/80">
            Unlock the staff portal to view live Google Maps consecutive lesson buffers.
          </p>
        ) : error ? (
          <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-100 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : (
          <>
            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3">
                <p className="text-[11px] uppercase tracking-wider text-white/70">Consecutive Legs</p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-white mt-0.5">
                  {report ? report.legs.length : '—'}
                </p>
                <p className="text-[11px] text-white/65 truncate">{activeInstructor?.name || 'Instructor'}</p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3">
                <p className="text-[11px] uppercase tracking-wider text-white/70">Scheduling Conflicts</p>
                <p
                  className={`text-xl font-extrabold font-mono tabular-nums mt-0.5 ${
                    (report?.conflictCount ?? 0) > 0 ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {report ? report.conflictCount : '—'}
                </p>
                <p className="text-[11px] text-white/65">
                  {(report?.conflictCount ?? 0) > 0 ? 'Action recommended' : 'All buffers healthy'}
                </p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3">
                <p className="text-[11px] uppercase tracking-wider text-white/70">Traffic Delay Alerts</p>
                <p
                  className={`text-xl font-extrabold font-mono tabular-nums mt-0.5 ${
                    (report?.trafficAlertCount ?? 0) > 0 ? 'text-[#F2C144]' : 'text-white'
                  }`}
                >
                  {report ? report.trafficAlertCount : '—'}
                </p>
                <p className="text-[11px] text-white/65">Never auto-cancels bookings</p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3">
                <p className="text-[11px] uppercase tracking-wider text-white/70">Next Available Time</p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-[#F2C144] mt-0.5">
                  {report?.availableNextBookingTime || '—'}
                </p>
                <p className="text-[11px] text-white/65">Includes drive + 5 min safety</p>
              </div>
            </div>

            {/* Source Indicator */}
            {report && (
              <div
                className={`rounded-lg px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                  report.liveApiConfigured
                    ? 'bg-emerald-950/40 border-emerald-400/35 text-emerald-100'
                    : 'bg-amber-950/40 border-[#F2C144]/40 text-amber-100'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {report.liveApiConfigured ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
                  )}
                  {report.liveApiConfigured
                    ? 'Connected to Google Maps Routes API with live traffic estimates.'
                    : 'Using Coventry postcode-district drive estimates. Set GOOGLE_MAPS_API_KEY on the server to enable live Google Maps traffic routing.'}
                </span>
                <span className="font-mono text-[11px] text-white/80">
                  Rule: Drive + {report.safetyAllowanceMinutes} min safety
                </span>
              </div>
            )}

            {/* Legs List */}
            {loading && !report ? (
              <p className="text-sm text-white/80 py-3 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Calculating journey times between consecutive lessons…
              </p>
            ) : report && report.legs.length === 0 ? (
              <div className="rounded-xl border border-white/15 bg-white/5 px-4 py-4 text-sm text-white/80">
                No consecutive lesson pairs scheduled for <strong>{date}</strong>. First open slot starts at{' '}
                <span className="font-mono text-[#F2C144]">{report.availableNextBookingTime || '08:00'}</span>.
              </div>
            ) : (
              <div className="space-y-3">
                {report?.legs.map((leg) => (
                  <div
                    key={`${leg.previousLessonId}-${leg.nextLessonId}`}
                    className={`rounded-xl border p-4 space-y-3 ${
                      leg.hasConflict
                        ? 'bg-rose-950/45 border-rose-400/50'
                        : 'bg-white/10 border-white/15'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-[11px] uppercase tracking-wider text-white/65">
                            Previous Lesson Ends {leg.previousLessonEndTime}
                          </p>
                          <p className="text-sm font-semibold text-white truncate">{leg.previousLabel}</p>
                          <p className="text-xs text-white/80 flex items-center gap-1 truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#F2C144] shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {leg.previousLocation}, <span className="font-mono">{leg.previousPostcode}</span>
                            </span>
                          </p>
                        </div>

                        <div className="space-y-0.5 min-w-0">
                          <p className="text-[11px] uppercase tracking-wider text-white/65">
                            Next Pickup Starts {leg.nextLessonTime}
                          </p>
                          <p className="text-sm font-semibold text-white truncate">{leg.nextLabel}</p>
                          <p className="text-xs text-white/80 flex items-center gap-1 truncate">
                            <Navigation className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {leg.nextLocation}, <span className="font-mono">{leg.nextPostcode}</span>
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={leg.navigationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#2350cf] border border-white/25 rounded-lg whitespace-nowrap"
                        >
                          Google Maps Directions
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                        {(leg.hasConflict || leg.trafficWarning) && onOpenTrafficAlert && (
                          <button
                            type="button"
                            onClick={() => onOpenTrafficAlert(leg.nextLessonId)}
                            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#040B20] bg-[#F2C144] hover:bg-[#e5b537] rounded-lg whitespace-nowrap"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            Notify Running Late
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Buffer Breakdown Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-white/15 text-xs">
                      <div className="rounded-lg bg-black/25 px-2.5 py-2">
                        <p className="text-white/60 text-[11px]">Est. Drive Time</p>
                        <p className="font-mono font-bold text-white tabular-nums mt-0.5">
                          {leg.googleEstimatedMinutes} min
                          {leg.trafficDelayMinutes > 0 && (
                            <span className="text-[#F2C144] ml-1">(+{leg.trafficDelayMinutes} traffic)</span>
                          )}
                        </p>
                      </div>
                      <div className="rounded-lg bg-black/25 px-2.5 py-2">
                        <p className="text-white/60 text-[11px]">Safety Allowance</p>
                        <p className="font-mono font-bold text-[#F2C144] tabular-nums mt-0.5">
                          +{leg.safetyAllowanceMinutes} min
                        </p>
                      </div>
                      <div className="rounded-lg bg-black/25 px-2.5 py-2">
                        <p className="text-white/60 text-[11px]">Required Buffer</p>
                        <p className="font-mono font-bold text-white tabular-nums mt-0.5">
                          {leg.requiredBufferMinutes} min
                        </p>
                      </div>
                      <div className="rounded-lg bg-black/25 px-2.5 py-2">
                        <p className="text-white/60 text-[11px]">Actual Gap</p>
                        <p
                          className={`font-mono font-bold tabular-nums mt-0.5 ${
                            leg.hasConflict ? 'text-rose-300' : 'text-emerald-300'
                          }`}
                        >
                          {leg.actualGapMinutes} min
                        </p>
                      </div>
                      <div className="rounded-lg bg-black/25 px-2.5 py-2">
                        <p className="text-white/60 text-[11px]">Next Safe Start</p>
                        <p className="font-mono font-bold text-emerald-200 tabular-nums mt-0.5 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {leg.availableNextBookingTime}
                        </p>
                      </div>
                    </div>

                    {leg.conflictReason && (
                      <p className="text-xs font-medium text-rose-100 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#F2C144] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          {leg.conflictReason} Confirmed bookings are never auto-cancelled — notify the learner if delayed.
                        </span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
