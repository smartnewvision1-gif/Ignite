import { useCallback, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Lock,
  LogOut,
  Plus,
  PoundSterling,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AuthUser,
  FinancialEntry,
  Instructor,
  LessonSlot,
  SiteSettings,
  Student,
  TransmissionType,
} from '../types';
import { getApiUrl, PORTAL_DOMAINS } from '../lib/portalConfig';
import { sanitizeInput } from '../lib/sanitize';
import { safeReadJsonResponse } from '../lib/safeJson';
import {
  DvsaSkillsTracker,
  type DebriefSavePayload,
  type ProgressProfileSavePayload,
} from './DvsaSkillsTracker';

interface InstructorStaffPortalProps {
  settings: SiteSettings;
  onNavigatePublic: () => void;
}

interface ScopedStaffWorkspace {
  roleScope: string;
  instructors: Instructor[];
  students: Student[];
  lessons: LessonSlot[];
  finances: FinancialEntry[];
}

export function InstructorStaffPortal({
  settings,
  onNavigatePublic,
}: InstructorStaffPortalProps) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspace, setWorkspace] = useState<ScopedStaffWorkspace | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Scoped instructor diary slot creator
  const [slotDate, setSlotDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slotTime, setSlotTime] = useState('14:00');
  const [slotHours, setSlotHours] = useState(2);
  const [slotStudentId, setSlotStudentId] = useState('');
  const [slotAddress, setSlotAddress] = useState('');
  const [slotTopic, setSlotTopic] = useState('Structured Coventry roundabout & mirror drills');
  const [slotFeedback, setSlotFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [staffTab, setStaffTab] = useState<'overview' | 'debrief'>('overview');
  const [selectedDebriefStudentId, setSelectedDebriefStudentId] = useState<string>('');

  const loadWorkspace = useCallback(async (activeToken: string) => {
    const res = await fetch(getApiUrl('/api/staff/workspace'), {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      setToken(null);
      setUser(null);
      setWorkspace(null);
      setAuthError('Your session expired. Please sign in again.');
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!res.ok) {
      throw new Error(data.error || 'Staff permissions required.');
    }
    setWorkspace(data as ScopedStaffWorkspace);
    if (Array.isArray(data.students) && data.students[0]?.id) {
      setSlotStudentId((prev) => prev || data.students[0].id);
      setSelectedDebriefStudentId((prev) => prev || data.students[0].id);
    }
  }, []);

  const handleUpdateLocalStudent = useCallback((id: string, patch: Partial<Student>) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        students: prev.students.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      };
    });
  }, []);

  const handleSaveProgressProfile = useCallback(
    async (studentId: string, payload: ProgressProfileSavePayload): Promise<Student | null> => {
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch(
        getApiUrl(`/api/staff/students/${encodeURIComponent(studentId)}/progress-profile`),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const { data } = await safeReadJsonResponse<{ ok?: boolean; student?: Student; error?: string }>(res);
      if (res.status === 401) {
        setToken(null);
        setUser(null);
        setWorkspace(null);
        setAuthError('Your session expired. Please sign in again.');
        throw new Error('Your session expired. Please sign in again.');
      }
      if (!res.ok || !data?.student) {
        throw new Error(data?.error || 'Could not save pupil progress link.');
      }
      handleUpdateLocalStudent(studentId, data.student);
      return data.student;
    },
    [token, handleUpdateLocalStudent]
  );

  const handleSaveDebrief = useCallback(
    async (studentId: string, payload: DebriefSavePayload): Promise<Student | null> => {
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch(
        getApiUrl(`/api/staff/students/${encodeURIComponent(studentId)}/debrief`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const { data } = await safeReadJsonResponse<{ ok?: boolean; student?: Student; error?: string }>(res);
      if (res.status === 401) {
        setToken(null);
        setUser(null);
        setWorkspace(null);
        setAuthError('Your session expired. Please sign in again.');
        throw new Error('Your session expired. Please sign in again.');
      }
      if (!res.ok || !data?.student) {
        throw new Error(data?.error || 'Could not save lesson debrief.');
      }
      handleUpdateLocalStudent(studentId, data.student);
      return data.student;
    },
    [token, handleUpdateLocalStudent]
  );

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch(getApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid credentials.');

      if (data.mfaChallengeRequired) {
        setMfaChallengeToken(data.token);
        return;
      }
      if (data.user?.role === 'customer') {
        throw new Error('Learner accounts should sign in via book.ignitedrivingacademy.com.');
      }
      setToken(data.token);
      setUser(data.user);
      await loadWorkspace(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setAuthError(null);
    const res = await fetch(getApiUrl('/api/auth/mfa/verify'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mfaChallengeToken}`,
      },
      body: JSON.stringify({ code: mfaCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || 'Invalid authenticator code.');
      return;
    }
    if (data.user?.role === 'customer') {
      setAuthError('Learner accounts should use the Customer Portal.');
      return;
    }
    setMfaChallengeToken(null);
    setMfaCode('');
    setToken(mfaChallengeToken);
    setUser(data.user);
    await loadWorkspace(mfaChallengeToken);
  }

  async function handleBookConflictCheckedSlot(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !workspace) return;
    setSlotFeedback(null);
    const stu = workspace.students.find((s) => s.id === slotStudentId) || workspace.students[0];
    const instId = user?.instructorId || workspace.instructors[0]?.id || 'inst-1';
    if (!stu) {
      setSlotFeedback({ ok: false, msg: 'No assigned learner selected.' });
      return;
    }
    const res = await fetch(getApiUrl('/api/diary/lessons'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        date: slotDate,
        time: slotTime,
        durationHours: slotHours,
        studentId: stu.id,
        instructorId: instId,
        pickupAddress: sanitizeInput(slotAddress, 140),
        postcode: stu.postcode,
        transmission: stu.transmission as TransmissionType,
        focusTopic: sanitizeInput(slotTopic, 140),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      setToken(null);
      setUser(null);
      setWorkspace(null);
      setAuthError('Your session expired. Please sign in again.');
      return;
    }
    if (!res.ok) {
      setSlotFeedback({ ok: false, msg: data.error || 'Could not schedule lesson.' });
      return;
    }
    setSlotAddress('');
    setSlotFeedback({
      ok: true,
      msg: `Scheduled ${slotDate} at ${slotTime} (${slotHours}h) for ${stu.name}.`,
    });
    await loadWorkspace(token);
  }

  async function handleLogout() {
    if (token) {
      await fetch(getApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setUser(null);
    setWorkspace(null);
  }

  return (
    <div className="min-h-screen bg-[#F7F8FB] text-slate-900">
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onNavigatePublic}
            className="font-display text-base font-bold tracking-tight text-[#0A1B4D] whitespace-nowrap"
          >
            Ignite Staff &amp; Instructor Portal
          </button>
          <span className="hidden sm:inline text-xs text-slate-400">·</span>
          <span className="hidden sm:inline text-xs text-slate-600 truncate">
            staff.ignitedrivingacademy.com
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={PORTAL_DOMAINS.www}
            onClick={(e) => {
              e.preventDefault();
              onNavigatePublic();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Main Website
          </a>
          {user && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 sm:p-8">
        {!user || !workspace ? (
          <section className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 space-y-5 mt-8">
            <div className="border-b border-slate-200 pb-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#1B43B8]">
                Role-Scoped Instructor Access
              </p>
              <h1 className="text-xl font-bold text-slate-900 mt-1">
                {mfaChallengeToken ? 'Verify Two-Factor Code' : 'Staff & Instructor Sign In'}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Instructors see only their own assigned Coventry learners, diary slots, and payouts.
              </p>
            </div>

            {authError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            {mfaChallengeToken ? (
              <form onSubmit={handleMfaVerify} className="space-y-4">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="6-digit authenticator code"
                  className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  Verify &amp; Enter Staff Portal
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Staff email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="instructor@ignitedrivingacademy.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  {authBusy ? 'Signing In…' : 'Sign In to Staff Portal'}
                </button>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Owner {settings.leadInstructorName} provisions instructor logins via Admin &amp; Security Centre → Enterprise, CMS &amp; Backups.
                </p>
              </form>
            )}
          </section>
        ) : (
          <div className="space-y-6">
            {/* Scoped Instructor Header Metrics */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#1B43B8]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Signed in as {user.fullName}</span>
                  <span>·</span>
                  <span className="font-mono">scope: {workspace.roleScope}</span>
                </div>
                <h1 className="text-2xl font-bold text-slate-900 mt-1">
                  Instructor Teaching Workspace
                </h1>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-left sm:text-right w-full md:w-auto font-mono tabular-nums">
                <div>
                  <p className="text-[11px] text-slate-500">Assigned Learners</p>
                  <p className="text-lg font-bold text-slate-900">{workspace.students.length}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Scheduled Slots</p>
                  <p className="text-lg font-bold text-slate-900">{workspace.lessons.length}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Ledger Entries</p>
                  <p className="text-lg font-bold text-slate-900">{workspace.finances.length}</p>
                </div>
              </div>
            </section>

            {/* Portal Section Switcher */}
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Staff Portal sections">
              <button
                type="button"
                role="tab"
                aria-selected={staffTab === 'overview'}
                onClick={() => setStaffTab('overview')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border transition-colors ${
                  staffTab === 'overview'
                    ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                    : 'bg-white text-[#061133] border-sky-200 hover:bg-sky-50'
                }`}
              >
                <CalendarDays className="w-4 h-4" aria-hidden="true" />
                Overview &amp; Diary
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={staffTab === 'debrief'}
                onClick={() => setStaffTab('debrief')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border transition-colors ${
                  staffTab === 'debrief'
                    ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                    : 'bg-white text-[#061133] border-sky-200 hover:bg-sky-50'
                }`}
              >
                <ClipboardList className="w-4 h-4" aria-hidden="true" />
                AI Lesson Debrief &amp; DVSA Progress Tracker
              </button>
            </div>

            {staffTab === 'debrief' ? (
              <DvsaSkillsTracker
                students={workspace.students}
                instructors={workspace.instructors}
                selectedStudentId={selectedDebriefStudentId}
                onSelectStudentId={setSelectedDebriefStudentId}
                onUpdateStudent={handleUpdateLocalStudent}
                onSaveProgressProfile={handleSaveProgressProfile}
                onSaveDebrief={handleSaveDebrief}
                onSendLearnerFeedback={() => {}}
                settings={settings}
              />
            ) : (
              <>
            {/* Conflict-Checked Slot Scheduling */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                  Schedule Lesson (Server Overlap Protected · Europe/London)
                </h2>
              </div>

              <form onSubmit={handleBookConflictCheckedSlot} className="grid grid-cols-1 md:grid-cols-6 gap-3">
                <select
                  value={slotStudentId}
                  onChange={(e) => setSlotStudentId(e.target.value)}
                  className="md:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.postcode})
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={slotDate}
                  onChange={(e) => setSlotDate(e.target.value)}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="time"
                  value={slotTime}
                  onChange={(e) => setSlotTime(e.target.value)}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <select
                  value={slotHours}
                  onChange={(e) => setSlotHours(Number(e.target.value))}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                >
                  <option value={1}>1h</option>
                  <option value={1.5}>1.5h</option>
                  <option value={2}>2h</option>
                  <option value={3}>3h</option>
                </select>
                <input
                  type="text"
                  required
                  value={slotAddress}
                  onChange={(e) => setSlotAddress(e.target.value)}
                  placeholder="Coventry pickup address"
                  className="md:col-span-3 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={slotTopic}
                  onChange={(e) => setSlotTopic(e.target.value)}
                  placeholder="Structured lesson goal"
                  className="md:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  Add Slot
                </button>
              </form>

              {slotFeedback && (
                <p
                  className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                    slotFeedback.ok
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {slotFeedback.ok && <CheckCircle2 className="w-3.5 h-3.5 inline mr-1.5" aria-hidden="true" />}
                  {slotFeedback.msg}
                </p>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Assigned Learners */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2 border-b border-slate-200 pb-3 w-full">
                  <Users className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                  My Assigned Learners ({workspace.students.length})
                </h2>
                <div className="divide-y divide-slate-200 text-xs">
                  {workspace.students.map((stu) => (
                    <div key={stu.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {stu.name} · <span className="font-mono text-slate-500">{stu.postcode}</span>
                        </p>
                        <p className="text-slate-500">
                          {stu.transmission} · {stu.nextSlot} · Syllabus {stu.syllabusProgress}%
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#1B43B8]">{stu.status}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Assigned Diary Lessons & Payouts */}
              <div className="space-y-6">
                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2 border-b border-slate-200 pb-3 w-full">
                    <CalendarDays className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                    My Diary Slots ({workspace.lessons.length})
                  </h2>
                  <div className="divide-y divide-slate-200 text-xs">
                    {workspace.lessons.map((l) => (
                      <div key={l.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{l.focusTopic}</p>
                          <p className="text-slate-500 font-mono tabular-nums">
                            {l.date} {l.time} ({l.durationHours}h) · {l.pickupAddress} ({l.postcode})
                          </p>
                        </div>
                        <span className="font-medium text-slate-700">{l.status}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2 border-b border-slate-200 pb-3 w-full">
                    <PoundSterling className="w-4 h-4 text-[#AD7508]" aria-hidden="true" />
                    Scoped Financial Records ({workspace.finances.length})
                  </h2>
                  <div className="divide-y divide-slate-200 text-xs">
                    {workspace.finances.slice(0, 8).map((f) => (
                      <div key={f.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{f.description}</p>
                          <p className="text-slate-500 font-mono text-[11px]">{f.date}</p>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-slate-900 shrink-0">
                          £{f.amount.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
