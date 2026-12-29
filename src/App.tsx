import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PRICING_OVERRIDES,
  INITIAL_DEVICES,
  INITIAL_DVLA_CANDIDATES,
  INITIAL_FINANCES,
  INITIAL_GOOGLE_REVIEWS,
  INITIAL_INSTRUCTORS,
  INITIAL_LESSONS,
  INITIAL_NOTIFICATION_RULES,
  INITIAL_NOTIFICATIONS,
  INITIAL_PASS_POSTS,
  INITIAL_SECURITY_CHECKLIST,
  INITIAL_SITE_SETTINGS,
  INITIAL_STUDENTS,
} from './data/seedData';
import type {
  BookingRecord,
  DeviceSubscription,
  DvlaCandidate,
  FinancialEntry,
  GoogleReviewItem,
  Instructor,
  LegalDocId,
  LessonPackage,
  LessonSlot,
  NotificationItem,
  NotificationRule,
  OperationsTab,
  PassMediaPost,
  PushCategory,
  PushPlatform,
  ReviewScreenshotItem,
  SecurityChecklistItem,
  ServerBooking,
  SiteSettings,
  SocialPlatformId,
  Student,
  TransmissionType,
  WorkspaceView,
} from './types';
import { deletePassMedia } from './lib/mediaDb';
import { mergeSeededPassPosts, sortPassPostsInSequence } from './lib/passGalleryOrder';
import { mergeDeduplicatedReviews } from './lib/reviewsParser';
import { getStudentBilling } from './data/dvsaSkillsData';
import {
  type BrowserPushPermission,
  getBrowserPushPermission,
  interpolateTemplate,
  registerNotificationWorker,
  requestWebPushPermission,
  triggerNativeBrowserNotification,
} from './lib/push';
import { PublicWebsite } from './components/PublicWebsite';
import { OperationsDashboard } from './components/OperationsDashboard';
import { InstructorDiary } from './components/InstructorDiary';
import { AdminSecurityCenter, type AdminTab } from './components/AdminSecurityCenter';
import { CustomerBookingPortal } from './components/CustomerBookingPortal';
import { InstructorStaffPortal } from './components/InstructorStaffPortal';
import { PupilProgressView } from './components/PupilProgressView';
import { StagingReviewPortal } from './components/StagingReviewPortal';
import { PortalErrorBoundary } from './components/PortalErrorBoundary';
import { MaintenanceScreen } from './components/MaintenanceScreen';
import { CheckoutModal } from './components/CheckoutModal';
import { AiConciergeDrawer } from './components/AiConciergeDrawer';
import { NotificationCenter } from './components/NotificationCenter';
import { PinUnlockModal } from './components/PinUnlockModal';
import { LegalDocumentsModal, type CookieConsentChoice } from './components/LegalDocumentsModal';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { NotFoundPage } from './components/NotFoundPage';
import { initGoogleAnalytics, isValidGaId, trackAnalyticsEvent } from './lib/analytics';
import {
  PORTAL_METADATA,
  PRIVATE_INSTRUCTOR_ACCESS_PATH,
  PRIVATE_OWNER_ACCESS_PATH,
  resolvePortalTarget,
} from './lib/portalConfig';
import { getApiUrl } from './lib/portalConfig';

type WorkspaceCollectionKey =
  | 'settings'
  | 'instructors'
  | 'students'
  | 'lessons'
  | 'finances'
  | 'dvlaCandidates'
  | 'reviews'
  | 'notificationRules'
  | 'devices'
  | 'notifications'
  | 'checklist';

function useUiPreferenceState<T>(key: string, initialValue: T) {
  const [state, setState] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return initialValue;
      return JSON.parse(raw) as T;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }, [key, state]);

  return [state, setState] as const;
}

function setMetaTag(selector: string, content: string) {
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el) el.content = content;
}

interface SeoRouteConfig {
  sectionId?: string;
  legalDoc?: LegalDocId;
  title: string;
  description: string;
}

const SEO_ROUTE_MAP: Record<string, SeoRouteConfig> = {
  '/driving-lessons-coventry': {
    sectionId: 'pricing',
    title: 'Driving Lessons Coventry (CV1–CV6) | Ignite Driving Academy',
    description:
      'DVSA Approved manual & automatic driving lessons across Coventry CV1–CV6 with flexible daytime & evening slots and £0 card fees.',
  },
  '/driving-instructor-coventry': {
    sectionId: 'about',
    title: 'DVSA Approved Driving Instructor Coventry | Ignite Driving Academy',
    description:
      'Calm, patient DVSA Approved Driving Instructor coaching learners across Coventry CV1–CV6 with structured progress tracking.',
  },
  '/intensive-driving-courses-coventry': {
    sectionId: 'intensive',
    title: 'Intensive Driving Courses Coventry | Ignite Driving Academy',
    description:
      'Fast-track 10, 20, 30 & 40-hour intensive driving courses starting in Coventry CV1–CV6 with upfront transparent pricing.',
  },
  '/nervous-drivers-coventry': {
    sectionId: 'about',
    title: 'Driving Lessons for Nervous Drivers Coventry | Ignite Driving Academy',
    description:
      'Supportive, calm driving instruction tailored for anxious and nervous learners across Coventry CV1–CV6.',
  },
  '/driving-lesson-prices-coventry': {
    sectionId: 'pricing',
    title: 'Driving Lesson Prices Coventry | Ignite Driving Academy',
    description:
      'Transparent Coventry manual driving lesson prices: 1h £36, 2h £68, 5h £170, 10h £330, 20h £640; intensive courses £500–£1,700 (test fee not included).',
  },
  '/coventry-roundabout-guides': {
    sectionId: 'roundabouts',
    title: 'Coventry Roundabout Guides | Ignite Driving Academy',
    description:
      'Step-by-step lane discipline guides for Coventry Ring Road, Toll Bar Island, and key practical test roundabouts.',
  },
  '/driving-test-preparation-coventry': {
    sectionId: 'practical-test-guide',
    title: 'Driving Test Preparation Coventry | Ignite Driving Academy',
    description:
      'Bayton Road test routes, mock tests, Show Me Tell Me questions, and examiner sheet preparation for Coventry learners.',
  },
  '/coventry-areas-covered': {
    sectionId: 'areas',
    title: 'Coventry Areas Covered (CV1–CV6) | Ignite Driving Academy',
    description:
      'Door-to-door driving lesson pick-up covering Earlsdon, Tile Hill, Foleshill, Wyken, Styvechale, Binley, and all CV1–CV6 postcodes.',
  },
  '/coventry-driving-guides': {
    sectionId: 'guides',
    title: 'Coventry Driving Guides | Ignite Driving Academy',
    description:
      'Practical local learner guides covering Coventry test centres, roundabouts, manoeuvres, and dual carriageway tips.',
  },
  '/learner-photography-policy': {
    legalDoc: 'privacy',
    title: 'Learner Photography & Privacy Policy | Ignite Driving Academy',
    description:
      'How Ignite Driving Academy handles optional pass-day celebration photos, consent, and learner data privacy under UK GDPR.',
  },
};

