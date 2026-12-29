export type PortalTarget = 'www' | 'book' | 'staff' | 'diary' | 'operations' | 'admin';
export type PortalViewTarget = PortalTarget | 'staging';

export const PORTAL_DOMAINS: Record<PortalTarget, string> = {
  www: 'https://www.ignitedrivingacademy.com',
  book: 'https://book.ignitedrivingacademy.com',
  staff: 'https://staff.ignitedrivingacademy.com',
  diary: 'https://diary.ignitedrivingacademy.com',
  operations: 'https://operations.ignitedrivingacademy.com',
  admin: 'https://admin.ignitedrivingacademy.com',
};

// Non-guessable unlisted login URLs for shared-host/staging access (never linked in public footer)
export const PRIVATE_OWNER_ACCESS_PATH = '/access/ignite-owner-7m4x9k';
export const PRIVATE_INSTRUCTOR_ACCESS_PATH = '/access/ignite-staff-3p8w2q';

export const PORTAL_METADATA: Record<
  PortalTarget,
  { title: string; badge: string; description: string; noindex: boolean }
> = {
  www: {
    title: 'Ignite Driving Academy – Coventry Driving Lessons',
    badge: 'Public Website',
    description:
      'DVSA Approved Driving Instructor (ADI) lessons starting in Coventry (CV1–CV6 pick-up only). Client-centered coaching, structured lessons & 14-day refund guarantee.',
    noindex: false,
  },
  book: {
    title: 'Customer Booking & Learner Portal | Ignite Driving Academy',
    badge: 'Customer Portal',
    description:
      'Book driving lessons in Coventry CV1–CV6, check live instructor availability, view receipts, DVSA progress, and manage bookings.',
    noindex: false,
  },
  staff: {
    title: 'Staff & Instructor Portal | Ignite Driving Academy',
    badge: 'Instructor Portal',
    description:
      'Role-scoped instructor portal for assigned Coventry learners, DVSA 27-skills grading, and lesson updates.',
    noindex: true,
  },
  diary: {
    title: 'Instructor Diary | Ignite Driving Academy',
    badge: 'Instructors Diary',
    description:
      'Conflict-checked Europe/London driving diary, pickups, dispatch alerts, and DVSA mock countdowns.',
    noindex: true,
  },
  operations: {
    title: 'Operations Desk | Ignite Driving Academy',
    badge: 'Operations',
    description:
      'Dispatch, learner billing reconciliation, DVLA candidate queue, payroll & operational alerts.',
    noindex: true,
  },
  admin: {
    title: 'Owner Administration & Security Centre | Ignite Driving Academy',
    badge: 'Owner Control Centre',
    description:
      'Owner administration portal: CMS draft/publish revisions, RBAC user provisioning, TOTP MFA, backups & audit logs.',
    noindex: true,
  },
};

export function resolvePortalTarget(): PortalViewTarget {
  const buildPortal = import.meta.env.VITE_PORTAL_TARGET as PortalTarget | undefined;
  if (buildPortal && buildPortal in PORTAL_DOMAINS) {
    return buildPortal;
  }
  if (typeof window === 'undefined') return 'www';

  const host = window.location.hostname.toLowerCase();
  if (host.startsWith('admin.') || host.startsWith('staging-admin.')) return 'admin';
  if (host.startsWith('book.') || host.startsWith('staging-book.')) return 'book';
  if (host.startsWith('staff.') || host.startsWith('staging-staff.')) return 'staff';
  if (host.startsWith('diary.') || host.startsWith('staging-diary.')) return 'diary';
  if (host.startsWith('operations.') || host.startsWith('staging-operations.')) return 'operations';

  const params = new URLSearchParams(window.location.search);
  const queryPortal = params.get('portal')?.toLowerCase();
  if (queryPortal === 'staging') return 'staging';
  if (queryPortal === 'book') return 'book';
  if (queryPortal === 'diary') return 'diary';

  const rawPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (rawPath === PRIVATE_OWNER_ACCESS_PATH) return 'admin';
  if (rawPath === PRIVATE_INSTRUCTOR_ACCESS_PATH) return 'staff';
  if (rawPath === '/staging') return 'staging';
  if (rawPath === '/book') return 'book';
  if (rawPath === '/diary') return 'diary';

  return 'www';
}

export function getApiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
