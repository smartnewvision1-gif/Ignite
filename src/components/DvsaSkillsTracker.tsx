import { useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Loader2,
  MessageCircle,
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

interface AiSkillsFeedback {
  readinessVerdict: string;
  estimatedReadyLabel: string;
  strengths: string[];
  priorityTopics: Array<{ topic: string; tip: string; localPractice: string }>;
  nextLessonPlan: string;
  learnerMessage: string;
  source: 'ai' | 'local';
}

interface DvsaSkillsTrackerProps {
  students: Student[];
  instructors: Instructor[];
  selectedStudentId: string;
  onSelectStudentId: (id: string) => void;
  onUpdateStudent: (id: string, patch: Partial<Student>) => void;
  onSendLearnerFeedback: (student: Student, message: string, masteryPct: number) => void;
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
    learnerMessage: `Hi ${student.name}! Great work with ${instructorName} at IGNITE DRIVING ACADEMY. Your DVSA 27-skills progress is now ${stats.percent}% (${stats.independentCount}/27 skills independent). Next lesson we will focus on: ${topWeakNames}. Questions or booking next slot? Call/WhatsApp ${phoneNumber}.`,
    source: 'local',
  };
}

function formatUkWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('07') && digits.length === 11) {
    return `44${digits.slice(1)}`;
  }
  return digits;
}

