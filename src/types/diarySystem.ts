export type DiaryUserRole = 'admin' | 'instructor';

export type DiaryLessonStatus = 'booked' | 'completed' | 'cancelled' | 'no_show';

export type DiaryNavTab = 'overview' | 'diary' | 'learners' | 'messages' | 'admin';

export type DiaryNotificationEvent = 'booked' | 'amended' | 'cancelled' | 'completed' | 'no_show';

export interface DiaryProfile {
  id: string;
  email: string;
  fullName: string;
  role: DiaryUserRole;
  instructorId: string;
  phone?: string;
}

export interface DiaryInstructor {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  vehicleReg?: string;
  transmission?: string;
  active?: boolean;
}

export interface DiaryLearner {
  id: string;
  instructorId: string;
  fullName: string;
  address: string;
  postcode: string;
  phone: string;
  email: string;
  transmission: 'Manual' | 'Automatic' | 'Intensive';
  notes: string;
  dateAdded: string; // YYYY-MM-DD
  createdAt?: string;
}

export interface DiaryLesson {
  id: string;
  instructorId: string;
  learnerId: string | null;
  learnerName: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationHours: number;
  status: DiaryLessonStatus;
  lessonType: string | null;
  grading: DiaryLessonGrading | null;
  notes: string;
  aiRecap: string | null;
  pickupAddress: string;
  postcode: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DiaryBlockedDate {
  id: string;
  instructorId: string;
  date: string; // YYYY-MM-DD
  reason: string;
}

export interface DiarySlotOverride {
  id: string;
  instructorId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationHours: number;
  mode: 'open' | 'closed';
  note: string;
}

export interface AdminMessageRecord {
  id: string;
  instructorId: string;
  instructorName: string;
  senderUserId: string;
  lessonId: string | null;
  learnerId: string | null;
  subject: string;
  body: string;
  status: 'unread' | 'resolved';
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface DiaryToast {
  id: string;
  type: 'success' | 'info' | 'error';
  title: string;
  message?: string;
  whatsappUrl?: string;
  whatsappLabel?: string;
}

export const LESSON_STATUS_DROPDOWN: Array<{
  label: string;
  value: DiaryLessonStatus;
}> = [
  { label: 'LESSON TAKEN', value: 'completed' },
  { label: 'CANCELLED', value: 'cancelled' },
  { label: 'NO SHOW', value: 'no_show' },
  { label: 'BOOKED', value: 'booked' },
];

export const LESSON_TYPE_OPTIONS = [
  'Cockpit Drill & Controls',
  'Moving Off & Stopping',
  'Junctions (Approach & Turn)',
  'Crossroads',
  'Crossings / Traffic Lights',
  'Roundabouts',
  'Dual Carriageways',
  'Parallel Parking',
  'Bay Parking',
  'Pull Up on the Right',
  'Independent Driving',
  'Mock Test',
] as const;

export const LESSON_GRADING_OPTIONS = [
  'Introduced',
  'Guided',
  'Prompted',
  'Independent',
] as const;

export type DiaryLessonGrading = (typeof LESSON_GRADING_OPTIONS)[number];

export const LESSON_DURATION_OPTIONS = [1, 1.5, 2] as const;

export function formatDiaryStatusLabel(status: DiaryLessonStatus): string {
  switch (status) {
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'no_show':
      return 'No Show';
    case 'booked':
    default:
      return 'Booked';
  }
}

export function getDiaryStatusBadgeClasses(status: DiaryLessonStatus): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    case 'cancelled':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'no_show':
      return 'bg-amber-100 text-amber-900 border-amber-300';
    case 'booked':
    default:
      return 'bg-sky-100 text-sky-900 border-sky-300';
  }
}
