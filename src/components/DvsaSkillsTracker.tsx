import { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
  Sparkles,
} from 'lucide-react';
import type { DvsaSkillLevel, Instructor, SiteSettings, Student } from '../types';
import {
  calculateDvsaProgress,
  DVSA_27_SKILLS,
  DVSA_SKILL_CATEGORIES,
  DVSA_SKILL_LEVELS,
} from '../data/dvsaSkillsData';
import { getApiUrl } from '../lib/portalConfig';
import { safeReadJsonResponse } from '../lib/safeJson';
import {
  buildProgressShareUrl,
  buildPupilDebriefWhatsAppMessage,
  buildWhatsAppDirectUrl,
  formatUkWhatsAppNumber,
} from '../lib/whatsappDebrief';

interface AiSkillsFeedback {
  readinessVerdict: string;
  estimatedReadyLabel: string;
  strengths: string[];
  priorityTopics: Array<{ topic: string; tip: string; localPractice: string }>;
  nextLessonPlan: string;
  learnerMessage: string;
  whatWentWell: string;
  focusNextLesson: string;
  instructorPrepBriefing: string;
  source: 'ai' | 'local';
}

export interface ProgressProfileSavePayload {
  whatsappPhone?: string;
  progressPin?: string;
  clearPin?: boolean;
  rotateToken?: boolean;
  ensureToken?: boolean;
}

export interface DebriefSavePayload {
  whatWentWell: string;
  focusNextLesson: string;
  instructorPrepBriefing: string;
  learnerMessage: string;
  whatsappPhone: string;
  dvsaSkills: Record<string, DvsaSkillLevel>;
  testReadyScore: number;
}

interface DvsaSkillsTrackerProps {
  students: Student[];
  instructors: Instructor[];
  selectedStudentId: string;
  onSelectStudentId: (id: string) => void;
  onUpdateStudent: (id: string, patch: Partial<Student>) => void;
  onSendLearnerFeedback: (student: Student, message: string, masteryPct: number) => void;
  onSaveProgressProfile?: (studentId: string, payload: ProgressProfileSavePayload) => Promise<Student | null>;
  onSaveDebrief?: (studentId: string, payload: DebriefSavePayload) => Promise<Student | null>;
  settings: SiteSettings;
}

function buildFallbackFeedback(
  student: Student,
  instructorName: string,
  skillsMap: Record<string, DvsaSkillLevel>,
  phoneNumber: string
): AiSkillsFeedback {
  const stats = calculateDvsaProgress(skillsMap);
  const scored = DVSA_27_SKILLS.map((s) => ({ ...s, level: skillsMap[s.id] ?? 0 }));
  const strongest = [...scored].sort((a, b) => b.level - a.level).slice(0, 3);
  const weakest = [...scored].sort((a, b) => a.level - b.level).slice(0, 3);

  const localSpots = [
    'Longford Island & Gallagher Roundabout (Coventry)',
    'Bayton Road test-centre loop & Bedworth double mini-roundabout',
    'A444 dual-carriageway & Ricoh / Rowleys Green Roundabout',
  ];

  const estimatedReadyLabel =
    stats.percent >= 88
      ? 'Test ready — final mock polish'
      : stats.percent >= 70
        ? 'Approaching test standard'
        : stats.percent >= 40
          ? 'Mid-stage — building independence'
          : 'Foundation stage — steady progress';

  const topWeakNames = weakest.map((w) => w.title).join(', ');
  const whatWentWell = `${strongest[0].title} (${strongest[0].level}/5) and ${strongest[1].title} (${strongest[1].level}/5) were solid and calm today.`;
  const focusNextLesson = `Build independence on ${topWeakNames} using clear Mirror-Signal-Position-Speed-Look routines on Coventry roads.`;

  return {
    readinessVerdict: `${student.name} has reached ${stats.percent}% mastery across all 27 UK DVSA skills (${stats.independentCount}/27 independent) after ${student.hoursCompleted} of ${student.hoursBooked} hours.`,
    estimatedReadyLabel,
    strengths: strongest.map(
      (s) => `#${s.number} ${s.title} — ${DVSA_SKILL_LEVELS[s.level].label} (${s.level}/5)`
    ),
    priorityTopics: weakest.map((w, idx) => ({
      topic: `#${w.number} ${w.title} (${w.level}/5)`,
      tip: `Work up from "${DVSA_SKILL_LEVELS[w.level].label}" using clear Mirror-Signal-Position-Speed-Look checks until needing fewer prompts.`,
      localPractice: localSpots[idx % localSpots.length],
    })),
    nextLessonPlan: `Begin with a 15-minute warm-up reinforcing ${strongest[0].title}, spend 75 minutes targeting ${topWeakNames} on local test roads, and finish with a 15-minute independent drive and debrief.`,
    whatWentWell,
    focusNextLesson,
    instructorPrepBriefing: `PRIVATE: Watch dual-control readiness and early speed reduction around ${weakest[0].title}. Prompt less on ${strongest[0].title} so pupil self-evaluates before approaching ${localSpots[0]}.`,
    learnerMessage: buildPupilDebriefWhatsAppMessage({
      pupilName: student.name,
      instructorName,
      whatWentWell,
      focusNextLesson,
      testReadyScore: Math.round(stats.percent * 0.85 + student.attendanceRate * 0.15),
      academyPhone: phoneNumber,
    }),
    source: 'local',
  };
}

