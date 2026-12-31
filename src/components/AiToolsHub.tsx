import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, MessageSquare } from 'lucide-react';
import type { Instructor, SiteSettings, TransmissionType } from '../types';
import { AiAutomationAgentsPanel } from './AiAutomationAgentsPanel';
import { AiVoiceAgentsPanel } from './AiVoiceAgentsPanel';
import { sanitizeInput } from '../lib/sanitize';
import { getApiUrl } from '../lib/portalConfig';

type ToolTab = 'agents' | 'voice' | 'marketing' | 'scheduler' | 'readiness' | 'coach';

interface AiToolsHubProps {
  settings: SiteSettings;
  instructors: Instructor[];
  staffUnlocked: boolean;
  onApplyOgFromAi: (ogTitle: string, ogDescription: string) => void;
  onOpenConcierge: () => void;
  onBookMatch: (postcode: string, transmission: TransmissionType) => void;
}

interface MarketingResult {
  campaignTitle: string;
  ogTitle: string;
  ogDescription: string;
  socialPost: string;
  emailSubject: string;
  smsCopy: string;
}

interface SchedulerResult {
  recommendedInstructor: string;
  vehicle: string;
  suggestedSlot: string;
  estimatedTransitMinutes: number;
  routeRationale: string;
  backupInstructor: string;
  backupSlot: string;
}

interface ReadinessResult {
  readinessScore: number;
  readinessBand: string;
  recommendedHours: number;
  summary: string;
  strengths: string[];
  priorityDrills: string[];
}

interface CoachResult {
  headline: string;
  recapMessage: string;
  takeaways: string[];
  nextFocus: string;
  readinessChange: number;
}

const TOOL_TABS: Array<{ id: ToolTab; label: string; staffOnly?: boolean }> = [
  { id: 'agents', label: 'AI Agents Suite (8)', staffOnly: true },
  { id: 'voice', label: 'Voice Agents (4)', staffOnly: true },
  { id: 'scheduler', label: 'Smart Scheduler', staffOnly: true },
  { id: 'readiness', label: 'Readiness Predictor' },
  { id: 'coach', label: 'Lesson Coach', staffOnly: true },
  { id: 'marketing', label: 'Marketing Engine', staffOnly: true },
];

