import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';
import type {
  AdminMessageRecord,
  DiaryBlockedDate,
  DiaryInstructor,
  DiaryLearner,
  DiaryLesson,
  DiaryLessonGrading,
  DiaryLessonStatus,
  DiaryProfile,
  DiarySlotOverride,
  DiaryUserRole,
} from '../types/diarySystem';
import { getTodayLondonIso } from '../components/DiaryCalendarGrid';

export function isDiarySupabaseLive(): boolean {
  return isSupabaseConfigured();
}

export function normalizeDiaryRole(raw: unknown): DiaryUserRole {
  const s = String(raw || '').toLowerCase();
  if (s === 'admin' || s === 'owner') return 'admin';
  return 'instructor';
}

function normalizeTime(raw: unknown): string {
  const s = String(raw || '09:00');
  const m = /^(\d{2}):(\d{2})/.exec(s);
  return m ? `${m[1]}:${m[2]}` : '09:00';
}

function mapLearnerRow(row: Record<string, unknown>): DiaryLearner {
  return {
    id: String(row.id),
    instructorId: String(row.instructor_id || ''),
    fullName: String(row.full_name || ''),
    address: String(row.address || ''),
    postcode: String(row.postcode || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    transmission:
      row.transmission === 'Automatic' || row.transmission === 'Intensive'
        ? row.transmission
        : 'Manual',
    notes: String(row.notes || ''),
    dateAdded: String(row.date_added || row.created_at || getTodayLondonIso()).slice(0, 10),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapLessonRow(row: Record<string, unknown>): DiaryLesson {
  const rawStatus = String(row.status || 'booked').toLowerCase();
  const status: DiaryLessonStatus =
    rawStatus === 'completed' || rawStatus === 'cancelled' || rawStatus === 'no_show'
      ? rawStatus
      : 'booked';
  const rawGrading = row.grading ? String(row.grading) : null;
  const grading: DiaryLessonGrading | null =
    rawGrading === 'Introduced' ||
    rawGrading === 'Guided' ||
    rawGrading === 'Prompted' ||
    rawGrading === 'Independent'
      ? rawGrading
      : null;

  return {
    id: String(row.id),
    instructorId: String(row.instructor_id || ''),
    learnerId: row.learner_id ? String(row.learner_id) : null,
    learnerName: String(row.learner_name || ''),
    date: String(row.lesson_date || row.date || '').slice(0, 10),
    time: normalizeTime(row.start_time || row.time),
    durationHours: Number(row.duration_hours ?? 1) || 1,
    status,
    lessonType: row.lesson_type ? String(row.lesson_type) : null,
    grading,
    notes: String(row.notes || ''),
    aiRecap: row.ai_recap ? String(row.ai_recap) : null,
    pickupAddress: String(row.pickup_address || ''),
    postcode: String(row.postcode || ''),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapMessageRow(row: Record<string, unknown>): AdminMessageRecord {
  return {
    id: String(row.id),
    instructorId: String(row.instructor_id || ''),
    instructorName: String(row.instructor_name || 'Instructor'),
    senderUserId: String(row.sender_user_id || ''),
    lessonId: row.lesson_id ? String(row.lesson_id) : null,
    learnerId: row.learner_id ? String(row.learner_id) : null,
    subject: String(row.subject || 'Diary note'),
    body: String(row.body || ''),
    status: row.status === 'resolved' ? 'resolved' : 'unread',
    adminReply: row.admin_reply ? String(row.admin_reply) : null,
    repliedAt: row.replied_at ? String(row.replied_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export async function signInDiaryWithEmail(
  email: string,
  password: string
): Promise<{ profile: DiaryProfile; accessToken: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user || !data.session) {
    throw new Error(error?.message || 'Invalid email or password.');
  }
  const profile = await fetchCurrentDiaryProfile(data.user.id, data.user.email || email);
  return { profile, accessToken: data.session.access_token };
}

export async function sendDiaryPasswordReset(email: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase is not configured yet.');
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) throw new Error(error.message);
}

export async function signOutDiary(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function restoreDiarySession(): Promise<{
  profile: DiaryProfile;
  accessToken: string;
} | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session?.user) return null;
  try {
    const profile = await fetchCurrentDiaryProfile(session.user.id, session.user.email || '');
    return { profile, accessToken: session.access_token };
  } catch {
    return null;
  }
}

export async function fetchCurrentDiaryProfile(
  userId: string,
  fallbackEmail: string
): Promise<DiaryProfile> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, display_name, role, instructor_id, phone')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    // Fallback if profile trigger has not yet populated a row — strictly defaults to instructor locked to auth.uid()
    return {
      id: userId,
      email: fallbackEmail,
      fullName: fallbackEmail.split('@')[0] || 'Instructor',
      role: 'instructor',
      instructorId: userId,
    };
  }
  const role = normalizeDiaryRole(data.role);
  return {
    id: String(data.id),
    email: String(data.email || fallbackEmail),
    fullName: String(data.display_name || data.full_name || fallbackEmail.split('@')[0] || 'User'),
    role,
    instructorId: String(data.instructor_id || userId),
    phone: data.phone ? String(data.phone) : undefined,
  };
}

export interface LoadedDiaryBundle {
  instructors: DiaryInstructor[];
  learners: DiaryLearner[];
  lessons: DiaryLesson[];
  blockedDates: DiaryBlockedDate[];
  slotOverrides: DiarySlotOverride[];
  messages: AdminMessageRecord[];
}

export async function fetchDiaryBundle(profile: DiaryProfile): Promise<LoadedDiaryBundle> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');

  const isAdmin = profile.role === 'admin';

  // Fetch instructors directory (admins see all; instructors only see their own entry)
  const instQuery = supabase
    .from('instructors')
    .select('id, name, transmission, vehicle_reg, active')
    .order('name');
  const learnersQuery = supabase
    .from('learners')
    .select('*')
    .order('full_name');
  const lessonsQuery = supabase
    .from('lessons')
    .select('*')
    .order('lesson_date', { ascending: true })
    .order('start_time', { ascending: true });
  const blockedQuery = supabase
    .from('diary_blocked_dates')
    .select('*')
    .order('blocked_date', { ascending: true });
  const overridesQuery = supabase
    .from('diary_slot_overrides')
    .select('*')
    .order('slot_date', { ascending: true })
    .order('start_time', { ascending: true });
  const messagesQuery = supabase
    .from('admin_messages')
    .select('*')
    .order('created_at', { ascending: false });

  if (!isAdmin) {
    learnersQuery.eq('instructor_id', profile.instructorId);
    lessonsQuery.eq('instructor_id', profile.instructorId);
    blockedQuery.eq('instructor_id', profile.instructorId);
    overridesQuery.eq('instructor_id', profile.instructorId);
    messagesQuery.eq('instructor_id', profile.instructorId);
  }

  const [instRes, learnersRes, lessonsRes, blockedRes, overridesRes, messagesRes] =
    await Promise.all([
      instQuery,
      learnersQuery,
      lessonsQuery,
      blockedQuery,
      overridesQuery,
      messagesQuery,
    ]);

  if (learnersRes.error) throw new Error(learnersRes.error.message);
  if (lessonsRes.error) throw new Error(lessonsRes.error.message);

  const rawInstructors: DiaryInstructor[] = (instRes.data || []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    transmission: r.transmission ? String(r.transmission) : undefined,
    vehicleReg: r.vehicle_reg ? String(r.vehicle_reg) : undefined,
    active: r.active !== false,
  }));

  // Ensure current profile appears as an instructor option if not yet in `instructors` table
  const instructors =
    rawInstructors.length > 0
      ? isAdmin
        ? rawInstructors
        : rawInstructors.filter((i) => i.id === profile.instructorId)
      : [];
  if (!instructors.some((i) => i.id === profile.instructorId) && profile.role === 'instructor') {
    instructors.push({ id: profile.instructorId, name: profile.fullName });
  }
  if (isAdmin && instructors.length === 0) {
    instructors.push({ id: profile.instructorId, name: profile.fullName });
  }

  return {
    instructors,
    learners: (learnersRes.data || []).map((r) => mapLearnerRow(r as Record<string, unknown>)),
    lessons: (lessonsRes.data || []).map((r) => mapLessonRow(r as Record<string, unknown>)),
    blockedDates: (blockedRes.data || []).map((r) => ({
      id: String(r.id),
      instructorId: String(r.instructor_id),
      date: String(r.blocked_date).slice(0, 10),
      reason: String(r.reason || 'Unavailable'),
    })),
    slotOverrides: (overridesRes.data || []).map((r) => ({
      id: String(r.id),
      instructorId: String(r.instructor_id),
      date: String(r.slot_date).slice(0, 10),
      time: normalizeTime(r.start_time),
      durationHours: Number(r.duration_hours ?? 2) || 2,
      mode: r.mode === 'closed' ? 'closed' : 'open',
      note: String(r.note || ''),
    })),
    messages: (messagesRes.data || []).map((r) => mapMessageRow(r as Record<string, unknown>)),
  };
}