export function DvsaSkillsTracker({
  students,
  instructors,
  selectedStudentId,
  onSelectStudentId,
  onUpdateStudent,
  onSendLearnerFeedback,
  onSaveProgressProfile,
  onSaveDebrief,
  settings,
}: DvsaSkillsTrackerProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sessionNotes, setSessionNotes] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [feedbackByStudent, setFeedbackByStudent] = useState<Record<string, AiSkillsFeedback>>({});

  // Editable pupil-friendly debrief fields & strictly private instructor prep briefing
  const [whatWentWell, setWhatWentWell] = useState('');
  const [focusNextLesson, setFocusNextLesson] = useState('');
  const [instructorPrepBriefing, setInstructorPrepBriefing] = useState('');

  // Pupil WhatsApp number + My Progress share link/PIN controls
  const [whatsappInput, setWhatsappInput] = useState('');
  const [pinDraft, setPinDraft] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const [debriefBusy, setDebriefBusy] = useState(false);
  const [debriefNotice, setDebriefNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  const [copiedWa, setCopiedWa] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);

  const student = students.find((s) => s.id === selectedStudentId) ?? students[0];

  useEffect(() => {
    if (!student) return;
    setWhatsappInput(student.whatsappPhone ?? student.phone ?? '');
    setInstructorPrepBriefing(student.lastInstructorPrepBriefing ?? '');
    const latest = student.lessonDebriefs?.[0];
    setWhatWentWell(latest?.whatWentWell ?? '');
    setFocusNextLesson(latest?.focusNextLesson ?? '');
    setPinDraft('');
    setProfileNotice(null);
    setDebriefNotice(null);
    setSentNotice(false);
  }, [student?.id]);

  if (!student) {
    return (
      <div className="bg-white border border-sky-200 rounded-xl p-10 text-center text-sm text-slate-600">
        Register a learner in the Students tab to track their 27 DVSA skills and generate AI lesson debriefs.
      </div>
    );
  }

  const instructor = instructors.find((i) => i.id === student.instructorId);
  const instructorName = instructor?.name || settings.leadInstructorName;
  const skillsMap: Record<string, DvsaSkillLevel> = student.dvsaSkills ?? {};
  const stats = calculateDvsaProgress(skillsMap);
  const testReadyScore = Math.round(stats.percent * 0.85 + (student.attendanceRate || 95) * 0.15);
  const feedback = feedbackByStudent[student.id] ?? null;

  const progressShareUrl = student.progressShareToken
    ? buildProgressShareUrl(student.progressShareToken)
    : '';

  const visibleSkills =
    categoryFilter === 'ALL'
      ? DVSA_27_SKILLS
      : DVSA_27_SKILLS.filter((s) => s.category === categoryFilter);

  // Strictly pupil-friendly WhatsApp message (NEVER includes instructorPrepBriefing!)
  const waMessage = buildPupilDebriefWhatsAppMessage({
    pupilName: student.name,
    instructorName,
    whatWentWell: whatWentWell || feedback?.whatWentWell || 'Steady progress and calm vehicle control today.',
    focusNextLesson:
      focusNextLesson ||
      feedback?.focusNextLesson ||
      'Continue practising independent routines across Coventry routes.',
    testReadyScore,
    progressLink: progressShareUrl || undefined,
    academyPhone: settings.phoneNumber,
  });

  const savedOrTypedPhone = whatsappInput.trim();
  const formattedWaDigits = formatUkWhatsAppNumber(savedOrTypedPhone);
  const waHref = buildWhatsAppDirectUrl(savedOrTypedPhone, waMessage);

  function setSkillLevel(skillId: string, level: DvsaSkillLevel) {
    const nextSkills: Record<string, DvsaSkillLevel> = {
      ...skillsMap,
      [skillId]: level,
    };
    const nextStats = calculateDvsaProgress(nextSkills);
    onUpdateStudent(student.id, {
      dvsaSkills: nextSkills,
      syllabusProgress: nextStats.percent,
      readinessScore: Math.round(nextStats.percent * 0.85 + (student.attendanceRate || 95) * 0.15),
      status: nextStats.percent >= 85 ? 'Test Ready' : student.status === 'Paused' ? 'Paused' : 'Active',
    });
  }

  function markVisibleLevel(level: DvsaSkillLevel) {
    const nextSkills: Record<string, DvsaSkillLevel> = { ...skillsMap };
    for (const s of visibleSkills) {
      nextSkills[s.id] = level;
    }
    const nextStats = calculateDvsaProgress(nextSkills);
    onUpdateStudent(student.id, {
      dvsaSkills: nextSkills,
      syllabusProgress: nextStats.percent,
      readinessScore: Math.round(nextStats.percent * 0.85 + (student.attendanceRate || 95) * 0.15),
      status: nextStats.percent >= 85 ? 'Test Ready' : student.status === 'Paused' ? 'Paused' : 'Active',
    });
  }

  async function handleGenerateFeedback() {
    setLoadingAi(true);
    setSentNotice(false);
    try {
      const res = await fetch(getApiUrl('/api/ai/dvsa-skills-feedback'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: student.name,
          instructorName,
          transmission: student.transmission,
          hoursCompleted: student.hoursCompleted,
          hoursBooked: student.hoursBooked,
          sessionNotes,
          skills: DVSA_27_SKILLS.map((s) => ({
            number: s.number,
            title: s.title,
            category: s.category,
            level: skillsMap[s.id] ?? 0,
          })),
        }),
      });
      const { data, parseError } = await safeReadJsonResponse<Record<string, unknown>>(res);
      if (!res.ok || parseError || !data) throw new Error('AI unavailable');

      const fallback = buildFallbackFeedback(student, instructorName, skillsMap, settings.phoneNumber);
      const nextWell = String(data.whatWentWell || '').trim() || fallback.whatWentWell;
      const nextFocus = String(data.focusNextLesson || '').trim() || fallback.focusNextLesson;
      const nextBriefing =
        String(data.instructorPrepBriefing || '').trim() || fallback.instructorPrepBriefing;

      const result: AiSkillsFeedback = {
        readinessVerdict: String(data.readinessVerdict || fallback.readinessVerdict),
        estimatedReadyLabel: String(data.estimatedReadyLabel || fallback.estimatedReadyLabel),
        strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : fallback.strengths,
        priorityTopics: Array.isArray(data.priorityTopics)
          ? (data.priorityTopics as AiSkillsFeedback['priorityTopics'])
          : fallback.priorityTopics,
        nextLessonPlan: String(data.nextLessonPlan || fallback.nextLessonPlan),
        learnerMessage: String(data.learnerMessage || fallback.learnerMessage),
        whatWentWell: nextWell,
        focusNextLesson: nextFocus,
        instructorPrepBriefing: nextBriefing,
        source: 'ai',
      };
      setFeedbackByStudent((prev) => ({ ...prev, [student.id]: result }));
      setWhatWentWell(nextWell);
      setFocusNextLesson(nextFocus);
      setInstructorPrepBriefing(nextBriefing);
      onUpdateStudent(student.id, {
        lastAiSkillsSummary: result.learnerMessage,
        lastInstructorPrepBriefing: nextBriefing,
      });
    } catch {
      const fallback = buildFallbackFeedback(student, instructorName, skillsMap, settings.phoneNumber);
      setFeedbackByStudent((prev) => ({ ...prev, [student.id]: fallback }));
      setWhatWentWell(fallback.whatWentWell);
      setFocusNextLesson(fallback.focusNextLesson);
      setInstructorPrepBriefing(fallback.instructorPrepBriefing);
      onUpdateStudent(student.id, {
        lastAiSkillsSummary: fallback.learnerMessage,
        lastInstructorPrepBriefing: fallback.instructorPrepBriefing,
      });
    } finally {
      setLoadingAi(false);
    }
  }

  async function handleSaveProfile(opts: ProgressProfileSavePayload = {}) {
    setProfileBusy(true);
    setProfileNotice(null);
    const payload: ProgressProfileSavePayload = {
      whatsappPhone: whatsappInput.trim(),
      ensureToken: true,
      ...opts,
    };
    try {
      if (onSaveProgressProfile) {
        const updated = await onSaveProgressProfile(student.id, payload);
        if (updated) {
          onUpdateStudent(student.id, updated);
          setProfileNotice({
            ok: true,
            msg: opts.rotateToken
              ? 'New read-only progress link generated.'
              : opts.clearPin
                ? 'Progress PIN removed.'
                : opts.progressPin
                  ? 'Progress PIN & WhatsApp details saved.'
                  : 'Pupil WhatsApp number & progress link saved.',
          });
          if (opts.progressPin) setPinDraft('');
          return;
        }
      }
      // Local fallback when editing outside authenticated backend session
      onUpdateStudent(student.id, {
        whatsappPhone: whatsappInput.trim(),
        progressShareToken:
          opts.rotateToken || !student.progressShareToken
            ? `local-${Date.now().toString(36)}`
            : student.progressShareToken,
        progressPinEnabled: opts.clearPin ? false : opts.progressPin ? true : student.progressPinEnabled,
      });
      setProfileNotice({ ok: true, msg: 'Saved to current workspace view.' });
    } catch (err) {
      setProfileNotice({
        ok: false,
        msg: err instanceof Error ? err.message : 'Could not save pupil profile.',
      });
    } finally {
      setProfileBusy(false);
    }
  }

  async function handleSaveDebriefRecord() {
    setDebriefBusy(true);
    setDebriefNotice(null);
    const payload: DebriefSavePayload = {
      whatWentWell: whatWentWell.trim(),
      focusNextLesson: focusNextLesson.trim(),
      instructorPrepBriefing: instructorPrepBriefing.trim(),
      learnerMessage: waMessage,
      whatsappPhone: whatsappInput.trim(),
      dvsaSkills: skillsMap,
      testReadyScore,
    };
    try {
      if (onSaveDebrief) {
        const updated = await onSaveDebrief(student.id, payload);
        if (updated) {
          onUpdateStudent(student.id, updated);
          setDebriefNotice({
            ok: true,
            msg: 'Debrief & DVSA scores saved. Private prep briefing stays hidden from pupil.',
          });
          return;
        }
      }
      const nextDebrief = {
        id: `deb-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        whatWentWell: payload.whatWentWell || 'Steady progress and calm vehicle control today.',
        focusNextLesson: payload.focusNextLesson || 'Continue practising independent Coventry driving.',
        testReadyScore,
        instructorPrepBriefing: payload.instructorPrepBriefing || undefined,
        createdBy: instructorName,
        createdAt: new Date().toISOString(),
      };
      onUpdateStudent(student.id, {
        whatsappPhone: payload.whatsappPhone,
        lastAiSkillsSummary: waMessage,
        lastInstructorPrepBriefing: payload.instructorPrepBriefing,
        lessonDebriefs: [nextDebrief, ...(student.lessonDebriefs || [])].slice(0, 30),
      });
      setDebriefNotice({ ok: true, msg: 'Debrief saved locally (sign in to sync to server).' });
    } catch (err) {
      setDebriefNotice({
        ok: false,
        msg: err instanceof Error ? err.message : 'Could not save debrief.',
      });
    } finally {
      setDebriefBusy(false);
    }
  }

  async function handleCopyText(text: string, type: 'wa' | 'link') {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'wa') {
        setCopiedWa(true);
        window.setTimeout(() => setCopiedWa(false), 2000);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#061133]">
            AI Lesson Debrief &amp; DVSA Progress Tracker
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track 27 UK DVSA skills, send pupil-friendly WhatsApp summaries directly, and share a read-only My Progress link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto w-full sm:w-auto">
          <label htmlFor="dvsa-learner-select" className="text-xs font-semibold text-slate-700">
            Pupil:
          </label>
          <select
            id="dvsa-learner-select"
            value={student.id}
            onChange={(e) => onSelectStudentId(e.target.value)}
            className="flex-1 sm:flex-none px-3.5 py-2 text-sm font-medium bg-white border border-sky-200 rounded-lg text-[#061133]"
          >
            {students.map((s) => {
              const p = calculateDvsaProgress(s.dvsaSkills);
              return (
                <option key={s.id} value={s.id}>
                  {s.name} · {p.percent}% ({p.independentCount}/27)
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Mastery KPI Strip */}
      <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-base font-bold text-[#061133]">
              {student.name}{' '}
              <span className="text-xs font-medium text-slate-600">
                · {student.transmission} · {instructorName} · {student.hoursCompleted}/{student.hoursBooked}h
              </span>
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-white border border-sky-200 text-[#0F276F] font-mono tabular-nums">
            <Award className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
            Test Ready: {testReadyScore}% · DVSA {stats.percent}%
          </span>
        </div>

        <progress
          value={testReadyScore}
          max={100}
          aria-label={`Overall Test Ready Score ${testReadyScore}%`}
          className="w-full h-3 rounded-full overflow-hidden accent-[#1B43B8]"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
            <p className="text-emerald-800 font-medium">Independent (5/5)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
              {stats.independentCount}/27
            </p>
          </div>
          <div className="p-3 rounded-lg bg-white border border-sky-200">
            <p className="text-[#0F276F] font-medium">Prompted (3–4)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#0F276F] mt-0.5">
              {stats.practisingCount}/27
            </p>
          </div>
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
            <p className="text-amber-900 font-medium">Helped (1–2)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-950 mt-0.5">
              {stats.introducedCount}/27
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-100 border border-slate-200">
            <p className="text-slate-600 font-medium">Not Started (0)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {stats.notStartedCount}/27
            </p>
          </div>
        </div>
      </div>

      {/* Main Split (single column on mobile): 27 Skills Checklist + Debrief / WhatsApp / Share Link */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* AI Lesson Debrief, WhatsApp Direct Send & Read-Only Progress Link (Top on mobile) */}
        <div className="xl:col-span-5 xl:order-2 space-y-4">
          {/* Pupil WhatsApp Number & Read-Only "My Progress" Share Card */}
          <div className="bg-white border border-sky-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="border-b border-sky-100 pb-2.5">
              <h2 className="text-sm font-bold text-[#061133] inline-flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                Pupil WhatsApp &amp; Read-Only &ldquo;My Progress&rdquo; Link
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Save {student.name}&apos;s UK WhatsApp number and share a private, read-only link. Private instructor notes are always hidden.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="pupil-whatsapp-number" className="block text-xs font-semibold text-slate-700">
                Pupil WhatsApp Number (optional, UK format)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="pupil-whatsapp-number"
                  type="tel"
                  value={whatsappInput}
                  onChange={(e) => setWhatsappInput(e.target.value)}
                  placeholder="e.g. 07700 900123 or 447700900123"
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-sky-50/40 border border-sky-200 rounded-lg font-mono"
                />
                <button
                  type="button"
                  disabled={profileBusy}
                  onClick={() => void handleSaveProfile()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  Save Number
                </button>
              </div>
              {formattedWaDigits && (
                <p className="text-[11px] text-slate-500 font-mono">
                  WhatsApp link format: wa.me/{formattedWaDigits}
                </p>
              )}
            </div>

            {/* Read-Only Share Link Controls */}
            <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#061133]">
                  My Progress Share Link
                </p>
                {student.progressPinEnabled && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-sky-200 text-[11px] font-semibold text-[#1B43B8]">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    PIN Protected
                  </span>
                )}
              </div>

              {progressShareUrl ? (
                <>
                  <p className="text-[11px] font-mono text-slate-700 bg-white border border-sky-200 rounded px-2.5 py-1.5 break-all">
                    {progressShareUrl}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(progressShareUrl, 'link')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedLink ? 'Link Copied!' : 'Copy Progress Link'}
                    </button>
                    <a
                      href={progressShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#061133] bg-white border border-sky-200 hover:bg-sky-100 rounded-lg"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
                      Preview
                    </a>
                    <button
                      type="button"
                      disabled={profileBusy}
                      onClick={() => void handleSaveProfile({ rotateToken: true })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Refresh Link
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  disabled={profileBusy}
                  onClick={() => void handleSaveProfile({ ensureToken: true })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Generate Progress Link
                </button>
              )}

              {/* Optional Per-Pupil PIN */}
              <div className="pt-2 border-t border-sky-200/80 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={student.progressPinEnabled ? 'New 4–6 digit PIN' : 'Optional 4–6 digit PIN'}
                  aria-label="Optional pupil progress PIN"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-sky-200 rounded-lg"
                />
                <button
                  type="button"
                  disabled={profileBusy || !/^\d{4,6}$/.test(pinDraft)}
                  onClick={() => void handleSaveProfile({ progressPin: pinDraft })}
                  className="px-3 py-1.5 text-xs font-semibold text-[#061133] bg-white border border-sky-300 hover:bg-sky-100 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  Set PIN
                </button>
                {student.progressPinEnabled && (
                  <button
                    type="button"
                    disabled={profileBusy}
                    onClick={() => void handleSaveProfile({ clearPin: true })}
                    className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg whitespace-nowrap"
                  >
                    Remove PIN
                  </button>
                )}
              </div>
            </div>

            {profileNotice && (
              <p
                className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                  profileNotice.ok
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {profileNotice.msg}
              </p>
            )}
          </div>

          {/* AI Lesson Debrief Composer */}
          <div className="bg-white border border-sky-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="pb-3 border-b border-sky-100">
              <h2 className="text-base font-bold text-[#061133] inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                Lesson Debrief &amp; WhatsApp Summary
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Draft manually or generate with AI. Only the pupil-friendly summary is included in WhatsApp &amp; My Progress.
              </p>
            </div>

            <div>
              <label htmlFor="dvsa-session-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Optional quick notes from today&apos;s lesson
              </label>
              <textarea
                id="dvsa-session-notes"
                rows={2}
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="e.g. Great mirror checks on Walsgrave Road; hesitated slightly entering Longford Island..."
                className="w-full px-3 py-2 text-sm border border-sky-200 rounded-lg"
              />
            </div>

            <button
              type="button"
              disabled={loadingAi}
              onClick={() => void handleGenerateFeedback()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
            >
              {loadingAi ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              )}
              {loadingAi ? 'Generating Lesson Debrief...' : 'Generate AI Lesson Debrief'}
            </button>

            <div className="space-y-3 pt-2 border-t border-sky-100">
              <div>
                <label htmlFor="debrief-well" className="block text-xs font-bold text-emerald-800 mb-1">
                  What Went Well (Shared with Pupil)
                </label>
                <textarea
                  id="debrief-well"
                  rows={2}
                  value={whatWentWell}
                  onChange={(e) => setWhatWentWell(e.target.value)}
                  placeholder="Highlights from today's lesson..."
                  className="w-full px-3 py-2 text-sm bg-emerald-50/40 border border-emerald-200 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="debrief-focus" className="block text-xs font-bold text-[#1B43B8] mb-1">
                  Focus for Next Lesson (Shared with Pupil)
                </label>
                <textarea
                  id="debrief-focus"
                  rows={2}
                  value={focusNextLesson}
                  onChange={(e) => setFocusNextLesson(e.target.value)}
                  placeholder="Key goal for next lesson..."
                  className="w-full px-3 py-2 text-sm bg-sky-50/50 border border-sky-200 rounded-lg"
                />
              </div>

              <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1.5">
                <label
                  htmlFor="debrief-private"
                  className="text-xs font-bold text-amber-950 inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                  Instructor Prep Briefing (Private — Never sent to WhatsApp or pupil)
                </label>
                <textarea
                  id="debrief-private"
                  rows={2}
                  value={instructorPrepBriefing}
                  onChange={(e) => setInstructorPrepBriefing(e.target.value)}
                  placeholder="Private coaching notes, watchpoints, routes to avoid/target..."
                  className="w-full px-3 py-2 text-sm bg-white border border-amber-200 rounded-lg"
                />
              </div>

              <button
                type="button"
                disabled={debriefBusy}
                onClick={() => void handleSaveDebriefRecord()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#061133] bg-sky-100 hover:bg-sky-200 border border-sky-300 rounded-lg transition-colors"
              >
                <Save className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
                {debriefBusy ? 'Saving Debrief…' : 'Save Debrief & DVSA Progress'}
              </button>

              {debriefNotice && (
                <p
                  className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                    debriefNotice.ok
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {debriefNotice.msg}
                </p>
              )}
            </div>

            {/* Pupil-Friendly WhatsApp Preview + Copy + Direct Green Send via WhatsApp */}
            <div className="space-y-2.5 pt-3 border-t border-sky-100">
              <p className="text-xs font-bold text-[#061133]">
                WhatsApp Message Preview (Pupil-Friendly Only)
              </p>
              <pre className="text-xs font-sans text-slate-800 leading-relaxed whitespace-pre-wrap bg-emerald-50/70 p-3 rounded-lg border border-emerald-200">
                {waMessage}
              </pre>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyText(waMessage, 'wa')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  {copiedWa ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedWa ? 'Copied!' : 'Copy for WhatsApp'}
                </button>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Send via WhatsApp
                </a>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSendLearnerFeedback(student, waMessage, testReadyScore);
                  setSentNotice(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-lg"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                {sentNotice ? 'Push Notification Logged' : 'Log Push Alert to Learner'}
              </button>
            </div>

            {feedback && (
              <div className="space-y-3 pt-3 border-t border-sky-100 text-xs">
                <div className="p-3 rounded-lg bg-[#0F276F] text-white space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                      {feedback.estimatedReadyLabel}
                    </span>
                    <span className="text-[10px] font-mono text-sky-200">
                      {feedback.source === 'ai' ? 'AI Assessment' : 'DVSA Score Summary'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-100 leading-relaxed">
                    {feedback.readinessVerdict}
                  </p>
                </div>

                {feedback.priorityTopics.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-bold text-[#061133]">Top 3 Topics to Focus On Next</p>
                    {feedback.priorityTopics.map((pt, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-sky-50/70 border border-sky-200 space-y-0.5"
                      >
                        <p className="font-semibold text-[#061133]">{pt.topic}</p>
                        <p className="text-slate-600">{pt.tip}</p>
                        <p className="text-[#1B43B8] font-medium">Practice: {pt.localPractice}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 27 DVSA Skills Checklist */}
        <div className="xl:col-span-7 xl:order-1 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                categoryFilter === 'ALL'
                  ? 'bg-[#0F276F] text-white border-[#0F276F]'
                  : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-50'
              }`}
            >
              All 27 Skills
            </button>
            {DVSA_SKILL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                    : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="bg-white border border-sky-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-sky-50 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {DVSA_SKILL_LEVELS.map((l) => (
                  <span key={l.level}>
                    <strong className="font-mono text-[#061133]">{l.level}</strong>={l.label}
                  </span>
                ))}
              </div>
              {categoryFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => markVisibleLevel(5)}
                  className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                >
                  Mark group Independent (5)
                </button>
              )}
            </div>

            <div className="divide-y divide-sky-100">
              {visibleSkills.map((skill) => {
                const currentLevel = (skillsMap[skill.id] ?? 0) as DvsaSkillLevel;
                const meta = DVSA_SKILL_LEVELS[currentLevel];
                return (
                  <div
                    key={skill.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-sky-50/40"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono font-bold text-[#1B43B8]">
                          #{String(skill.number).padStart(2, '0')}
                        </span>
                        <h3 className="text-sm font-semibold text-[#061133]">{skill.title}</h3>
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{skill.summary}</p>
                    </div>
                    <div
                      className="inline-flex items-center gap-1 shrink-0"
                      role="group"
                      aria-label={`Skill level for ${skill.title}`}
                    >
                      {DVSA_SKILL_LEVELS.map((lvl) => {
                        const active = currentLevel === lvl.level;
                        return (
                          <button
                            key={lvl.level}
                            type="button"
                            title={`${lvl.level} — ${lvl.label}: ${lvl.description}`}
                            onClick={() => setSkillLevel(skill.id, lvl.level)}
                            className={`w-8 h-8 rounded-md text-xs font-mono font-bold border transition-colors ${
                              active
                                ? lvl.activeBtnClass
                                : 'bg-white text-slate-600 border-sky-200 hover:border-[#1B43B8] hover:text-[#061133]'
                            }`}
                          >
                            {lvl.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