async function safeParseJson<T>(res: Response): Promise<T | null> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function AiToolsHub({
  settings,
  instructors,
  staffUnlocked,
  onApplyOgFromAi,
  onOpenConcierge,
  onBookMatch,
}: AiToolsHubProps) {
  const [activeTab, setActiveTab] = useState<ToolTab>(staffUnlocked ? 'agents' : 'readiness');
  const visibleTabs = staffUnlocked ? TOOL_TABS : TOOL_TABS.filter((tab) => !tab.staffOnly);
  const activeInstructors = instructors.filter((i) => !i.status || i.status === 'Active');
  const rosterInstructors = activeInstructors.length > 0 ? activeInstructors : instructors.slice(0, 1);

  useEffect(() => {
    const tabDef = TOOL_TABS.find((t) => t.id === activeTab);
    if (!staffUnlocked && tabDef?.staffOnly) {
      setActiveTab('readiness');
    }
  }, [staffUnlocked, activeTab]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [appliedOg, setAppliedOg] = useState(false);

  const manualOn = settings.manualLessonsEnabled !== false;
  const autoOn = settings.automaticLessonsEnabled === true;
  const intensiveOn = settings.intensiveCoursesEnabled !== false;
  const rawModes: TransmissionType[] = [
    ...(manualOn ? (['Manual'] as const) : []),
    ...(autoOn ? (['Automatic'] as const) : []),
    ...(intensiveOn ? (['Intensive'] as const) : []),
  ];
  const availableModes: TransmissionType[] = rawModes.length > 0 ? rawModes : ['Manual'];

  // Smart Scheduler state
  const [schedPostcode, setSchedPostcode] = useState('CV1 2GT');
  const [schedTrans, setSchedTrans] = useState<TransmissionType>(() => availableModes[0]);
  const [schedPref, setSchedPref] = useState('Weekday mornings (09:00–12:00)');
  const [schedLoading, setSchedLoading] = useState(false);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [schedResult, setSchedResult] = useState<SchedulerResult | null>(null);

  useEffect(() => {
    if (!availableModes.includes(schedTrans)) {
      setSchedTrans(availableModes[0]);
    }
  }, [manualOn, autoOn, intensiveOn, schedTrans]);

  // Readiness Predictor state
  const [roundabouts, setRoundabouts] = useState(74);
  const [parking, setParking] = useState(66);
  const [dualCarriageway, setDualCarriageway] = useState(78);
  const [hazards, setHazards] = useState(82);
  const [hoursLogged, setHoursLogged] = useState(24);
  const [mockMinors, setMockMinors] = useState(7);
  const [mockSerious, setMockSerious] = useState(0);
  const [readyLoading, setReadyLoading] = useState(false);
  const [readyError, setReadyError] = useState<string | null>(null);
  const [readyResult, setReadyResult] = useState<ReadinessResult | null>(null);

  // Lesson Coach state
  const [coachStudent, setCoachStudent] = useState('Amelia');
  const [coachNotes, setCoachNotes] = useState(
    'Coventry Ring Road exits much smoother, checked left mirror before lane change. Slight hesitation emerging right in Earlsdon. Reverse bay park straight on second attempt—remember to pause for pedestrians behind.'
  );
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [coachResult, setCoachResult] = useState<CoachResult | null>(null);

  // Marketing Engine state
  const [mktAudience, setMktAudience] = useState('Warwick & Coventry university students');
  const [mktCity, setMktCity] = useState('Coventry, Warwick & Nuneaton');
  const [mktTone, setMktTone] = useState('Confident & reassuring');
  const [mktLoading, setMktLoading] = useState(false);
  const [mktError, setMktError] = useState<string | null>(null);
  const [mktResult, setMktResult] = useState<MarketingResult | null>(null);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  function buildLocalSchedulerMatch(cleanPostcode: string): SchedulerResult {
    const primary = rosterInstructors[0];
    const pcUpper = cleanPostcode.toUpperCase();
    const outcode = pcUpper.split(/\s+/)[0] || 'CV1';
    const backup = rosterInstructors[1];
    const inCoventry = /^CV[1-6]\b/.test(outcode);
    const transitMinutes = inCoventry ? (outcode === 'CV1' || outcode === 'CV2' ? 8 : 12) : 18;

    return {
      recommendedInstructor: primary?.name || settings.leadInstructorName,
      vehicle: primary?.vehicle || 'Dual-Control Tuition Vehicle',
      suggestedSlot: `${schedPref} · Next available`,
      estimatedTransitMinutes: transitMinutes,
      routeRationale: inCoventry
        ? `${primary?.name || settings.leadInstructorName} covers ${outcode} directly from Coventry with ${schedTrans} tuition. Lessons start in Coventry (CV1–CV6 pick-up) with practice routes around Bayton Road Test Centre, Warwick, and Nuneaton.`
        : `Note: pick-up is Coventry (CV1–CV6) only. ${primary?.name || settings.leadInstructorName} can arrange pick-up from the nearest Coventry meeting point for ${schedTrans} lessons.`,
      backupInstructor: backup ? backup.name : `${primary?.name || settings.leadInstructorName} (same instructor)`,
      backupSlot: backup ? `Alternate ${schedPref}` : 'Alternative weekday or weekend window',
    };
  }

  function buildLocalReadinessResult(): ReadinessResult {
    const skillAvg = Math.round((roundabouts + parking + dualCarriageway + hazards) / 4);
    const minorPenalty = Math.min(24, Math.max(0, mockMinors - 4) * 2);
    const seriousPenalty = Math.min(35, mockSerious * 15);
    const hourBonus = Math.min(12, Math.floor(hoursLogged / 6) * 2);
    const readinessScore = Math.max(15, Math.min(98, skillAvg - minorPenalty - seriousPenalty + hourBonus));
    const readinessBand =
      readinessScore >= 82 && mockSerious === 0
        ? 'Test Ready'
        : readinessScore >= 65
          ? 'Nearly Ready'
          : 'Building Foundations';
    const recommendedHours =
      readinessBand === 'Test Ready' ? 4 : readinessBand === 'Nearly Ready' ? 10 : Math.max(16, 40 - hoursLogged);

    const skills = [
      { label: 'Roundabouts & lane discipline', score: roundabouts },
      { label: 'Parking & manoeuvres', score: parking },
      { label: 'Dual carriageways & fast roads', score: dualCarriageway },
      { label: 'Hazard perception & mirrors', score: hazards },
    ].sort((a, b) => b.score - a.score);

    return {
      readinessScore,
      readinessBand,
      recommendedHours,
      summary:
        mockSerious > 0
          ? `Your mock currently includes ${mockSerious} serious fault${mockSerious === 1 ? '' : 's'}, so focus on eliminating repeat faults before sitting the practical test.`
          : readinessBand === 'Test Ready'
            ? 'Strong consistency across core DVSA skills. A short polish and mock test drive will help keep nerves calm on test day.'
            : 'Good progress so far. Targeted practice on your lower-scoring areas will quickly bring minor faults down.',
      strengths: skills.slice(0, 2).map((s) => `${s.label} (${s.score}%)`),
      priorityDrills: skills.slice(-2).map((s) => `${s.label} — currently ${s.score}%`),
    };
  }

  async function runScheduler(e: React.FormEvent) {
    e.preventDefault();
    setSchedError(null);
    setSchedLoading(true);
    const cleanPostcode = sanitizeInput(schedPostcode, 16);
    try {
      const res = await fetch(getApiUrl('/api/ai/scheduler'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postcode: cleanPostcode,
          transmission: schedTrans,
          preference: sanitizeInput(schedPref, 120),
          instructors: rosterInstructors.map((i) => ({
            name: i.name,
            zones: i.zones,
            transmission: i.transmission,
            vehicle: i.vehicle,
            passRate: i.passRate,
          })),
        }),
      });
      const data = await safeParseJson<SchedulerResult & { error?: string }>(res);
      if (res.ok && data && data.recommendedInstructor) {
        setSchedResult(data);
        return;
      }
      if (data?.error && res.status >= 400 && res.status < 500 && res.status !== 404) {
        throw new Error(data.error);
      }
      setSchedResult(buildLocalSchedulerMatch(cleanPostcode));
    } catch (err) {
      if (err instanceof Error && !/json|doctype|failed to fetch|network/i.test(err.message)) {
        setSchedError(err.message);
      } else {
        setSchedResult(buildLocalSchedulerMatch(cleanPostcode));
      }
    } finally {
      setSchedLoading(false);
    }
  }

  async function runReadiness(e: React.FormEvent) {
    e.preventDefault();
    setReadyError(null);
    setReadyLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/ai/readiness'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roundabouts,
          parking,
          dualCarriageway,
          hazards,
          hoursLogged,
          mockMinors,
          mockSerious,
        }),
      });
      const data = await safeParseJson<ReadinessResult & { error?: string }>(res);
      if (res.ok && data && typeof data.readinessScore === 'number') {
        setReadyResult(data);
        return;
      }
      setReadyResult(buildLocalReadinessResult());
    } catch {
      setReadyResult(buildLocalReadinessResult());
    } finally {
      setReadyLoading(false);
    }
  }

  async function runCoach(e: React.FormEvent) {
    e.preventDefault();
    setCoachError(null);
    setCoachLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/ai/lesson-coach'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: sanitizeInput(coachStudent, 60),
          notes: sanitizeInput(coachNotes, 1000),
          currentReadiness: 76,
        }),
      });
      const data = await safeParseJson<CoachResult & { error?: string }>(res);
      if (!data) throw new Error('AI Lesson Coach is unavailable on this deployment right now.');
      if (!res.ok) throw new Error(data.error || 'Could not generate lesson recap.');
      setCoachResult(data);
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Unable to reach AI Lesson Coach.');
    } finally {
      setCoachLoading(false);
    }
  }

  async function runMarketing(e: React.FormEvent) {
    e.preventDefault();
    setMktError(null);
    setAppliedOg(false);
    setMktLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/ai/marketing'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audience: sanitizeInput(mktAudience, 140),
          city: sanitizeInput(mktCity, 80),
          tone: sanitizeInput(mktTone, 60),
          promoCode: settings.promoCode,
          discountPct: settings.discountPct,
        }),
      });
      const data = await safeParseJson<MarketingResult & { error?: string }>(res);
      if (!data) throw new Error('AI Marketing Engine is unavailable on this deployment right now.');
      if (!res.ok) throw new Error(data.error || 'Could not generate campaign.');
      setMktResult(data);
    } catch (err) {
      setMktError(err instanceof Error ? err.message : 'Unable to reach AI Marketing Engine.');
    } finally {
      setMktLoading(false);
    }
  }

  return (
    <section id="ai-tools" className="py-16 md:py-24 border-t border-slate-200 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#1B43B8] mb-2">
              {staffUnlocked
                ? 'Staff / Admin Only · Alisha AI Assistant + 8 specialised automation agents & coaching tools'
                : 'Alisha AI Assistant & Learner Readiness Check'}
            </p>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
              {staffUnlocked
                ? 'Automate customer service, calls, marketing, social media & coaching.'
                : 'Check your driving test readiness.'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenConcierge}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-base font-medium text-[#1B43B8] border border-[#1B43B8]/30 rounded-lg hover:bg-[#EEF2FC] transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            Ask Alisha (AI Assistant)
          </button>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg mb-8">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 text-base font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="border border-slate-200 rounded-xl bg-[#F7F8FB] p-6 md:p-8 leading-[1.5]">
          {staffUnlocked && activeTab === 'agents' && <AiAutomationAgentsPanel />}

          {staffUnlocked && activeTab === 'voice' && <AiVoiceAgentsPanel settings={settings} />}

          {staffUnlocked && activeTab === 'scheduler' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form onSubmit={runScheduler} className="lg:col-span-5 space-y-4">
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">01. AI Smart Scheduler</h3>
                  <p className="text-base text-slate-600 mt-1 leading-[1.5]">
                    Matches your postcode and gearbox preference to the closest Top Experienced Approved Driving Instructor to cut transit delays.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Pick-up postcode (Coventry only · CV1–CV6)
                  </label>
                  <input
                    type="text"
                    value={schedPostcode}
                    onChange={(e) => setSchedPostcode(e.target.value)}
                    placeholder="e.g. CV1 2GT, CV2 4BX, CV5 6EL"
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                  />
                  <p className="text-[13px] text-slate-600 mt-1">
                    Lessons start in Coventry only. We can take you to Warwick or Nuneaton for practice &amp; tests (no pick-up there).
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Transmission
                  </label>
                  <div
                    className={`grid gap-1 p-1 bg-slate-200/70 rounded-lg ${
                      availableModes.length === 1
                        ? 'grid-cols-1'
                        : availableModes.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-3'
                    }`}
                  >
                    {availableModes.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSchedTrans(mode)}
                        className={`min-h-[44px] py-2 text-base font-medium rounded-md transition-colors whitespace-nowrap ${
                          schedTrans === mode
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Preferred window
                  </label>
                  <select
                    value={schedPref}
                    onChange={(e) => setSchedPref(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                  >
                    <option>Weekday mornings (09:00–12:00)</option>
                    <option>Weekday afternoons (13:00–17:00)</option>
                    <option>Evenings after 17:30</option>
                    <option>Weekends (Saturday / Sunday)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={schedLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {schedLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {schedLoading ? 'Matching route…' : 'Find Best Instructor'}
                </button>
                {schedError && <p className="text-base text-red-700">{schedError}</p>}
              </form>

              <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8">
                {schedResult ? (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
                      <div>
                        <p className="text-[13px] font-medium text-[#1B43B8]">Primary route match</p>
                        <h4 className="text-2xl font-bold text-slate-900 mt-0.5">
                          {schedResult.recommendedInstructor}
                        </h4>
                        <p className="text-base text-slate-600">{schedResult.vehicle}</p>
                      </div>
                      <div className="text-left sm:text-right font-mono tabular-nums">
                        <p className="text-lg font-semibold text-slate-900">
                          ~{schedResult.estimatedTransitMinutes} min transit
                        </p>
                        <p className="text-[13px] text-slate-600">{schedResult.suggestedSlot}</p>
                      </div>
                    </div>
                    <p className="text-base leading-[1.5] text-slate-700">{schedResult.routeRationale}</p>
                    <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="text-sm text-slate-600">
                        Backup option: <span className="font-medium text-slate-900">{schedResult.backupInstructor}</span> ·{' '}
                        <span>{schedResult.backupSlot}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onBookMatch(schedPostcode.toUpperCase(), schedTrans)}
                        className="min-h-[44px] px-4 py-2 text-base font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Reserve This Match
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-base text-slate-600 space-y-2 leading-[1.5]">
                    <p className="font-medium text-slate-900">Active UK roster ready for pairing</p>
                    <p>
                      Enter a postcode and click Find Best Instructor to check coverage across{' '}
                      {rosterInstructors.length === 1
                        ? '1 active DVSA Approved Driving Instructor (ADI)'
                        : `${rosterInstructors.length} active DVSA Approved Driving Instructors (ADI)`}{' '}
                      and suggest a pickup window.
                    </p>
                    <div className="pt-4 divide-y divide-slate-200">
                      {rosterInstructors.map((inst) => (
                        <div key={inst.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                          <span className="font-medium text-slate-900">
                            {inst.name} · {inst.grade}
                          </span>
                          <span className="text-slate-600 font-mono">{inst.zones}</span>
                          <span className="text-slate-600">{inst.transmission}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'readiness' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form onSubmit={runReadiness} className="lg:col-span-5 space-y-4">
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">02. AI Test-Readiness Predictor</h3>
                  <p className="text-base text-slate-600 mt-1 leading-[1.5]">
                    Rate your core practical skills and latest mock faults for a DVSA-aligned readiness report.
                  </p>
                </div>
                {[
                  { label: 'Roundabout discipline', val: roundabouts, set: setRoundabouts },
                  { label: 'Bay & parallel parking', val: parking, set: setParking },
                  { label: 'Dual-carriageway merging', val: dualCarriageway, set: setDualCarriageway },
                  { label: 'Hazard anticipation', val: hazards, set: setHazards },
                ].map((slider) => (
                  <div key={slider.label}>
                    <div className="flex justify-between text-[13px] font-medium text-slate-700 mb-1">
                      <span>{slider.label}</span>
                      <span className="font-mono tabular-nums text-slate-900">{slider.val}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={slider.val}
                      aria-label={slider.label}
                      onChange={(e) => slider.set(Number(e.target.value))}
                      className="w-full accent-[#1B43B8]"
                    />
                  </div>
                ))}
                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-[13px] font-medium text-slate-700 mb-1">Hours</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={hoursLogged}
                      onChange={(e) => setHoursLogged(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-base font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[13px] font-medium text-slate-700 mb-1">Mock minors</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={mockMinors}
                      onChange={(e) => setMockMinors(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-base font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[13px] font-medium text-slate-700 mb-1">Serious faults</label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={mockSerious}
                      onChange={(e) => setMockSerious(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-base font-mono tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={readyLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {readyLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {readyLoading ? 'Evaluating driving profile…' : 'Predict Test Readiness'}
                </button>
                {readyError && <p className="text-base text-red-700">{readyError}</p>}
              </form>

              <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8">
                {readyResult ? (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-slate-200">
                      <div>
                        <p className="text-[13px] font-medium text-[#B47100]">{readyResult.readinessBand}</p>
                        <p className="text-4xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                          {readyResult.readinessScore}/100
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-[13px] text-slate-600">Suggested prep before booking</p>
                        <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                          {readyResult.recommendedHours} additional hours
                        </p>
                      </div>
                    </div>
                    <p className="text-base leading-[1.5] text-slate-700">{readyResult.summary}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900 mb-2">Current strengths</h4>
                        <ul className="space-y-1.5 text-base text-slate-700 list-disc pl-4">
                          {readyResult.strengths.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900 mb-2">Priority road drills</h4>
                        <ul className="space-y-1.5 text-base text-slate-700 list-disc pl-4">
                          {readyResult.priorityDrills.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-base text-slate-600 space-y-3 leading-[1.5]">
                    <p className="font-medium text-slate-900">DVSA practical test benchmark</p>
                    <p>
                      To pass the UK practical driving test you must commit 15 or fewer driving faults (minors) and zero serious or dangerous faults across roughly 40 minutes of driving, including 20 minutes of independent driving.
                    </p>
                    <p className="text-[13px] text-slate-600">
                      Adjust the sliders on the left and run the predictor to get tailored drill recommendations and estimated lesson hours remaining.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {staffUnlocked && activeTab === 'coach' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form onSubmit={runCoach} className="lg:col-span-5 space-y-4">
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">03. AI Lesson Coach</h3>
                  <p className="text-base text-slate-600 mt-1 leading-[1.5]">
                    Converts quick shorthand instructor notes into an encouraging, structured student recap.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Learner first name</label>
                  <input
                    type="text"
                    value={coachStudent}
                    onChange={(e) => setCoachStudent(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Instructor notes</label>
                  <textarea
                    rows={5}
                    value={coachNotes}
                    onChange={(e) => setCoachNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base leading-[1.5]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={coachLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {coachLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {coachLoading ? 'Drafting recap…' : 'Generate Student Recap'}
                </button>
                {coachError && <p className="text-base text-red-700">{coachError}</p>}
              </form>

              <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8">
                {coachResult ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200">
                      <h4 className="text-lg font-semibold text-slate-900">{coachResult.headline}</h4>
                      <span className="text-[13px] font-mono font-medium text-emerald-700 tabular-nums">
                        Suggested readiness +{coachResult.readinessChange}%
                      </span>
                    </div>
                    <p className="text-base leading-[1.5] text-slate-700">{coachResult.recapMessage}</p>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 mb-1.5">Key takeaways</p>
                      <ul className="space-y-1.5 text-base text-slate-700 list-disc pl-4">
                        {coachResult.takeaways.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-slate-600">
                        Next lesson focus: <span className="font-medium text-slate-900">{coachResult.nextFocus}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            'coach',
                            `${coachResult.headline}\n\n${coachResult.recapMessage}\n\nNext focus: ${coachResult.nextFocus}`
                          )
                        }
                        className="min-h-[44px] inline-flex items-center gap-1.5 text-base font-medium text-[#1B43B8] hover:underline"
                      >
                        {copiedKey === 'coach' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copiedKey === 'coach' ? 'Copied' : 'Copy recap'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-base text-slate-600 space-y-2 leading-[1.5]">
                    <p className="font-medium text-slate-900">Clear feedback after every lesson</p>
                    <p>
                      Enter quick driving notes on the left to convert shorthand observations into a clear, encouraging recap with three practical takeaways for your next drive.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {staffUnlocked && activeTab === 'marketing' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form onSubmit={runMarketing} className="lg:col-span-5 space-y-4">
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">04. AI Marketing Engine</h3>
                  <p className="text-base text-slate-600 mt-1 leading-[1.5]">
                    Generates student promotion copy and Open Graph metadata tailored to your active code{' '}
                    <span className="font-mono font-medium text-slate-900">{settings.promoCode}</span>.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Target audience</label>
                  <input
                    type="text"
                    value={mktAudience}
                    onChange={(e) => setMktAudience(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Region / test area</label>
                  <input
                    type="text"
                    value={mktCity}
                    onChange={(e) => setMktCity(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Brand tone</label>
                  <select
                    value={mktTone}
                    onChange={(e) => setMktTone(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-base"
                  >
                    <option>Confident &amp; reassuring</option>
                    <option>Direct &amp; value-focused</option>
                    <option>Friendly for nervous beginners</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={mktLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {mktLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {mktLoading ? 'Building campaign…' : 'Generate Promo Campaign'}
                </button>
                {mktError && <p className="text-base text-red-700">{mktError}</p>}
              </form>

              <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8">
                {mktResult ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                      <h4 className="text-lg font-semibold text-slate-900">{mktResult.campaignTitle}</h4>
                      {staffUnlocked && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyOgFromAi(mktResult.ogTitle, mktResult.ogDescription);
                            setAppliedOg(true);
                          }}
                          className="min-h-[44px] px-3.5 py-2 text-base font-medium text-[#1B43B8] border border-[#1B43B8]/30 rounded-md hover:bg-[#EEF2FC] transition-colors whitespace-nowrap"
                        >
                          {appliedOg ? 'Applied to Live Open Graph' : 'Push to Live Open Graph'}
                        </button>
                      )}
                    </div>
                    <div className="space-y-3 text-base">
                      <div>
                        <p className="text-[13px] font-medium text-slate-600">Open Graph title &amp; description</p>
                        <p className="font-semibold text-slate-900 mt-0.5">{mktResult.ogTitle}</p>
                        <p className="text-slate-600">{mktResult.ogDescription}</p>
                      </div>
                      <div className="pt-3 border-t border-slate-200">
                        <p className="text-[13px] font-medium text-slate-600">Social post</p>
                        <p className="text-slate-700 mt-0.5 leading-[1.5]">{mktResult.socialPost}</p>
                      </div>
                      <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <p className="text-[13px] font-medium text-slate-600">Email subject</p>
                          <p className="text-slate-800 font-medium mt-0.5">{mktResult.emailSubject}</p>
                        </div>
                        <div>
                          <p className="text-[13px] font-medium text-slate-600">SMS message</p>
                          <p className="text-slate-700 mt-0.5">{mktResult.smsCopy}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-base text-slate-600 space-y-2 leading-[1.5]">
                    <p className="font-medium text-slate-900">Ready-to-publish promo &amp; social metadata</p>
                    <p>
                      Create coordinated social, email, SMS, and Open Graph tag copy in one click for local Coventry, Warwick, and Nuneaton promotions.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