function normalizeSettings(raw: Partial<SiteSettings> | undefined): SiteSettings {
  const normalizedPhone =
    raw?.phoneNumber &&
    raw.phoneNumber.replace(/\s+/g, '') === '07866677667' &&
    raw.phoneNumber.trim() === '07866 677667'
      ? '0786 66 77 66 7'
      : raw?.phoneNumber ?? INITIAL_SITE_SETTINGS.phoneNumber;
  const upgradeCopy = (value: string | undefined, fallback: string) =>
    (value ?? fallback)
      .replace(/DVLA[- ]approved/gi, 'DVSA Approved Driving Instructor (ADI)')
      .replace(/07866\s*677667/g, '0786 66 77 66 7');
  const upgradeGoogleUrl = (value: string | undefined) => {
    const trimmed = value?.trim();
    if (!trimmed || trimmed.includes('google.com/maps/search/?api=1&query=Lucky+Driving+School')) {
      return INITIAL_SITE_SETTINGS.googleReviewsUrl;
    }
    return trimmed;
  };
  const normalizedReviewCount =
    typeof raw?.googleReviewCount === 'number'
      ? raw.googleReviewCount === 312
        ? 91
        : raw.googleReviewCount
      : INITIAL_SITE_SETTINGS.googleReviewCount;
  const normalizedAnnouncement =
    typeof raw?.announcementText === 'string' &&
    /10%|IGNITE10|STUDENT10|student block/i.test(raw.announcementText)
      ? INITIAL_SITE_SETTINGS.announcementText
      : raw?.announcementText ?? INITIAL_SITE_SETTINGS.announcementText;
  return {
    ...INITIAL_SITE_SETTINGS,
    ...raw,
    phoneNumber: normalizedPhone,
    googleReviewCount: normalizedReviewCount,
    announcementText: normalizedAnnouncement,
    manualLessonsEnabled: raw?.manualLessonsEnabled ?? INITIAL_SITE_SETTINGS.manualLessonsEnabled,
    automaticLessonsEnabled: raw?.automaticLessonsEnabled ?? INITIAL_SITE_SETTINGS.automaticLessonsEnabled,
    intensiveCoursesEnabled: raw?.intensiveCoursesEnabled ?? INITIAL_SITE_SETTINGS.intensiveCoursesEnabled,
    showTestDayHire: raw?.showTestDayHire ?? INITIAL_SITE_SETTINGS.showTestDayHire,
    showRoundaboutsGuide: raw?.showRoundaboutsGuide ?? INITIAL_SITE_SETTINGS.showRoundaboutsGuide,
    showReviewsSection: raw?.showReviewsSection ?? INITIAL_SITE_SETTINGS.showReviewsSection,
    showExaminerSheet: raw?.showExaminerSheet ?? INITIAL_SITE_SETTINGS.showExaminerSheet,
    showPracticalTestGuide: raw?.showPracticalTestGuide ?? INITIAL_SITE_SETTINGS.showPracticalTestGuide,
    showFaqSection: raw?.showFaqSection ?? INITIAL_SITE_SETTINGS.showFaqSection,
    maintenanceMode: raw?.maintenanceMode ?? INITIAL_SITE_SETTINGS.maintenanceMode,
    maintenanceMessage: raw?.maintenanceMessage ?? INITIAL_SITE_SETTINGS.maintenanceMessage,
    businessEmail: raw?.businessEmail ?? INITIAL_SITE_SETTINGS.businessEmail ?? 'ignitedrivingacademyy@gmail.com',
    bankTransferEnabled: raw?.bankTransferEnabled !== false,
    autoSendBankDetailsOnConfirm: raw?.autoSendBankDetailsOnConfirm !== false,
    bankName: raw?.bankName ?? INITIAL_SITE_SETTINGS.bankName,
    bankAccountName: raw?.bankAccountName ?? INITIAL_SITE_SETTINGS.bankAccountName,
    bankSortCode: raw?.bankSortCode ?? INITIAL_SITE_SETTINGS.bankSortCode,
    bankAccountNumber: raw?.bankAccountNumber ?? INITIAL_SITE_SETTINGS.bankAccountNumber,
    bankReferenceHint: raw?.bankReferenceHint ?? INITIAL_SITE_SETTINGS.bankReferenceHint,
    pricingOverrides: {
      ...DEFAULT_PRICING_OVERRIDES,
      ...(raw?.pricingOverrides ?? {}),
    },
    googleReviewsUrl: upgradeGoogleUrl(raw?.googleReviewsUrl),
    heroSubheadline:
      typeof raw?.heroSubheadline === 'string' &&
      raw.heroSubheadline.startsWith('Professional Driving Lessons with a DVSA-Approved Driving Instructor in Coventry.')
        ? INITIAL_SITE_SETTINGS.heroSubheadline
        : upgradeCopy(raw?.heroSubheadline, INITIAL_SITE_SETTINGS.heroSubheadline),
    seoDescription: upgradeCopy(raw?.seoDescription, INITIAL_SITE_SETTINGS.seoDescription),
    ogDescription: upgradeCopy(raw?.ogDescription, INITIAL_SITE_SETTINGS.ogDescription),
    offerToggles: {
      ...INITIAL_SITE_SETTINGS.offerToggles,
      ...(raw?.offerToggles ?? {}),
    },
    socialLinks: {
      ...INITIAL_SITE_SETTINGS.socialLinks,
      ...(raw?.socialLinks ?? {}),
      google: upgradeGoogleUrl(raw?.socialLinks?.google),
    },
  };
}

