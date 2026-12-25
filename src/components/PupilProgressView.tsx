import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  ShieldCheck,
  Target,
} from 'lucide-react';
import type { SiteSettings } from '../types';
import { getApiUrl } from '../lib/portalConfig';
import { safeReadJsonResponse } from '../lib/safeJson';
import { getCompetencyLevelLabel, type PupilCompetencyGroup } from '../lib/whatsappDebrief';

interface PublicDebriefEntry {
  id: string;
  date: string;
  whatWentWell: string;
  focusNextLesson: string;
  testReadyScore: number;
}

interface PublicProgressResponse {
  requiresPin: boolean;
  firstName?: string;
  displayName?: string;
  transmission?: string;
  hoursCompleted?: number;
  hoursBooked?: number;
  testReadyScore?: number;
  syllabusProgress?: number;
  independentCount?: number;
  totalSkills?: number;
  competencies?: PupilCompetencyGroup[];
  recentDebriefs?: PublicDebriefEntry[];
  error?: string;
}

interface PupilProgressViewProps {
  token: string;
  settings: SiteSettings;
  onNavigatePublic: () => void;
}

export function PupilProgressView({
  token,
  settings,
  onNavigatePublic,
}: PupilProgressViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requiresPin, setRequiresPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [progress, setProgress] = useState<PublicProgressResponse | null>(null);

  const loadProgress = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(getApiUrl(`/api/progress/${encodeURIComponent(token)}`));
      const { data } = await safeReadJsonResponse<PublicProgressResponse>(res);
      if (!res.ok || !data) {
        setError(data?.error || 'This progress link is invalid or has been refreshed by your instructor.');
        setProgress(null);
        setRequiresPin(false);
        return;
      }
      if (data.requiresPin) {
        setRequiresPin(true);
        setProgress({ requiresPin: true, firstName: data.firstName || 'Learner' });
        return;
      }
      setRequiresPin(false);
      setProgress(data);
    } catch {
      setError('Unable to load your progress right now. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  async function handleUnlockPin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4,6}$/.test(cleaned)) {
      setError('Please enter your 4 to 6 digit progress PIN.');
      return;
    }
    setPinBusy(true);
    setError(null);
    try {
      const res = await fetch(getApiUrl(`/api/progress/${encodeURIComponent(token)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleaned }),
      });
      const { data } = await safeReadJsonResponse<PublicProgressResponse>(res);
      if (!res.ok || !data) {
        setError(data?.error || 'Incorrect PIN. Please check with your instructor and try again.');
        return;
      }
      setRequiresPin(false);
      setProgress(data);
      setPinInput('');
    } catch {
      setError('Unable to verify PIN right now. Please try again.');
    } finally {
      setPinBusy(false);
    }
  }

  const score = Math.max(0, Math.min(100, Math.round(progress?.testReadyScore ?? 0)));
  const phoneDigits = (settings.phoneNumber || '0786 66 77 66 7').replace(/\s+/g, '');
  const whatsappUrl = settings.socialLinks?.whatsapp || 'https://wa.me/447866677667';

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-sky-50/60 text-[#061133]">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-sky-200 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onNavigatePublic}
            className="text-left min-w-0"
          >
            <p className="font-display text-sm sm:text-base font-bold text-[#061133] leading-tight truncate">
              Ignite Driving Academy
            </p>
            <p className="text-[11px] font-medium text-[#1B43B8]">
              My Progress · Read-Only View
            </p>
          </button>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-100 border border-sky-200 text-[11px] font-semibold text-[#0A1B4D] shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
            Private Link
          </span>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-6 space-y-5">
        {loading && (
          <div className="bg-white border border-sky-200 rounded-2xl p-8 text-center space-y-2 shadow-xs">
            <Loader2 className="w-6 h-6 animate-spin text-[#1B43B8] mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">Loading your progress…</p>
          </div>
        )}

        {!loading && error && !requiresPin && (
          <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-4 text-center shadow-xs">
            <p className="text-sm font-semibold text-rose-800">{error}</p>
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <a
                href={`tel:${phoneDigits}`}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#061133] bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100"
              >
                <Phone className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                Call {settings.phoneNumber}
              </a>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                WhatsApp Us
              </a>
            </div>
          </div>
        )}

        {!loading && requiresPin && (
          <section className="bg-white border border-sky-200 rounded-2xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-sky-100 border border-sky-200 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-[#061133]">
                  Welcome back, {progress?.firstName || 'Learner'}
                </h1>
                <p className="text-xs text-slate-600">
                  Enter your personal progress PIN to view your read-only DVSA report.
                </p>
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <form onSubmit={handleUnlockPin} className="space-y-3">
              <div>
                <label htmlFor="progress-pin-input" className="block text-xs font-semibold text-slate-700 mb-1">
                  Progress PIN (4–6 digits)
                </label>
                <input
                  id="progress-pin-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter PIN"
                  className="w-full px-3.5 py-2.5 text-base font-mono tracking-widest bg-sky-50/50 border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                />
              </div>
              <button
                type="submit"
                disabled={pinBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-xl transition-colors"
              >
                {pinBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4" aria-hidden="true" />
                )}
                {pinBusy ? 'Checking PIN…' : 'View My Progress'}
              </button>
            </form>
          </section>
        )}

        {!loading && !requiresPin && progress && (
          <>
            {/* Overall Test Ready Score */}
            <section className="bg-white border border-sky-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#1B43B8]">
                    {progress.firstName}&apos;s Driving Progress
                  </p>
                  <h1 className="text-xl font-bold text-[#061133] mt-0.5">
                    My Progress &amp; Test Readiness
                  </h1>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-100 border border-sky-200 text-xs font-bold text-[#061133] w-fit font-mono tabular-nums">
                  <Award className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                  {score}% Test Ready
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Overall Test Ready Score</span>
                  <span className="font-mono text-[#1B43B8] tabular-nums">{score}%</span>
                </div>
                <progress
                  value={score}
                  max={100}
                  aria-label={`Overall Test Ready Score ${score}%`}
                  className="w-full h-3 rounded-full overflow-hidden accent-[#1B43B8]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/80">
                  <p className="text-slate-600 font-medium">Transmission</p>
                  <p className="text-sm font-bold text-[#061133] mt-0.5">
                    {progress.transmission || 'Manual'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/80">
                  <p className="text-slate-600 font-medium">Hours Completed</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#061133] mt-0.5">
                    {progress.hoursCompleted ?? 0} / {progress.hoursBooked ?? 0} hrs
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/80">
                  <p className="text-slate-600 font-medium">Independent Skills</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#061133] mt-0.5">
                    {progress.independentCount ?? 0} / {progress.totalSkills ?? 27}
                  </p>
                </div>
              </div>
            </section>

            {/* 6-Category DVSA Competency Checklist (1–5 Independence Levels) */}
            <section className="bg-white border border-sky-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-sky-100 pb-3">
                <h2 className="text-base font-bold text-[#061133] inline-flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                  DVSA Competency Checklist (1–5)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  1 = Introduced · 2 = Helped · 3 = Prompted · 4 = Seldom prompted · 5 = Independent
                </p>
              </div>

              <div className="space-y-3">
                {(progress.competencies || []).map((comp) => {
                  const pct = Math.round((comp.level / 5) * 100);
                  return (
                    <div
                      key={comp.id}
                      className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#061133]">{comp.label}</p>
                        <span className="px-2 py-0.5 rounded-md bg-white border border-sky-200 text-xs font-semibold text-[#1B43B8] font-mono tabular-nums">
                          {comp.level > 0 ? `${comp.level}/5 · ${getCompetencyLevelLabel(comp.level)}` : 'Not started'}
                        </span>
                      </div>
                      <progress
                        value={pct}
                        max={100}
                        aria-label={`${comp.label} level ${comp.level} out of 5`}
                        className="w-full h-2 rounded-full overflow-hidden accent-[#1B43B8]"
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Recent Pupil-Friendly Lesson Debriefs */}
            <section className="bg-white border border-sky-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-sky-100 pb-3">
                <h2 className="text-base font-bold text-[#061133]">
                  Recent Lesson Debriefs
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Your latest lesson highlights and next-lesson focus areas.
                </p>
              </div>

              {!progress.recentDebriefs || progress.recentDebriefs.length === 0 ? (
                <p className="text-xs text-slate-600 bg-sky-50/60 border border-sky-200/80 rounded-xl p-4">
                  Your instructor hasn&apos;t posted a lesson debrief here yet. Check back after your next driving lesson!
                </p>
              ) : (
                <div className="space-y-3">
                  {progress.recentDebriefs.map((debrief) => (
                    <article
                      key={debrief.id}
                      className="p-4 rounded-xl bg-sky-50/50 border border-sky-200 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-700">{debrief.date}</span>
                        <span className="px-2 py-0.5 rounded-md bg-white border border-sky-200 font-mono font-bold text-[#1B43B8]">
                          Test Ready: {debrief.testReadyScore}%
                        </span>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-emerald-800 inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                          What Went Well
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                          {debrief.whatWentWell}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-[#1B43B8] inline-flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-[#1B43B8] shrink-0" aria-hidden="true" />
                          Focus for Next Lesson
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                          {debrief.focusNextLesson}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Footer help card */}
            <section className="bg-white border border-sky-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <p className="text-xs text-slate-600">
                Questions about your progress or booking your next Coventry lesson?
              </p>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                WhatsApp Ignite
              </a>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