export async function createDiaryLearner(
  input: Omit<DiaryLearner, 'id' | 'createdAt'>
): Promise<DiaryLearner> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const id = `lrn-${crypto.randomUUID().slice(0, 12)}`;
  const { data, error } = await supabase
    .from('learners')
    .insert({
      id,
      instructor_id: input.instructorId,
      full_name: input.fullName,
      address: input.address,
      postcode: input.postcode.toUpperCase(),
      phone: input.phone,
      email: input.email,
      transmission: input.transmission,
      notes: input.notes,
      date_added: input.dateAdded || getTodayLondonIso(),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapLearnerRow(data as Record<string, unknown>);
}

export async function updateDiaryLearner(
  id: string,
  patch: Partial<Omit<DiaryLearner, 'id' | 'createdAt'>>
): Promise<DiaryLearner> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const dbPatch: Record<string, unknown> = {};
  if (patch.fullName !== undefined) dbPatch.full_name = patch.fullName;
  if (patch.address !== undefined) dbPatch.address = patch.address;
  if (patch.postcode !== undefined) dbPatch.postcode = patch.postcode.toUpperCase();
  if (patch.phone !== undefined) dbPatch.phone = patch.phone;
  if (patch.email !== undefined) dbPatch.email = patch.email;
  if (patch.transmission !== undefined) dbPatch.transmission = patch.transmission;
  if (patch.notes !== undefined) dbPatch.notes = patch.notes;
  if (patch.instructorId !== undefined) dbPatch.instructor_id = patch.instructorId;
  const { data, error } = await supabase
    .from('learners')
    .update(dbPatch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapLearnerRow(data as Record<string, unknown>);
}

export async function createDiaryLesson(
  input: Omit<DiaryLesson, 'id' | 'createdAt' | 'updatedAt'>,
  createdBy: string
): Promise<DiaryLesson> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('lessons')
    .insert({
      instructor_id: input.instructorId,
      learner_id: input.learnerId,
      learner_name: input.learnerName,
      lesson_date: input.date,
      start_time: input.time,
      duration_hours: input.durationHours,
      status: input.status,
      lesson_type: input.lessonType,
      grading: input.grading,
      notes: input.notes,
      ai_recap: input.aiRecap,
      pickup_address: input.pickupAddress,
      postcode: input.postcode.toUpperCase(),
      created_by: createdBy,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapLessonRow(data as Record<string, unknown>);
}

export async function updateDiaryLesson(
  id: string,
  patch: Partial<Omit<DiaryLesson, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<DiaryLesson> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const dbPatch: Record<string, unknown> = {};
  if (patch.date !== undefined) dbPatch.lesson_date = patch.date;
  if (patch.time !== undefined) dbPatch.start_time = patch.time;
  if (patch.durationHours !== undefined) dbPatch.duration_hours = patch.durationHours;
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.lessonType !== undefined) dbPatch.lesson_type = patch.lessonType;
  if (patch.grading !== undefined) dbPatch.grading = patch.grading;
  if (patch.notes !== undefined) dbPatch.notes = patch.notes;
  if (patch.aiRecap !== undefined) dbPatch.ai_recap = patch.aiRecap;
  if (patch.pickupAddress !== undefined) dbPatch.pickup_address = patch.pickupAddress;
  if (patch.postcode !== undefined) dbPatch.postcode = patch.postcode.toUpperCase();
  if (patch.learnerId !== undefined) dbPatch.learner_id = patch.learnerId;
  if (patch.learnerName !== undefined) dbPatch.learner_name = patch.learnerName;
  const { data, error } = await supabase
    .from('lessons')
    .update(dbPatch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapLessonRow(data as Record<string, unknown>);
}

export async function deleteDiaryLesson(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('lessons').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function addDiaryBlockedDate(
  instructorId: string,
  date: string,
  reason: string,
  createdBy: string
): Promise<DiaryBlockedDate> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('diary_blocked_dates')
    .upsert(
      { instructor_id: instructorId, blocked_date: date, reason, created_by: createdBy },
      { onConflict: 'instructor_id,blocked_date' }
    )
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return {
    id: String(data.id),
    instructorId: String(data.instructor_id),
    date: String(data.blocked_date).slice(0, 10),
    reason: String(data.reason || 'Unavailable'),
  };
}

export async function removeDiaryBlockedDate(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('diary_blocked_dates').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function addDiarySlotOverride(
  input: Omit<DiarySlotOverride, 'id'>,
  createdBy: string
): Promise<DiarySlotOverride> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('diary_slot_overrides')
    .insert({
      instructor_id: input.instructorId,
      slot_date: input.date,
      start_time: input.time,
      duration_hours: input.durationHours,
      mode: input.mode,
      note: input.note,
      created_by: createdBy,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return {
    id: String(data.id),
    instructorId: String(data.instructor_id),
    date: String(data.slot_date).slice(0, 10),
    time: normalizeTime(data.start_time),
    durationHours: Number(data.duration_hours ?? 2) || 2,
    mode: data.mode === 'closed' ? 'closed' : 'open',
    note: String(data.note || ''),
  };
}

export async function removeDiarySlotOverride(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('diary_slot_overrides').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function createAdminMessage(input: {
  instructorId: string;
  instructorName: string;
  senderUserId: string;
  lessonId?: string | null;
  learnerId?: string | null;
  subject: string;
  body: string;
}): Promise<AdminMessageRecord> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('admin_messages')
    .insert({
      instructor_id: input.instructorId,
      instructor_name: input.instructorName,
      sender_user_id: input.senderUserId,
      lesson_id: input.lessonId || null,
      learner_id: input.learnerId || null,
      subject: input.subject.trim() || 'Diary note',
      body: input.body.trim(),
      status: 'unread',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapMessageRow(data as Record<string, unknown>);
}

export async function updateAdminMessage(
  id: string,
  patch: { status?: 'unread' | 'resolved'; adminReply?: string; repliedBy?: string }
): Promise<AdminMessageRecord> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured');
  const dbPatch: Record<string, unknown> = {};
  if (patch.status) dbPatch.status = patch.status;
  if (patch.adminReply !== undefined) {
    dbPatch.admin_reply = patch.adminReply;
    dbPatch.replied_at = new Date().toISOString();
    if (patch.repliedBy) dbPatch.replied_by = patch.repliedBy;
  }
  const { data, error } = await supabase
    .from('admin_messages')
    .update(dbPatch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapMessageRow(data as Record<string, unknown>);
}