export default function App() {
  const initialPortal = resolvePortalTarget();
  const initialProgressToken =
    typeof window === 'undefined'
      ? null
      : (() => {
          const pathMatch = window.location.pathname.match(/^\/progress\/([A-Za-z0-9_-]{8,80})\/?$/i);
          if (pathMatch) return pathMatch[1];
          const qp = new URLSearchParams(window.location.search).get('progress')?.trim();
          return qp && /^[A-Za-z0-9_-]{8,80}$/.test(qp) ? qp : null;
        })();
  const initialRequiresPin =
    !initialProgressToken &&
    (initialPortal === 'admin' || initialPortal === 'operations' || initialPortal === 'diary');
  const [activeProgressToken, setActiveProgressToken] = useState<string | null>(initialProgressToken);
  const [activeView, setActiveView] = useState<WorkspaceView>(() =>
    initialPortal === 'www' ? 'public' : initialPortal
  );
  const [activeGuideSlug, setActiveGuideSlug] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const g = new URLSearchParams(window.location.search).get('guide')?.trim();
    return g || null;
  });
  const [isNotFoundRoute, setIsNotFoundRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined' || initialPortal !== 'www' || initialProgressToken) return false;
    const normalized = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    const knownPaths = new Set([
      '/',
      '/index.html',
      '/book',
      '/staging',
      ...Object.keys(SEO_ROUTE_MAP),
      PRIVATE_OWNER_ACCESS_PATH.toLowerCase(),
      PRIVATE_INSTRUCTOR_ACCESS_PATH.toLowerCase(),
    ]);
    return !knownPaths.has(normalized);
  });
  const [opsTab, setOpsTab] = useState<OperationsTab>('students');
  const [adminTab, setAdminTab] = useState<AdminTab>('editor');

  // Staff Bearer token lives strictly in JS/React memory (never localStorage/sessionStorage)
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const staffTokenRef = useRef<string | null>(null);
  staffTokenRef.current = staffToken;
  const [staffPinMode, setStaffPinMode] = useState<'env' | 'claimed'>('claimed');
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(initialRequiresPin);
  const [pendingView, setPendingView] = useState<WorkspaceView>(() =>
    initialRequiresPin ? initialPortal : 'admin'
  );

  const staffUnlocked = Boolean(staffToken);

  const [rawSettings, setSettingsState] = useState<SiteSettings>(INITIAL_SITE_SETTINGS);
  const settings = normalizeSettings(rawSettings);
  const settingsRef = useRef<SiteSettings>(settings);
  settingsRef.current = settings;

  // Media blobs & UI cookie preference
  const [storedPassPosts, setStoredPassPosts] = useUiPreferenceState<PassMediaPost[]>(
    'ignite_pass_posts_v1',
    INITIAL_PASS_POSTS
  );
  const [deletedPassIds, setDeletedPassIds] = useUiPreferenceState<string[]>(
    'ignite_pass_deleted_v1',
    []
  );
  const passPosts = mergeSeededPassPosts(storedPassPosts, INITIAL_PASS_POSTS, deletedPassIds);
  const [reviewScreenshots, setReviewScreenshots] = useUiPreferenceState<ReviewScreenshotItem[]>(
    'ignite_review_screenshots_v1',
    []
  );
  const [cookieConsent, setCookieConsent] = useUiPreferenceState<CookieConsentChoice>(
    'ignite_cookie_consent_v1',
    null
  );

  // SQLite-backed operational collections
  const [reviews, setReviewsState] = useState<GoogleReviewItem[]>(INITIAL_GOOGLE_REVIEWS);
  const [rawStudents, setStudentsState] = useState<Student[]>(INITIAL_STUDENTS);
  const seedStudentMap = new Map(INITIAL_STUDENTS.map((s) => [s.id, s]));
  const students: Student[] = rawStudents.map((stu) => {
    const seed = seedStudentMap.get(stu.id);
    return {
      ...stu,
      hourlyRate: stu.hourlyRate ?? seed?.hourlyRate ?? settings.defaultHourlyRate,
      amountPaid: stu.amountPaid ?? seed?.amountPaid ?? stu.hoursBooked * (stu.hourlyRate ?? settings.defaultHourlyRate),
      dvsaSkills: stu.dvsaSkills ?? seed?.dvsaSkills,
    };
  });

  const [rawInstructors, setInstructorsState] = useState<Instructor[]>(INITIAL_INSTRUCTORS);
  const instructors: Instructor[] = rawInstructors.map((inst) =>
    /^(grade\s*[ab](\s+instructor)?|top experienced instructor)$/i.test(inst.grade.trim())
      ? { ...inst, grade: 'Top Experienced Approved Driving Instructor' }
      : inst
  );

  const [lessons, setLessonsState] = useState<LessonSlot[]>(INITIAL_LESSONS);
  const [rawFinances, setFinancesState] = useState<FinancialEntry[]>(INITIAL_FINANCES);
  const seedFinanceMap = new Map(INITIAL_FINANCES.map((f) => [f.id, f]));
  const finances: FinancialEntry[] = rawFinances.map((entry) => {
    const seed = seedFinanceMap.get(entry.id);
    if (!seed) return entry;
    return {
      ...seed,
      ...entry,
      time: entry.time ?? seed.time,
      instructorId: entry.instructorId ?? seed.instructorId,
      instructorName: entry.instructorName ?? seed.instructorName,
      studentId: entry.studentId ?? seed.studentId,
      studentName: entry.studentName ?? seed.studentName,
      hours: entry.hours ?? seed.hours,
    };
  });

  const [dvlaCandidates, setDvlaCandidatesState] = useState<DvlaCandidate[]>(INITIAL_DVLA_CANDIDATES);
  const [notificationRules, setNotificationRulesState] = useState<NotificationRule[]>(
    INITIAL_NOTIFICATION_RULES
  );
  const [devices, setDevicesState] = useState<DeviceSubscription[]>(INITIAL_DEVICES);
  const [notifications, setNotificationsState] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [checklist, setChecklistState] = useState<SecurityChecklistItem[]>(INITIAL_SECURITY_CHECKLIST);
  const [serverBookings, setServerBookings] = useState<ServerBooking[]>([]);

  const [promoActive, setPromoActive] = useState<boolean>(false);
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const [legalDocOpen, setLegalDocOpen] = useState<LegalDocId | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    type: 'success' | 'cancelled';
    bookingId: string;
  } | null>(null);

  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [pushPermission, setPushPermission] = useState<BrowserPushPermission>(() =>
    getBrowserPushPermission()
  );

  const [checkoutState, setCheckoutState] = useState<{
    open: boolean;
    packageId: LessonPackage['id'];
    postcode: string;
    transmission: TransmissionType;
    promoApplied: boolean;
    lessonDate?: string;
    lessonTime?: string;
    pickupAddress?: string;
    instructorId?: string;
  }>({
    open: false,
    packageId: 'block10',
    postcode: 'CV1 2GT',
    transmission: 'Manual',
    promoApplied: false,
  });

  const handleStaffUnauthorized = useCallback((notice?: string) => {
    setStaffToken(null);
    staffTokenRef.current = null;
    setActiveView((current) => {
      if (current === 'admin' || current === 'operations' || current === 'diary') {
        setPendingView(current);
      }
      return current;
    });
    setPinModalOpen(true);
    const toast: NotificationItem = {
      id: `notif-auth-${Date.now()}`,
      category: 'booking',
      title: 'Staff Session Expired',
      body: notice || 'Please unlock the staff portal again to continue saving changes.',
      recipient: 'Staff Portal',
      channels: ['web'],
      createdAt: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    setToasts((prev) => [toast, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 5200);
  }, []);

  const persistCollection = useCallback(
    async (collection: WorkspaceCollectionKey, data: unknown): Promise<boolean> => {
      const token = staffTokenRef.current;
      if (!token) return false;
      try {
        const res = await fetch(getApiUrl(`/api/admin/workspace/${collection}`), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ data }),
        });
        if (res.status === 401) {
          handleStaffUnauthorized();
          return false;
        }
        return res.ok;
      } catch {
        return false;
      }
    },
    [handleStaffUnauthorized]
  );

  const refreshWorkspace = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? staffTokenRef.current;
      if (!token) return;
      try {
        const res = await fetch(getApiUrl('/api/admin/workspace'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          handleStaffUnauthorized();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          settings: SiteSettings;
          instructors: Instructor[];
          students: Student[];
          lessons: LessonSlot[];
          finances: FinancialEntry[];
          dvlaCandidates: DvlaCandidate[];
          reviews: GoogleReviewItem[];
          notificationRules: NotificationRule[];
          devices: DeviceSubscription[];
          notifications: NotificationItem[];
          checklist: SecurityChecklistItem[];
          bookings: ServerBooking[];
          promoLive: boolean;
        };
        if (data.settings) setSettingsState(normalizeSettings(data.settings));
        if (Array.isArray(data.instructors)) setInstructorsState(data.instructors);
        if (Array.isArray(data.students)) setStudentsState(data.students);
        if (Array.isArray(data.lessons)) setLessonsState(data.lessons);
        if (Array.isArray(data.finances)) setFinancesState(data.finances);
        if (Array.isArray(data.dvlaCandidates)) setDvlaCandidatesState(data.dvlaCandidates);
        if (Array.isArray(data.reviews)) setReviewsState(data.reviews);
        if (Array.isArray(data.notificationRules)) setNotificationRulesState(data.notificationRules);
        if (Array.isArray(data.devices)) setDevicesState(data.devices);
        if (Array.isArray(data.notifications)) setNotificationsState(data.notifications);
        if (Array.isArray(data.checklist)) setChecklistState(data.checklist);
        if (Array.isArray(data.bookings)) setServerBookings(data.bookings);
        if (typeof data.promoLive === 'boolean') {
          setPromoActive(false);
        }
      } catch {
        // Keep current hydrated state if request fails
      }
    },
    [handleStaffUnauthorized]
  );

  // Hydrate public-safe state from SQLite on initial load
  useEffect(() => {
    let active = true;
    fetch(getApiUrl('/api/public/bootstrap'))
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            settings?: SiteSettings;
            promoLive?: boolean;
            reviews?: GoogleReviewItem[];
            instructors?: Array<Partial<Instructor>>;
          } | null
        ) => {
          if (!active || !data) return;
          if (data.settings) {
            const norm = normalizeSettings(data.settings);
            setSettingsState(norm);
            if (typeof data.promoLive === 'boolean') {
              setPromoActive(false);
            }
          }
          if (Array.isArray(data.reviews) && data.reviews.length > 0) setReviewsState(data.reviews);
          if (Array.isArray(data.instructors) && data.instructors.length > 0) {
            setInstructorsState(
              data.instructors.map((inst, idx) => {
                const seedFallback = INITIAL_INSTRUCTORS[idx] || INITIAL_INSTRUCTORS[0];
                return {
                  ...seedFallback,
                  ...inst,
                };
              })
            );
          }
        }
      )
      .catch(() => {
        // Fallback to static defaults when offline
      });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate full staff workspace whenever staffToken becomes active and poll for live booking alerts
  useEffect(() => {
    if (!staffToken) return;
    void refreshWorkspace(staffToken);
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void refreshWorkspace(staffToken);
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [staffToken, refreshWorkspace]);

  // Allow direct links (?policy=terms|privacy|cookies, ?section=pricing|..., or Stripe return ?checkout=success|cancelled)
  useEffect(() => {
    const SECTION_ALIAS_MAP: Record<string, string> = {
      pricing: 'pricing',
      'payment-policy': 'payment-policy',
      intensive: 'intensive',
      'test-day-hire': 'test-day-hire',
      areas: 'areas',
      'test-centre': 'test-centre',
      'bayton-road-test-centre': 'test-centre',
      'practical-test-guide': 'practical-test-guide',
      'show-me-tell-me': 'show-me-tell-me',
      'examiner-sheet': 'examiner-sheet',
      roundabouts: 'roundabouts',
      'theory-simulator': 'theory-simulator',
      'learners-hub': 'learners-hub',
      reviews: 'reviews',
      guides: 'guides',
      faq: 'faq',
      enquiry: 'enquiry',
      contact: 'contact',
      about: 'about',
    };
    let scrollTimer: number | undefined;
    const syncParamsFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const paramDoc = params.get('policy')?.toLowerCase();
      const hashDoc = window.location.hash.replace(/^#/, '').toLowerCase();
      const target = paramDoc || hashDoc;
      if (target === 'terms' || target === 'privacy' || target === 'cookies') {
        setLegalDocOpen(target);
      }
      const guideParam = params.get('guide')?.trim() || null;
      setActiveGuideSlug(guideParam);
      if (guideParam) {
        scrollTimer = window.setTimeout(() => {
          document.getElementById('guides')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
      const sectionParam = params.get('section')?.toLowerCase() || '';
      const mappedSectionId = SECTION_ALIAS_MAP[sectionParam];
      if (mappedSectionId) {
        scrollTimer = window.setTimeout(() => {
          const el = document.getElementById(mappedSectionId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 120);
      }
      const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      const seoRoute = SEO_ROUTE_MAP[normalizedPath];
      if (seoRoute?.legalDoc) {
        setLegalDocOpen(seoRoute.legalDoc);
      } else if (seoRoute?.sectionId) {
        scrollTimer = window.setTimeout(() => {
          document.getElementById(seoRoute.sectionId!)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
      const checkoutStatus = params.get('checkout')?.toLowerCase();
      const bookingId = params.get('bookingId') || '';
      if ((checkoutStatus === 'success' || checkoutStatus === 'cancelled') && bookingId) {
        setCheckoutBanner({ type: checkoutStatus, bookingId });
      }
    };
    syncParamsFromUrl();
    window.addEventListener('hashchange', syncParamsFromUrl);
    return () => {
      if (scrollTimer) window.clearTimeout(scrollTimer);
      window.removeEventListener('hashchange', syncParamsFromUrl);
    };
  }, []);

  // Sync live document title, canonical URL, SEO, Open Graph, Twitter tags, and consent-gated GA4
  useEffect(() => {
    const resolvedCanonical =
      settings.canonicalUrl?.trim() || `${window.location.origin}${window.location.pathname}`;
    if (activeView === 'staging') {
      document.title = '[STAGING] Subdomain Review Hub | Ignite Driving Academy';
      setMetaTag('meta[name="description"]', 'Pre-production staging verification hub for all 6 Ignite Driving Academy subdomains.');
      return;
    }
    const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    const seoRoute = activeView === 'public' ? SEO_ROUTE_MAP[normalizedPath] : undefined;
    const portalKey = activeView === 'public' ? 'www' : activeView;
    const portalMeta = PORTAL_METADATA[portalKey];
    const effectiveTitle =
      activeView === 'public' ? seoRoute?.title || settings.seoTitle : portalMeta.title;
    const effectiveDesc =
      activeView === 'public' ? seoRoute?.description || settings.seoDescription : portalMeta.description;
    const effectiveCanonical =
      activeView === 'public' && seoRoute
        ? `${resolvedCanonical.replace(/\/+$/, '')}${normalizedPath}`
        : resolvedCanonical;
    document.title = effectiveTitle;
    setMetaTag('meta[name="description"]', effectiveDesc);
    setMetaTag('meta[property="og:title"]', activeView === 'public' ? seoRoute?.title || settings.ogTitle : portalMeta.title);
    setMetaTag('meta[property="og:description"]', activeView === 'public' ? seoRoute?.description || settings.ogDescription : portalMeta.description);
    setMetaTag('meta[property="og:url"]', effectiveCanonical);
    setMetaTag('meta[name="twitter:title"]', activeView === 'public' ? seoRoute?.title || settings.ogTitle : portalMeta.title);
    setMetaTag('meta[name="twitter:description"]', activeView === 'public' ? seoRoute?.description || settings.ogDescription : portalMeta.description);
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = effectiveCanonical;
  }, [settings, activeView]);

  useEffect(() => {
    const rawEnvGa = (import.meta as unknown as { env?: Record<string, unknown> }).env?.VITE_GA_MEASUREMENT_ID;
    const envGaId = typeof rawEnvGa === 'string' ? rawEnvGa.trim() : '';
    const targetGaId = settings.gaMeasurementId?.trim() || envGaId;
    if (cookieConsent === 'all' && isValidGaId(targetGaId)) {
      initGoogleAnalytics(targetGaId);
    }
  }, [cookieConsent, settings.gaMeasurementId]);

  // Consent-gated conversion tracking for call & WhatsApp link clicks
  useEffect(() => {
    if (cookieConsent !== 'all') return;
    const onDocClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement | null)?.closest?.('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (href.startsWith('tel:')) {
        trackAnalyticsEvent('call_click', { method: 'phone' });
      } else if (href.includes('wa.me/')) {
        trackAnalyticsEvent('whatsapp_click', { method: 'whatsapp' });
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [cookieConsent]);

  useEffect(() => {
    if (pushPermission === 'granted') {
      void registerNotificationWorker();
    }
  }, [pushPermission]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (staffToken) {
          setActiveView('operations');
        } else {
          setPendingView('operations');
          setPinModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [staffToken]);

  const setSettings = useCallback(
    (updater: SiteSettings | ((prev: SiteSettings) => SiteSettings)) => {
      setSettingsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('settings', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setStudents = useCallback(
    (updater: Student[] | ((prev: Student[]) => Student[])) => {
      setStudentsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('students', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setInstructors = useCallback(
    (updater: Instructor[] | ((prev: Instructor[]) => Instructor[])) => {
      setInstructorsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('instructors', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setLessons = useCallback(
    (updater: LessonSlot[] | ((prev: LessonSlot[]) => LessonSlot[])) => {
      setLessonsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('lessons', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setFinances = useCallback(
    (updater: FinancialEntry[] | ((prev: FinancialEntry[]) => FinancialEntry[])) => {
      setFinancesState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('finances', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setDvlaCandidates = useCallback(
    (updater: DvlaCandidate[] | ((prev: DvlaCandidate[]) => DvlaCandidate[])) => {
      setDvlaCandidatesState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('dvlaCandidates', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setReviews = useCallback(
    (updater: GoogleReviewItem[] | ((prev: GoogleReviewItem[]) => GoogleReviewItem[])) => {
      setReviewsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('reviews', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setNotificationRules = useCallback(
    (updater: NotificationRule[] | ((prev: NotificationRule[]) => NotificationRule[])) => {
      setNotificationRulesState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('notificationRules', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setDevices = useCallback(
    (updater: DeviceSubscription[] | ((prev: DeviceSubscription[]) => DeviceSubscription[])) => {
      setDevicesState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('devices', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setNotifications = useCallback(
    (updater: NotificationItem[] | ((prev: NotificationItem[]) => NotificationItem[])) => {
      setNotificationsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('notifications', next);
        return next;
      });
    },
    [persistCollection]
  );

  const setChecklist = useCallback(
    (updater: SecurityChecklistItem[] | ((prev: SecurityChecklistItem[]) => SecurityChecklistItem[])) => {
      setChecklistState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void persistCollection('checklist', next);
        return next;
      });
    },
    [persistCollection]
  );

  const navigateTo = useCallback(
    (view: WorkspaceView) => {
      if ((view === 'operations' || view === 'diary' || view === 'admin') && !staffToken) {
        setPendingView(view);
        setPinModalOpen(true);
        return;
      }
      setActiveView(view);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [staffToken]
  );

  async function handleLockStaff() {
    if (staffToken) {
      try {
        await fetch(getApiUrl('/api/staff/lock'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${staffToken}` },
        });
      } catch {
        // Clear local session regardless of network response
      }
    }
    setStaffToken(null);
    setNotifDrawerOpen(false);
    setActiveView('public');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  const emitPush = useCallback(
    (payload: {
      category: PushCategory;
      title: string;
      body: string;
      recipient: string;
      channels?: PushPlatform[];
    }) => {
      const enabledPlatforms = new Set(devices.filter((d) => d.enabled).map((d) => d.platform));
      const targetChannels = (payload.channels || ['web', 'ios', 'android']).filter((c) =>
        enabledPlatforms.has(c)
      );
      const effectiveChannels: PushPlatform[] =
        targetChannels.length > 0 ? targetChannels : ['web'];

      const item: NotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: payload.category,
        title: payload.title,
        body: payload.body,
        recipient: payload.recipient,
        channels: effectiveChannels,
        createdAt: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        read: false,
      };

      setNotifications((prev) => [item, ...prev].slice(0, 50));
      setToasts((prev) => [item, ...prev].slice(0, 3));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id));
      }, 5200);

      if (effectiveChannels.includes('web')) {
        void triggerNativeBrowserNotification(item.title, item.body, item.id);
      }
    },
    [devices, setNotifications]
  );

  async function handleEnableWebPush() {
    const perm = await requestWebPushPermission();
    setPushPermission(perm);
    if (perm === 'granted') {
      emitPush({
        category: 'booking',
        title: 'Lesson Alerts Enabled',
        body: 'You will now receive browser alerts for upcoming driving lessons, instructor arrivals, and DVLA test dates.',
        recipient: 'Current Browser Session',
        channels: ['web'],
      });
    } else {
      emitPush({
        category: 'booking',
        title: 'In-App Alerts Active',
        body:
          perm === 'denied'
            ? 'Browser notifications are blocked in site permissions. Alerts will display inside the page.'
            : 'Native browser push is unavailable in this preview frame. Alerts remain active in-page.',
        recipient: 'Current Browser Session',
        channels: ['web'],
      });
    }
  }

  function handleUpdateSettings(patch: Partial<SiteSettings>): Promise<boolean> {
    const prev = settingsRef.current;
    const next: SiteSettings = {
      ...INITIAL_SITE_SETTINGS,
      ...prev,
      ...patch,
      offerToggles: {
        ...INITIAL_SITE_SETTINGS.offerToggles,
        ...(prev?.offerToggles ?? {}),
        ...(patch.offerToggles ?? {}),
      },
      socialLinks: {
        ...INITIAL_SITE_SETTINGS.socialLinks,
        ...(prev?.socialLinks ?? {}),
        ...(patch.socialLinks ?? {}),
      },
    };
    settingsRef.current = next;
    setSettingsState(next);
    if (typeof patch.studentDiscountEnabled === 'boolean') {
      setPromoActive(patch.studentDiscountEnabled);
    } else if (typeof patch.autoApplyStudentDiscount === 'boolean') {
      setPromoActive(patch.autoApplyStudentDiscount);
    }
    return persistCollection('settings', next);
  }

  function handleTogglePromo(active: boolean) {
    setPromoActive(active);
    if (staffToken) {
      void fetch(getApiUrl('/api/admin/promo'), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ promoLive: active }),
      }).then((res) => {
        if (res.status === 401) handleStaffUnauthorized();
      });
    }
  }

  function handleCompleteBooking(booking: BookingRecord) {
    // POST /api/checkout already saved the booking, student, and financial record into SQLite.
    if (staffToken) {
      void refreshWorkspace(staffToken);
    }

    if (settings.autoBookingPush) {
      const rule = notificationRules.find((r) => r.category === 'booking' && r.enabled);
      const body = rule
        ? interpolateTemplate(rule.template, {
            package: booking.packageLabel,
            postcode: booking.postcode,
          })
        : `Reserved: ${booking.packageLabel} for ${booking.postcode}.`;
      emitPush({
        category: 'booking',
        title: `Booking Saved — ${booking.studentName}`,
        body,
        recipient: `${booking.studentName} (${booking.postcode})`,
        channels: rule?.channels,
      });
    }

    const termsUrl = `${window.location.origin}/?policy=terms`;
    emitPush({
      category: 'booking',
      title: `Terms & Conditions Link Ready — ${booking.studentName}`,
      body: `Share Terms link with ${booking.email}: ${termsUrl} (24hr cancellation & 14-day unused refund policy — call or msg on ${settings.phoneNumber} direct or on WhatsApp).`,
      recipient: `${booking.studentName} (${booking.email})`,
      channels: ['web', 'ios', 'android'],
    });
    trackAnalyticsEvent('purchase', {
      transaction_id: booking.id,
      value: booking.totalAmount,
      currency: 'GBP',
      item_name: booking.packageLabel,
    });
  }

  async function handleUpdateBookingStatus(
    id: string,
    status: 'pending' | 'confirmed' | 'cancelled' | 'completed'
  ): Promise<{ sent?: boolean; message?: string } | void> {
    if (!staffToken) return;
    const res = await fetch(getApiUrl(`/api/admin/bookings/${encodeURIComponent(id)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.status === 401) {
      handleStaffUnauthorized();
      return;
    }
    if (res.ok) {
      const payload = (await res.json().catch(() => ({}))) as {
        bankDetailsEmail?: { sent?: boolean; message?: string } | null;
      };
      await refreshWorkspace(staffToken);
      if (payload.bankDetailsEmail?.message) {
        return {
          sent: Boolean(payload.bankDetailsEmail.sent),
          message: payload.bankDetailsEmail.message,
        };
      }
    }
  }

  async function handleSendBankDetails(
    id: string
  ): Promise<{ sent?: boolean; message?: string } | void> {
    if (!staffToken) return;
    const res = await fetch(
      getApiUrl(`/api/admin/bookings/${encodeURIComponent(id)}/send-bank-details`),
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${staffToken}` },
      }
    );
    if (res.status === 401) {
      handleStaffUnauthorized();
      return;
    }
    const payload = (await res.json().catch(() => ({}))) as {
      error?: string;
      bankDetailsEmail?: { sent?: boolean; message?: string } | null;
    };
    if (res.ok && payload.bankDetailsEmail?.message) {
      return {
        sent: Boolean(payload.bankDetailsEmail.sent),
        message: payload.bankDetailsEmail.message,
      };
    }
    return {
      sent: false,
      message: payload.error || 'Could not send bank details email right now.',
    };
  }

  async function handleVerifyBookingStudent(id: string) {
    if (!staffToken) return;
    const res = await fetch(getApiUrl(`/api/admin/bookings/${encodeURIComponent(id)}/verify-student`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    if (res.status === 401) {
      handleStaffUnauthorized();
      return;
    }
    if (res.ok) {
      await refreshWorkspace(staffToken);
    }
  }

  function handleDispatchAlert(lesson: LessonSlot, student: Student, instructor: Instructor) {
    const rule = notificationRules.find((r) => r.category === 'dispatch');
    const body = rule
      ? interpolateTemplate(rule.template, {
          instructor: instructor.name,
          vehicle: instructor.vehicle,
          reg: instructor.vehicleReg,
          pickup: lesson.pickupAddress,
        })
      : `${instructor.name} is en route in ${instructor.vehicle} (${instructor.vehicleReg}).`;

    setLessons((prev) =>
      prev.map((l) => (l.id === lesson.id ? { ...l, status: 'En Route', dispatchSent: true } : l))
    );
    emitPush({
      category: 'dispatch',
      title: `Instructor En Route — ${student.name}`,
      body,
      recipient: `${student.name} (${lesson.postcode})`,
      channels: rule?.channels,
    });
  }

  function handleRecordStudentPayment(opts: {
    studentId: string;
    instructorId: string;
    amount: number;
    hours: number;
    date: string;
    time: string;
    description: string;
    status: 'Paid' | 'Outstanding';
  }) {
    const stu = students.find((s) => s.id === opts.studentId);
    const inst = instructors.find((i) => i.id === (opts.instructorId || stu?.instructorId));
    const year = opts.date.slice(0, 4) || String(new Date().getFullYear());

    setFinances((prev) => [
      {
        id: `fin-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: opts.date,
        time: opts.time,
        instructorId: inst?.id || opts.instructorId,
        instructorName: inst?.name || settings.leadInstructorName,
        studentId: stu?.id || opts.studentId,
        studentName: stu?.name || 'Learner',
        hours: opts.hours > 0 ? opts.hours : undefined,
        description: opts.description,
        category: 'Lesson Income',
        type: 'Income',
        amount: Number(opts.amount.toFixed(2)),
        status: opts.status,
        reference: `INV-${year}-${Date.now().toString().slice(-4)}`,
      },
      ...prev,
    ]);

    if (stu && opts.status === 'Paid') {
      const currentPaid = getStudentBilling(stu).amountPaid;
      const nextPaid = Number((currentPaid + opts.amount).toFixed(2));
      setStudents((prev) =>
        prev.map((s) =>
          s.id === stu.id
            ? {
                ...s,
                hourlyRate: getStudentBilling(s).rate,
                amountPaid: nextPaid,
              }
            : s
        )
      );
      const updatedBilling = getStudentBilling({ ...stu, amountPaid: nextPaid });
      emitPush({
        category: 'booking',
        title: `Payment Recorded — ${stu.name} (£${opts.amount.toFixed(2)})`,
        body:
          updatedBilling.outstandingBalance > 0
            ? `Logged under ${inst?.name || 'instructor'} (${opts.date} ${opts.time}). Remaining balance: £${updatedBilling.outstandingBalance.toFixed(2)}.`
            : `Logged under ${inst?.name || 'instructor'} (${opts.date} ${opts.time}). Balance now fully matched with ${stu.hoursBooked}h booked.`,
        recipient: stu.name,
        channels: ['web', 'ios', 'android'],
      });
    }
  }

  function handleSendPaymentReminder(student: Student) {
    const billing = getStudentBilling(student);
    const stamp = new Date().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    setStudents((prev) =>
      prev.map((s) => (s.id === student.id ? { ...s, lastPaymentReminderAt: stamp } : s))
    );
    emitPush({
      category: 'booking',
      title: `Payment Reminder — ${student.name}`,
      body:
        billing.unpaidCompletedHours > 0
          ? `Hi ${student.name}, ${billing.unpaidCompletedHours}h driven exceed paid hours (${billing.paidHours}h paid / ${student.hoursBooked}h booked). Outstanding balance: £${billing.outstandingBalance.toFixed(2)}. Please pay before your next lesson or call ${settings.phoneNumber}.`
          : `Hi ${student.name}, friendly reminder from IGNITE DRIVING ACADEMY: £${billing.amountPaid.toFixed(2)} paid toward ${student.hoursBooked}h booked (£${billing.expectedTotal.toFixed(2)} total). Outstanding balance: £${billing.outstandingBalance.toFixed(2)}. Call ${settings.phoneNumber}.`,
      recipient: `${student.name} (${student.phone})`,
      channels: ['web', 'ios', 'android'],
    });
  }

  function handleSendSkillsFeedback(student: Student, message: string, masteryPct: number) {
    emitPush({
      category: 'lesson',
      title: `DVSA 27-Skills Progress (${masteryPct}%) — ${student.name}`,
      body: message.slice(0, 220),
      recipient: `${student.name} (${student.phone})`,
      channels: ['web', 'ios', 'android'],
    });
  }

  function handleSendDvlaReminder(cand: DvlaCandidate) {
    const rule = notificationRules.find((r) => r.category === 'dvla');
    const body = rule
      ? interpolateTemplate(rule.template, {
          student: cand.studentName,
          centre: cand.testCentre,
          testDate: cand.practicalDate,
        })
      : `Reminder: ${cand.studentName}, practical exam at ${cand.testCentre} on ${cand.practicalDate}.`;

    setDvlaCandidates((prev) =>
      prev.map((c) => (c.id === cand.id ? { ...c, reminderSent: true } : c))
    );
    emitPush({
      category: 'dvla',
      title: `DVLA Test Reminder — ${cand.studentName}`,
      body,
      recipient: `${cand.studentName} (${cand.provisionalNumber})`,
      channels: rule?.channels,
    });
  }

  function handleApplyLessonRecap(
    lessonId: string,
    studentId: string,
    recapText: string,
    readinessDelta: number
  ) {
    setLessons((prev) =>
      prev.map((l) => (l.id === lessonId ? { ...l, lastRecap: recapText, status: 'Completed' } : l))
    );
    const target = students.find((s) => s.id === studentId);
    const nextReady = Math.min(100, (target?.readinessScore ?? 60) + readinessDelta);
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              readinessScore: nextReady,
              syllabusProgress: Math.min(100, s.syllabusProgress + Math.max(2, readinessDelta)),
              status: nextReady >= 82 ? 'Test Ready' : s.status,
            }
          : s
      )
    );
    if (target && settings.autoBookingPush) {
      emitPush({
        category: 'lesson',
        title: `Lesson Recap Ready — ${target.name}`,
        body: `Readiness updated to ${nextReady}% (+${readinessDelta}%). ${recapText.slice(0, 120)}`,
        recipient: target.name,
        channels: ['web', 'ios', 'android'],
      });
    }
  }

  function handleSendTestPush(rule: NotificationRule) {
    const body = interpolateTemplate(rule.template, {
      student: 'Amelia Thornton',
      instructor: 'Hannah Patel',
      duration: '2',
      time: '09:00',
      pickup: '48 Earlsdon Street, Coventry',
      topic: 'Coventry Ring Road exits',
      vehicle: 'Ford Focus ST-Line',
      reg: 'BD23 IGN',
      centre: 'Coventry DTC (Bayton Road)',
      testDate: '2026-12-19',
      package: '10-Hour Lesson Block',
      postcode: 'CV5 6EJ',
    });
    emitPush({
      category: rule.category,
      title: `Test: ${rule.name}`,
      body,
      recipient: 'Preview Subscriber',
      channels: rule.channels,
    });
  }

  function handleScanDueAlerts(): number {
    let count = 0;
    const lessonRule = notificationRules.find((r) => r.category === 'lesson' && r.enabled);
    if (lessonRule) {
      const nextScheduled = lessons.find((l) => l.status === 'Scheduled' && !l.dispatchSent);
      if (nextScheduled) {
        const stu = students.find((s) => s.id === nextScheduled.studentId);
        const inst = instructors.find((i) => i.id === nextScheduled.instructorId);
        if (stu && inst) {
          emitPush({
            category: 'lesson',
            title: `Upcoming Lesson — ${stu.name} (${nextScheduled.time})`,
            body: interpolateTemplate(lessonRule.template, {
              duration: String(nextScheduled.durationHours),
              instructor: inst.name,
              time: nextScheduled.time,
              pickup: nextScheduled.pickupAddress,
              topic: nextScheduled.focusTopic,
            }),
            recipient: `${stu.name} (${nextScheduled.postcode})`,
            channels: lessonRule.channels,
          });
          count += 1;
        }
      }
    }

    const dvlaRule = notificationRules.find((r) => r.category === 'dvla' && r.enabled);
    if (dvlaRule) {
      const pendingCand = dvlaCandidates.find(
        (c) => !c.reminderSent && c.theoryStatus === 'Passed'
      );
      if (pendingCand) {
        handleSendDvlaReminder(pendingCand);
        count += 1;
      }
    }
    return count;
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const requiresOwnerPin = activeView === 'operations' || activeView === 'diary' || activeView === 'admin';
  const effectiveView: WorkspaceView = requiresOwnerPin && !staffUnlocked ? 'public' : activeView;

  return (
    <PortalErrorBoundary portalName="Ignite Driving Academy Portal">
      {effectiveView === 'public' && checkoutBanner && (
        <div
          className={`px-4 py-3 text-center text-xs sm:text-sm font-medium border-b ${
            checkoutBanner.type === 'success'
              ? 'bg-emerald-50 text-emerald-950 border-emerald-200'
              : 'bg-amber-50 text-amber-950 border-amber-200'
          }`}
        >
          <span>
            {checkoutBanner.type === 'success'
              ? `Payment received for booking ${checkoutBanner.bookingId}. Our Coventry instructor team will confirm your pickup slot shortly.`
              : `Checkout cancelled for booking ${checkoutBanner.bookingId}. Your reservation stays pending until payment is completed.`}{' '}
          </span>
          <button
            type="button"
            onClick={() => setCheckoutBanner(null)}
            className="underline font-semibold ml-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeProgressToken ? null : effectiveView === 'public' && isNotFoundRoute ? (
        <NotFoundPage
          settings={settings}
          onGoHome={() => {
            window.history.replaceState({}, '', '/');
            setIsNotFoundRoute(false);
          }}
          onOpenBooking={() => {
            window.history.replaceState({}, '', '/');
            setIsNotFoundRoute(false);
            setCheckoutState({
              open: true,
              packageId: 'block10',
              postcode: 'CV1',
              transmission: 'Manual',
              promoApplied: false,
            });
          }}
        />
      ) : effectiveView === 'public' && settings.maintenanceMode === true && !staffUnlocked ? (
        <MaintenanceScreen settings={settings} />
      ) : effectiveView === 'public' && (
        <>
          {settings.maintenanceMode === true && staffUnlocked && (
            <div className="bg-[#F2C144] text-[#061133] px-4 py-2.5 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-center gap-3 border-b border-[#d4a52b]">
              <span>
                Coming Soon / Maintenance Mode is <strong>ON</strong> — public visitors see the Coming Soon screen.
              </span>
              <button
                type="button"
                onClick={() => handleUpdateSettings({ maintenanceMode: false })}
                className="px-3 py-1 rounded-lg bg-[#061133] text-white hover:bg-[#102568] transition-colors"
              >
                Go Live Now
              </button>
            </div>
          )}
          <PublicWebsite
          settings={settings}
          instructors={instructors}
          reviews={reviews}
          reviewScreenshots={reviewScreenshots}
          passPosts={passPosts}
          promoActive={promoActive}
          onTogglePromo={handleTogglePromo}
          staffUnlocked={staffUnlocked}
          onOpenReviewsAdmin={() => {
            if (!staffUnlocked) return;
            setAdminTab('reviews');
            navigateTo('admin');
          }}
          onOpenGalleryAdmin={() => {
            if (!staffUnlocked) return;
            setAdminTab('gallery');
            navigateTo('admin');
          }}
          onOpenCheckout={(opts) => {
            trackAnalyticsEvent('begin_checkout', { package_id: opts.packageId, transmission: opts.transmission });
            setCheckoutState({ open: true, ...opts });
          }}
          onOpenConcierge={() => {
            trackAnalyticsEvent('open_ai_concierge');
            setConciergeOpen(true);
          }}
          onApplyOgFromAi={(ogTitle, ogDescription) => {
            if (!staffUnlocked) return;
            handleUpdateSettings({
              ogTitle,
              ogDescription,
              seoTitle: ogTitle,
              seoDescription: ogDescription,
            });
          }}
          pushPermission={pushPermission}
          onEnableWebPush={handleEnableWebPush}
          onOpenLegalDoc={(doc) => {
            trackAnalyticsEvent('view_legal_policy', { policy: doc });
            setLegalDocOpen(doc);
          }}
          onOpenCustomerPortal={() => navigateTo('book')}
          activeGuideSlug={activeGuideSlug}
          onSelectGuide={(slug) => {
            setActiveGuideSlug(slug);
            const url = new URL(window.location.href);
            if (slug) {
              url.searchParams.set('guide', slug);
              trackAnalyticsEvent('read_driving_guide', { guide_slug: slug });
            } else {
              url.searchParams.delete('guide');
            }
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
          }}
        />
        </>
      )}

      {activeProgressToken && (
        <PupilProgressView
          token={activeProgressToken}
          settings={settings}
          onNavigatePublic={() => {
            setActiveProgressToken(null);
            window.history.replaceState({}, '', '/');
            navigateTo('public');
          }}
        />
      )}

      {!activeProgressToken && effectiveView === 'book' && (
        <CustomerBookingPortal
          settings={settings}
          onNavigatePublic={() => navigateTo('public')}
          onOpenCheckout={(opts) => {
            trackAnalyticsEvent('begin_checkout', { package_id: opts.packageId, transmission: opts.transmission });
            setCheckoutState({ open: true, ...opts });
          }}
          onOpenLegalDoc={(doc) => {
            trackAnalyticsEvent('view_legal_policy', { policy: doc });
            setLegalDocOpen(doc);
          }}
        />
      )}

      {!activeProgressToken && effectiveView === 'staff' && (
        <InstructorStaffPortal
          settings={settings}
          onNavigatePublic={() => navigateTo('public')}
        />
      )}

      {effectiveView === 'staging' && (
        <StagingReviewPortal onNavigatePublic={() => navigateTo('public')} />
      )}

      {effectiveView === 'operations' && (
        <OperationsDashboard
          activeTab={opsTab}
          onChangeTab={setOpsTab}
          onNavigate={navigateTo}
          onLockStaff={handleLockStaff}
          unreadCount={unreadCount}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          students={students}
          onAddStudent={(s) => {
            setStudents((prev) => [{ id: `stu-${Date.now()}`, ...s }, ...prev]);
            const termsUrl = `${window.location.origin}/?policy=terms`;
            emitPush({
              category: 'booking',
              title: `Terms & Conditions Link Ready — ${s.name}`,
              body: `Send Terms link to ${s.email} / ${s.phone}: ${termsUrl} (24hr cancellation — call or msg on ${settings.phoneNumber} direct or on WhatsApp; full duration charged if unable to notify).`,
              recipient: `${s.name} (${s.phone})`,
              channels: ['web', 'ios', 'android'],
            });
          }}
          onUpdateStudent={(id, patch) =>
            setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
          }
          onRecordStudentPayment={handleRecordStudentPayment}
          onSendPaymentReminder={handleSendPaymentReminder}
          onSendSkillsFeedback={handleSendSkillsFeedback}
          onBalanceMismatchAlert={(student, outstanding, unpaidHours) =>
            emitPush({
              category: 'booking',
              title: `Outstanding Balance Alert — ${student.name}`,
              body: `${student.name} now has ${unpaidHours > 0 ? `${unpaidHours}h unpaid driven and ` : ''}£${outstanding.toFixed(2)} outstanding against ${student.hoursBooked}h booked.`,
              recipient: 'Academy Operator',
              channels: ['web', 'ios', 'android'],
            })
          }
          instructors={instructors}
          onUpdateInstructor={(id, patch) =>
            setInstructors((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)))
          }
          finances={finances}
          onAddFinance={(f) => setFinances((prev) => [{ id: `fin-${Date.now()}`, ...f }, ...prev])}
          onToggleFinanceStatus={(id) =>
            setFinances((prev) =>
              prev.map((f) =>
                f.id === id ? { ...f, status: f.status === 'Paid' ? 'Outstanding' : 'Paid' } : f
              )
            )
          }
          dvlaCandidates={dvlaCandidates}
          onAddDvlaCandidate={(c) =>
            setDvlaCandidates((prev) => [{ id: `dvla-${Date.now()}`, ...c }, ...prev])
          }
          onUpdateDvlaCandidate={(id, patch) =>
            setDvlaCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
          }
          onSendDvlaReminder={handleSendDvlaReminder}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          lessons={lessons}
          pushPermission={pushPermission}
          onEnableWebPush={handleEnableWebPush}
          notificationRules={notificationRules}
          onUpdateRule={(id, patch) =>
            setNotificationRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
          }
          devices={devices}
          onToggleDevice={(id) =>
            setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d)))
          }
          notifications={notifications}
          onSendTestPush={handleSendTestPush}
          onScanDueAlerts={handleScanDueAlerts}
          serverBookings={serverBookings}
          onUpdateBookingStatus={handleUpdateBookingStatus}
          onSendBankDetails={handleSendBankDetails}
          onVerifyBookingStudent={handleVerifyBookingStudent}
          onRefreshWorkspace={() => refreshWorkspace(staffToken)}
        />
      )}

      {effectiveView === 'diary' && (
        <InstructorDiary
          onNavigate={navigateTo}
          onLockStaff={handleLockStaff}
          unreadCount={unreadCount}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          instructors={instructors}
          students={students}
          lessons={lessons}
          onAddLesson={(l) =>
            setLessons((prev) => [
              ...prev,
              'id' in l && typeof l.id === 'string' && l.id
                ? (l as LessonSlot)
                : { id: `les-${Date.now()}`, ...l },
            ])
          }
          onUpdateLesson={(id, patch) =>
            setLessons((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
          }
          onDeleteLesson={(id) =>
            setLessons((prev) => prev.filter((l) => l.id !== id))
          }
          onDispatchAlert={handleDispatchAlert}
          onApplyLessonRecap={handleApplyLessonRecap}
          staffToken={staffToken}
          onAuthExpired={() => handleStaffUnauthorized()}
        />
      )}

      {effectiveView === 'admin' && (
        <AdminSecurityCenter
          initialTab={adminTab}
          onNavigate={navigateTo}
          onLockStaff={handleLockStaff}
          onAuthExpired={() => handleStaffUnauthorized()}
          staffToken={staffToken}
          staffPinMode={staffPinMode}
          unreadCount={unreadCount}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onResetSettings={() => {
            setSettings(INITIAL_SITE_SETTINGS);
            setPromoActive(INITIAL_SITE_SETTINGS.autoApplyStudentDiscount);
          }}
          instructors={instructors}
          onUpdateInstructors={(next) => setInstructorsState(next)}
          students={students}
          lessons={lessons}
          finances={finances}
          onAddFinance={(entry) =>
            setFinancesState((prev) => [entry, ...prev.filter((item) => item.id !== entry.id)])
          }
          checklist={checklist}
          onToggleChecklist={(id) =>
            setChecklist((prev) =>
              prev.map((c) => (c.id === id ? { ...c, checked: !c.checked } : c))
            )
          }
          reviews={reviews}
          onAddReviews={(items) =>
            setReviews((prev) => mergeDeduplicatedReviews(prev, items).merged)
          }
          onSyncedGoogleProfile={({ reviews: syncedReviews, settings: syncedSettings }) => {
            setReviews(syncedReviews);
            setSettings((prev) => ({ ...prev, ...syncedSettings }));
          }}
          onDeleteReview={(id) => setReviews((prev) => prev.filter((r) => r.id !== id))}
          reviewScreenshots={reviewScreenshots}
          onAddReviewScreenshots={(items) => setReviewScreenshots((prev) => [...items, ...prev])}
          onDeleteReviewScreenshot={(id) =>
            setReviewScreenshots((prev) => prev.filter((s) => s.id !== id))
          }
          passPosts={passPosts}
          onAddPassPost={(post) =>
            setStoredPassPosts((prev) =>
              sortPassPostsInSequence([
                ...mergeSeededPassPosts(prev, INITIAL_PASS_POSTS, deletedPassIds),
                post,
              ])
            )
          }
          onMarkPassPlatformShared={(postId: string, platform: SocialPlatformId) =>
            setStoredPassPosts((prev) =>
              sortPassPostsInSequence(
                mergeSeededPassPosts(prev, INITIAL_PASS_POSTS, deletedPassIds).map((p) =>
                  p.id === postId && !p.sharedPlatforms.includes(platform)
                    ? { ...p, sharedPlatforms: [...p.sharedPlatforms, platform] }
                    : p
                )
              )
            )
          }
          onDeletePassPost={(post) => {
            if (!deletedPassIds.includes(post.id)) {
              setDeletedPassIds((prev) => [...prev, post.id]);
            }
            setStoredPassPosts((prev) => prev.filter((p) => p.id !== post.id));
            if (!post.mediaKey.startsWith('seed-pass-')) {
              void deletePassMedia(post.mediaKey);
            }
          }}
        />
      )}

      <PinUnlockModal
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        onUnlocked={(token, mode) => {
          setStaffToken(token);
          setStaffPinMode(mode);
          setPinModalOpen(false);
          setActiveView(pendingView === 'public' ? 'operations' : pendingView);
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
      />

      <CheckoutModal
        open={checkoutState.open}
        onClose={() => setCheckoutState((prev) => ({ ...prev, open: false }))}
        initialPackageId={checkoutState.packageId}
        initialPostcode={checkoutState.postcode}
        initialTransmission={checkoutState.transmission}
        initialPromoApplied={checkoutState.promoApplied}
        initialLessonDate={checkoutState.lessonDate}
        initialLessonTime={checkoutState.lessonTime}
        initialPickupAddress={checkoutState.pickupAddress}
        initialInstructorId={checkoutState.instructorId}
        settings={settings}
        onCompleteBooking={handleCompleteBooking}
        onOpenLegalDoc={(doc) => setLegalDocOpen(doc)}
      />

      <LegalDocumentsModal
        open={legalDocOpen !== null}
        activeDoc={legalDocOpen ?? 'terms'}
        onChangeDoc={(doc) => setLegalDocOpen(doc)}
        onClose={() => setLegalDocOpen(null)}
        settings={settings}
        cookieConsent={cookieConsent}
        onSaveCookieConsent={(choice) => setCookieConsent(choice)}
      />

      <CookieConsentBanner
        visible={!activeProgressToken && effectiveView === 'public' && cookieConsent === null}
        onAcceptAll={() => setCookieConsent('all')}
        onEssentialOnly={() => setCookieConsent('essential')}
        onOpenPolicy={(doc) => setLegalDocOpen(doc)}
      />

      <AiConciergeDrawer
        open={conciergeOpen}
        hidden={checkoutState.open}
        onOpen={() => setConciergeOpen(true)}
        onClose={() => setConciergeOpen(false)}
        settings={settings}
      />

      <NotificationCenter
        drawerOpen={staffUnlocked && notifDrawerOpen}
        onCloseDrawer={() => setNotifDrawerOpen(false)}
        notifications={notifications}
        toasts={toasts}
        onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onMarkRead={(id) =>
          setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
        }
        onOpenSettings={() => {
          if (!staffUnlocked) return;
          setOpsTab('notifications');
          navigateTo('operations');
        }}
      />
    </PortalErrorBoundary>
  );
}