export function DvsaSkillsTracker({
  students,
  instructors,
  selectedStudentId,
  onSelectStudentId,
  onUpdateStudent,
  onSendLearnerFeedback,
  settings,
}: DvsaSkillsTrackerProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sessionNotes, setSessionNotes] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [feedbackByStudent, setFeedbackByStudent] = useState<Record<string, AiSkillsFeedback>>({});
  const [copied, setCopied] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);

  const student = students.find((s) => s.id === selectedStudentId) ?? students[0];
  if (!student) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Register a learner in the Students tab to track their 27 DVSA skills and generate AI progress feedback.
      </div>
    );
  }

  const instructor = instructors.find((i) => i.id === student.instructorId);
  const instructorName = instructor?.name || settings.leadInstructorName;
  const skillsMap: Record<string, DvsaSkillLevel> = student.dvsaSkills ?? {};
  const stats = calculateDvsaProgress(skillsMap);
  const feedback = feedbackByStudent[student.id] ?? null;

  const visibleSkills =
    categoryFilter === 'ALL'
      ? DVSA_27_SKILLS
      : DVSA_27_SKILLS.filter((s) => s.category === categoryFilter);

  function setSkillLevel(skillId: string, level: DvsaSkillLevel) {
    const nextSkills: Record<string, DvsaSkillLevel> = {
      ...skillsMap,
      [skillId]: level,
    };
    const nextStats = calculateDvsaProgress(nextSkills);
    onUpdateStudent(student.id, {
      dvsaSkills: nextSkills,
      syllabusProgress: nextStats.percent,
      readinessScore: Math.round(nextStats.percent * 0.85 + student.attendanceRate * 0.15),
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
      readinessScore: Math.round(nextStats.percent * 0.85 + student.attendanceRate * 0.15),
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
      if (!res.ok) throw new Error('AI unavailable');
      const data = await res.json();
      const result: AiSkillsFeedback = {
        readinessVerdict: String(data.readinessVerdict || ''),
        estimatedReadyLabel: String(data.estimatedReadyLabel || 'Progress review'),
        strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
        priorityTopics: Array.isArray(data.priorityTopics) ? data.priorityTopics : [],
        nextLessonPlan: String(data.nextLessonPlan || ''),
        learnerMessage: String(data.learnerMessage || ''),
        source: 'ai',
      };
      setFeedbackByStudent((prev) => ({ ...prev, [student.id]: result }));
      onUpdateStudent(student.id, { lastAiSkillsSummary: result.learnerMessage });
    } catch {
      const fallback = buildFallbackFeedback(student, instructorName, skillsMap, settings.phoneNumber);
      setFeedbackByStudent((prev) => ({ ...prev, [student.id]: fallback }));
      onUpdateStudent(student.id, { lastAiSkillsSummary: fallback.learnerMessage });
    } finally {
      setLoadingAi(false);
    }
  }

  async function handleCopyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  const messageToShare = feedback?.learnerMessage || student.lastAiSkillsSummary || '';
  const waPhone = formatUkWhatsAppPhone(student.phone);
  const waHref = waPhone
    ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(messageToShare)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(messageToShare)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI DVSA 27 Skills &amp; Topics Tracker
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Score each learner across all 27 official UK DVSA practical driving skills (0–5 Ready to Pass scale) and generate instant AI progress feedback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <label htmlFor="dvsa-learner-select" className="text-xs font-medium text-slate-600">
            Learner:
          </label>
          <select
            id="dvsa-learner-select"
            value={student.id}
            onChange={(e) => {
              onSelectStudentId(e.target.value);
              setSentNotice(false);
            }}
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900"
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
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-base font-bold text-slate-900">
              {student.name}{' '}
              <span className="text-xs font-medium text-slate-500">
                · {student.transmission} · {instructorName} · {student.hoursCompleted}/{student.hoursBooked}h
              </span>
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#EEF2FC] text-[#0F276F] font-mono tabular-nums">
            <Award className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
            {stats.percent}% DVSA Mastery ({stats.totalPoints}/{stats.maxPoints})
          </span>
        </div>

        <progress
          value={stats.percent}
          max={100}
          aria-label={`Overall DVSA 27-skills mastery ${stats.percent}%`}
          className="w-full h-3 rounded-full overflow-hidden accent-[#1B43B8]"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200/70">
            <p className="text-emerald-800 font-medium">Independent (5/5)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
              {stats.independentCount}/27
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#EEF2FC] border border-[#1B43B8]/20">
            <p className="text-[#0F276F] font-medium">Prompted / Seldom (3–4)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#0F276F] mt-0.5">
              {stats.practisingCount}/27
            </p>
          </div>
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200/70">
            <p className="text-amber-900 font-medium">Introduced / Helped (1–2)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-amber-950 mt-0.5">
              {stats.introducedCount}/27
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-100 border border-slate-200">
            <p className="text-slate-600 font-medium">Not Started (0)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {stats.notStartedCount}/27
            </p>
          </div>
        </div>
      </div>

      {/* Main Split: 27 Skills Checklist + AI Feedback Composer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-4">
          {/* Category Filter + Legend */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                categoryFilter === 'ALL'
                  ? 'bg-[#0F276F] text-white border-[#0F276F]'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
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
                    : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#F7F8FB] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {DVSA_SKILL_LEVELS.map((l) => (
                  <span key={l.level}>
                    <strong className="font-mono text-slate-900">{l.level}</strong>={l.label}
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

            <div className="divide-y divide-slate-200">
              {visibleSkills.map((skill) => {
                const currentLevel = (skillsMap[skill.id] ?? 0) as DvsaSkillLevel;
                const meta = DVSA_SKILL_LEVELS[currentLevel];
                return (
                  <div
                    key={skill.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono font-bold text-[#1B43B8]">
                          #{String(skill.number).padStart(2, '0')}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900">{skill.title}</h3>
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">{skill.summary}</p>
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
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:text-slate-900'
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

        {/* AI Feedback Panel */}
        <div className="xl:col-span-5 space-y-4 xl:sticky lg:top-24">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D98A00]" aria-hidden="true" />
                AI Learner Progress Feedback
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Analyses {student.name}&apos;s 27 DVSA skill ratings and creates a local Coventry, Warwick &amp; Nuneaton next-lesson plan plus a ready-to-send learner message.
              </p>
            </div>

            <div>
              <label htmlFor="dvsa-session-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Optional notes from today&apos;s lesson
              </label>
              <textarea
                id="dvsa-session-notes"
                rows={3}
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="e.g. Great mirror checks on Walsgrave Road; hesitated slightly entering Longford Island..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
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
              {loadingAi ? 'Analysing 27 DVSA Skills...' : 'Generate AI Progress Feedback'}
            </button>

            {feedback && (
              <div className="space-y-4 pt-3 border-t border-slate-200 text-sm">
                <div className="p-3.5 rounded-lg bg-[#0F276F] text-white space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#F59E0B]">
                      {feedback.estimatedReadyLabel}
                    </span>
                    <span className="text-[10px] font-mono text-slate-300">
                      {feedback.source === 'ai' ? 'AI Assessment' : 'DVSA Score Summary'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {feedback.readinessVerdict}
                  </p>
                </div>

                {feedback.strengths.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                      Key Strengths
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700">
                      {feedback.strengths.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {feedback.priorityTopics.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#B47100]">
                      Top 3 Topics to Focus On Next
                    </p>
                    <div className="space-y-2">
                      {feedback.priorityTopics.map((pt, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg bg-[#F7F8FB] border border-slate-200 text-xs space-y-0.5"
                        >
                          <p className="font-semibold text-slate-900">{pt.topic}</p>
                          <p className="text-slate-600 leading-relaxed">{pt.tip}</p>
                          <p className="text-[#1B43B8] font-medium">Practice: {pt.localPractice}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Suggested Next Lesson Plan
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed bg-[#F7F8FB] p-3 rounded-lg border border-slate-200">
                    {feedback.nextLessonPlan}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Message Ready for {student.name}
                  </p>
                  <p className="text-xs text-slate-800 leading-relaxed bg-emerald-50/70 p-3 rounded-lg border border-emerald-200">
                    {feedback.learnerMessage}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSendLearnerFeedback(student, feedback.learnerMessage, stats.percent);
                        setSentNotice(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-lg"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      {sentNotice ? 'Feedback Sent' : 'Send Push to Learner'}
                    </button>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1FAF38] hover:bg-[#19912E] rounded-lg"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage(feedback.learnerMessage)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!feedback && student.lastAiSkillsSummary && (
              <div className="pt-3 border-t border-slate-200 space-y-1.5">
                <p className="text-xs font-semibold text-slate-600">Last saved learner feedback</p>
                <p className="text-xs text-slate-700 bg-[#F7F8FB] border border-slate-200 rounded-lg p-3 leading-relaxed">
                  {student.lastAiSkillsSummary}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
