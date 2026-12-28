import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CalendarClock,
  Camera,
  Check,
  Copy,
  ExternalLink,
  FileUp,
  Globe,
  Landmark,
  Layers,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  FinancialEntry,
  GoogleReviewItem,
  Instructor,
  LessonSlot,
  OfferToggles,
  PassMediaPost,
  PaymentReminderRecord,
  ReviewScreenshotItem,
  SecurityChecklistItem,
  SiteSettings,
  SocialPlatformId,
  Student,
  WorkspaceView,
} from '../types';
import { ACADEMY_ASSETS } from '../lib/assets';
import { isValidGaId } from '../lib/analytics';
import { savePassMedia } from '../lib/mediaDb';
import { mergeDeduplicatedReviews, parseGoogleReviewsImport } from '../lib/reviewsParser';
import { escapeCsvCell, sanitizeInput, sanitizeUrl } from '../lib/sanitize';
import { DEFAULT_PASS_HASHTAGS, generatePassCaption } from '../lib/socialShare';
import { SafeImage } from './SafeImage';
import { PhotoRebrander } from './PhotoRebrander';
import { SocialPassPublisher } from './SocialPassPublisher';
import { BackendSecurityPanel } from './BackendSecurityPanel';
import { EnterpriseGovPanel } from './EnterpriseGovPanel';
import { InstructorEnterpriseDashboard } from './InstructorEnterpriseDashboard';
import { SmartSchedulingPanel } from './SmartSchedulingPanel';
import { AvailabilityRulesPanel } from './AvailabilityRulesPanel';
import { AcademyModeControlsPanel } from './AcademyModeControlsPanel';
import { BankTransfersPaymentsPanel } from './BankTransfersPaymentsPanel';
import { WorkspaceShell } from './WorkspaceShell';
import { getApiUrl } from '../lib/portalConfig';
import { DEFAULT_BANK_REFERENCE_INSTRUCTIONS, formatUkSortCode } from './BankTransferDetailsBox';
import { DEFAULT_PRICING_OVERRIDES } from '../data/seedData';
import type { LessonPackageId } from '../types';

export type AdminTab =
  | 'editor'
  | 'academy'
  | 'payments'
  | 'scheduling'
  | 'instructors'
  | 'gallery'
  | 'reviews'
  | 'security'
  | 'governance';

interface AdminSecurityCenterProps {
  initialTab?: AdminTab;
  onNavigate: (view: WorkspaceView) => void;
  onLockStaff: () => void;
  onAuthExpired?: () => void;
  staffToken: string | null;
  staffPinMode: 'env' | 'claimed';
  unreadCount: number;
  onOpenNotifications: () => void;
  settings: SiteSettings;
  onUpdateSettings: (patch: Partial<SiteSettings>) => Promise<boolean> | void;
  onResetSettings: () => void;
  instructors: Instructor[];
  onUpdateInstructors: (next: Instructor[]) => void;
  students: Student[];
  lessons: LessonSlot[];
  finances: FinancialEntry[];
  onAddFinance: (entry: FinancialEntry) => void;
  checklist: SecurityChecklistItem[];
  onToggleChecklist: (id: string) => void;
  reviews: GoogleReviewItem[];
  onAddReviews: (items: GoogleReviewItem[]) => void;
  onSyncedGoogleProfile?: (payload: { reviews: GoogleReviewItem[]; settings: SiteSettings }) => void;
  onDeleteReview: (id: string) => void;
  reviewScreenshots: ReviewScreenshotItem[];
  onAddReviewScreenshots: (items: ReviewScreenshotItem[]) => void;
  onDeleteReviewScreenshot: (id: string) => void;
  passPosts: PassMediaPost[];
  onAddPassPost: (post: PassMediaPost) => void;
  onMarkPassPlatformShared: (postId: string, platform: SocialPlatformId) => void;
  onDeletePassPost: (post: PassMediaPost) => void;
}

const HOSTINGER_HTACCESS = `<IfModule mod_headers.c>
  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(self), payment=()"
  Header always set Content-Security-Policy "default-src 'self'; frame-src 'self' https://maps.google.com https://www.google.com https://www.openstreetmap.org; img-src 'self' https: data: blob:; media-src 'self' https: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self' https://www.googletagmanager.com; connect-src 'self' https://www.ignitedrivingacademy.com https://www.google-analytics.com https://region1.google-analytics.com;"
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/css application/javascript application/json image/svg+xml
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType image/png "access plus 6 months"
  ExpiresByType image/jpeg "access plus 6 months"
  ExpiresByType image/gif "access plus 6 months"
</IfModule>

RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]`;

interface SecurityAuditResponse {
  checkedAt: string;
  runtimeChecks: Array<{
    id: string;
    label: string;
    status: 'pass' | 'warn';
    detail: string;
  }>;
  sslScan: {
    attempted: boolean;
    targetUrl: string;
    host?: string;
    ok: boolean;
    authorized?: boolean;
    protocol?: string | null;
    issuer?: string;
    subject?: string;
    validFrom?: string;
    validTo?: string;
    daysRemaining?: number | null;
    httpStatus?: number | null;
    headers?: {
      strictTransportSecurity: boolean;
      contentSecurityPolicy: boolean;
      xContentTypeOptions: boolean;
      referrerPolicy: boolean;
      permissionsPolicy: boolean;
    };
    error?: string;
  };
}

export function AdminSecurityCenter({
  initialTab = 'editor',
  onNavigate,
  onLockStaff,
  onAuthExpired,
  staffToken,
  staffPinMode,
  unreadCount,
  onOpenNotifications,
  settings,
  onUpdateSettings,
  onResetSettings,
  instructors,
  onUpdateInstructors,
  students,
  lessons,
  finances,
  onAddFinance,
  checklist,
  onToggleChecklist,
  reviews,
  onAddReviews,
  onSyncedGoogleProfile,
  onDeleteReview,
  reviewScreenshots,
  onAddReviewScreenshots,
  onDeleteReviewScreenshot,
  passPosts,
  onAddPassPost,
  onMarkPassPlatformShared,
  onDeletePassPost,
}: AdminSecurityCenterProps) {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [sampleInput, setSampleInput] = useState('<script>alert("xss")</script>=CMD|calc');
  const [copiedHtaccess, setCopiedHtaccess] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Manual Bank Transfer Details & Business Contact Email local draft state
  const [businessEmailDraft, setBusinessEmailDraft] = useState(
    settings.businessEmail ?? 'ignitedrivingacademyy@gmail.com'
  );
  const [bankAccountNameDraft, setBankAccountNameDraft] = useState(settings.bankAccountName ?? '');
  const [bankSortCodeDraft, setBankSortCodeDraft] = useState(settings.bankSortCode ?? '');
  const [bankAccountNumberDraft, setBankAccountNumberDraft] = useState(settings.bankAccountNumber ?? '');
  const [bankRefHintDraft, setBankRefHintDraft] = useState(
    settings.bankReferenceHint ?? DEFAULT_BANK_REFERENCE_INSTRUCTIONS
  );
  const [bankSavedNotice, setBankSavedNotice] = useState(false);
  const [bankSaveError, setBankSaveError] = useState<string | null>(null);
  const [bankSaving, setBankSaving] = useState(false);

  useEffect(() => {
    setBusinessEmailDraft(settings.businessEmail ?? 'ignitedrivingacademyy@gmail.com');
    setBankAccountNameDraft(settings.bankAccountName ?? '');
    setBankSortCodeDraft(settings.bankSortCode ?? '');
    setBankAccountNumberDraft(settings.bankAccountNumber ?? '');
    setBankRefHintDraft(settings.bankReferenceHint ?? DEFAULT_BANK_REFERENCE_INSTRUCTIONS);
  }, [
    settings.businessEmail,
    settings.bankAccountName,
    settings.bankSortCode,
    settings.bankAccountNumber,
    settings.bankReferenceHint,
  ]);

  // Editable Manual Lessons & Intensive Courses pricing draft state
  const [priceDrafts, setPriceDrafts] = useState<Partial<Record<LessonPackageId, number>>>(() => ({
    ...DEFAULT_PRICING_OVERRIDES,
    ...(settings.pricingOverrides ?? {}),
  }));
  const [pricesSavedNotice, setPricesSavedNotice] = useState(false);
  const [pricesSaveError, setPricesSaveError] = useState<string | null>(null);
  const [pricesSaving, setPricesSaving] = useState(false);

  useEffect(() => {
    setPriceDrafts({
      ...DEFAULT_PRICING_OVERRIDES,
      ...(settings.pricingOverrides ?? {}),
    });
  }, [settings.pricingOverrides]);

  // Single review form, multi-row batch builder & bulk import state
  const [reviewerName, setReviewerName] = useState('');
  const [reviewDate, setReviewDate] = useState('2026');
  const [reviewCentre, setReviewCentre] = useState('Coventry DTC (Bayton Road)');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewReply, setReviewReply] = useState('');
  const [reviewPhoto, setReviewPhoto] = useState<string | undefined>(undefined);
  const [batchRows, setBatchRows] = useState<
    Array<{
      id: string;
      reviewerName: string;
      dateLabel: string;
      testCentre: string;
      comment: string;
      instructorReply: string;
    }>
  >([
    {
      id: 'row-1',
      reviewerName: '',
      dateLabel: '2026',
      testCentre: 'Coventry DTC (Bayton Road)',
      comment: '',
      instructorReply: '',
    },
    {
      id: 'row-2',
      reviewerName: '',
      dateLabel: '2026',
      testCentre: 'Coventry DTC (Bayton Road)',
      comment: '',
      instructorReply: '',
    },
  ]);
  const [bulkText, setBulkText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [gbpInput, setGbpInput] = useState(() => settings.googleReviewsUrl);
  const [gbpSyncBusy, setGbpSyncBusy] = useState(false);
  const [gbpSyncStatus, setGbpSyncStatus] = useState<{ type: 'ok' | 'info' | 'err'; text: string } | null>(null);

  // Live security & SSL validator state
  const [scanUrl, setScanUrl] = useState(() => settings.canonicalUrl.split('?')[0]);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<SecurityAuditResponse | null>(null);

  // 3-Day Payment Policy Automated Reminders state
  const [paymentReminders, setPaymentReminders] = useState<PaymentReminderRecord[]>([]);
  const [pendingBookingCount, setPendingBookingCount] = useState<number>(0);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadPaymentReminders = useCallback(async () => {
    if (!staffToken) return;
    try {
      const res = await fetch(getApiUrl('/api/admin/payment-reminders'), {
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        dispatches?: PaymentReminderRecord[];
        provisionalBookings?: unknown[];
      };
      setPaymentReminders(data.dispatches || []);
      setPendingBookingCount(data.provisionalBookings?.length ?? 0);
    } catch {
      // Non-blocking fallback
    }
  }, [staffToken, onAuthExpired]);

  useEffect(() => {
    if (staffToken && tab === 'editor') {
      void loadPaymentReminders();
    }
  }, [staffToken, tab, loadPaymentReminders]);

  async function handleRunPaymentReminders() {
    if (!staffToken) return;
    setReminderBusy(true);
    setReminderFeedback(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/payment-reminders/run'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({}),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error('Your staff session expired. Please unlock the portal again.');
      }
      const data = (await res.json().catch(() => ({}))) as {
        sentCount?: number;
        allDispatches?: PaymentReminderRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Unable to run reminder check.');
      setPaymentReminders(data.allDispatches || []);
      setReminderFeedback(
        data.sentCount
          ? `Sent ${data.sentCount} automated payment reminder(s) under the 5d / 3d deadline / 48h schedule.`
          : 'Automated check complete — no unnotified provisional bookings currently due within 5 days, 3 days, or 48 hours.'
      );
      await loadPaymentReminders();
    } catch (err) {
      setReminderFeedback(err instanceof Error ? err.message : 'Unable to run reminder check.');
    } finally {
      setReminderBusy(false);
    }
  }

  async function runSecurityAndSslScan(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!staffToken) {
      setScanError('Unlock the staff portal first.');
      return;
    }
    setScanLoading(true);
    setScanError(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/security-audit'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({
          targetUrl: scanUrl.trim(),
          gaMeasurementId: settings.gaMeasurementId || '',
        }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error('Your staff session expired. Please unlock the portal again.');
      }
      if (res.status === 404) {
        throw new Error('Live server SSL audit is only available on the local Node server, not the Supabase Edge API.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not complete security scan.');
      setScanResult(data as SecurityAuditResponse);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to run security & SSL audit.');
    } finally {
      setScanLoading(false);
    }
  }

  function toggleOffer(key: keyof OfferToggles) {
    onUpdateSettings({
      offerToggles: {
        ...settings.offerToggles,
        [key]: !settings.offerToggles[key],
      },
    });
  }

  function handleAddSingleReview(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = sanitizeInput(reviewerName, 80).trim();
    const cleanComment = sanitizeInput(reviewComment, 1200).trim();
    const cleanReply = sanitizeInput(reviewReply, 400).trim();
    if (!cleanName || !cleanComment) return;
    const candidate: GoogleReviewItem = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reviewerName: cleanName,
      rating: 5,
      dateLabel: sanitizeInput(reviewDate, 32).trim() || 'Verified Google',
      testCentre: sanitizeInput(reviewCentre, 64).trim() || 'Coventry DTC (Bayton Road)',
      comment: cleanComment,
      instructorReply: cleanReply || undefined,
      sourceLabel: 'Google Business Profile',
      photoDataUrl: reviewPhoto,
    };
    const { addedCount } = mergeDeduplicatedReviews(reviews, [candidate]);
    onAddReviews([candidate]);
    setReviewerName('');
    setReviewComment('');
    setReviewReply('');
    setReviewPhoto(undefined);
    setImportStatus(
      addedCount > 0
        ? `Added 5-star review from ${cleanName}.`
        : `${cleanName}'s review is already published in Testimonials.`
    );
  }

  function handleUpdateBatchRow(
    id: string,
    field: 'reviewerName' | 'dateLabel' | 'testCentre' | 'comment' | 'instructorReply',
    value: string
  ) {
    setBatchRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  }

  function handleAddBatchRowSlot() {
    setBatchRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        reviewerName: '',
        dateLabel: '2026',
        testCentre: reviewCentre || 'Coventry DTC (Bayton Road)',
        comment: '',
        instructorReply: '',
      },
    ]);
  }

  function handleRemoveBatchRowSlot(id: string) {
    setBatchRows((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== id) : prev));
  }

  function handleAddBatchRows(e: React.FormEvent) {
    e.preventDefault();
    const prepared: GoogleReviewItem[] = [];
    for (let idx = 0; idx < batchRows.length; idx++) {
      const row = batchRows[idx];
      const cleanName = sanitizeInput(row.reviewerName, 80).trim();
      const cleanComment = sanitizeInput(row.comment, 1200).trim();
      if (!cleanName || !cleanComment) continue;
      const cleanReply = sanitizeInput(row.instructorReply, 400).trim();
      prepared.push({
        id: `rev-batch-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        reviewerName: cleanName,
        rating: 5,
        dateLabel: sanitizeInput(row.dateLabel, 32).trim() || 'Google Review',
        testCentre: sanitizeInput(row.testCentre, 64).trim() || 'Coventry DTC (Bayton Road)',
        comment: cleanComment,
        instructorReply: cleanReply || undefined,
        sourceLabel: 'Google Business Profile',
      });
    }
    if (prepared.length === 0) {
      setImportStatus('Enter a learner name and review text in at least one row to publish multiple reviews.');
      return;
    }
    const { addedCount } = mergeDeduplicatedReviews(reviews, prepared);
    onAddReviews(prepared);
    setBatchRows([
      {
        id: `row-${Date.now()}-1`,
        reviewerName: '',
        dateLabel: '2026',
        testCentre: 'Coventry DTC (Bayton Road)',
        comment: '',
        instructorReply: '',
      },
      {
        id: `row-${Date.now()}-2`,
        reviewerName: '',
        dateLabel: '2026',
        testCentre: 'Coventry DTC (Bayton Road)',
        comment: '',
        instructorReply: '',
      },
    ]);
    setImportStatus(
      addedCount > 0
        ? `Published ${addedCount} new learner testimonial${addedCount === 1 ? '' : 's'} in one batch.`
        : 'All submitted rows already match existing published testimonials.'
    );
  }

  function importRawReviewsText(rawText: string, sourceHint?: string) {
    const parsed = parseGoogleReviewsImport(rawText, reviewCentre);
    if (parsed.length === 0) {
      setImportStatus(
        'Use Markdown headings (`## 1. Name — ★★★★★ (Date)`), pipe lines (`Name | Date | Review text`), or a JSON array.'
      );
      return;
    }
    const { addedCount } = mergeDeduplicatedReviews(reviews, parsed);
    onAddReviews(parsed);
    setBulkText('');
    const skipped = parsed.length - addedCount;
    setImportStatus(
      `${sourceHint ? `${sourceHint}: ` : ''}Parsed ${parsed.length} review${parsed.length === 1 ? '' : 's'} — added ${addedCount} new${skipped > 0 ? ` (${skipped} already published)` : ''}.`
    );
  }

  function handleBulkImport() {
    importRawReviewsText(bulkText);
  }

  function handleBulkFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importRawReviewsText(reader.result, file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleSyncGoogleBusinessProfile(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!staffToken) {
      setGbpSyncStatus({ type: 'err', text: 'Unlock the staff portal first.' });
      return;
    }
    setGbpSyncBusy(true);
    setGbpSyncStatus(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/google-reviews/sync'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ profileUrlOrPlaceId: gbpInput.trim() || settings.googleReviewsUrl }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error('Your staff session expired. Please unlock the portal again.');
      }
      if (res.status === 404) {
        throw new Error('Automated Google Business Profile sync is unavailable on this API host. Use manual or batch import below.');
      }
      const data = (await res.json().catch(() => ({}))) as {
        mode?: 'google_places_live' | 'verified_gbp_archive';
        reviews?: GoogleReviewItem[];
        settings?: SiteSettings;
        addedCount?: number;
        rating?: number;
        reviewCount?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Unable to sync Google Business Profile.');
      if (data.reviews && data.settings) {
        if (onSyncedGoogleProfile) {
          onSyncedGoogleProfile({ reviews: data.reviews, settings: data.settings });
        } else {
          onAddReviews(data.reviews);
          onUpdateSettings({
            googleRating: data.settings.googleRating,
            googleReviewCount: data.settings.googleReviewCount,
            googleReviewsUrl: data.settings.googleReviewsUrl,
          });
        }
        setGbpInput(data.settings.googleReviewsUrl);
      }
      setGbpSyncStatus({
        type: data.mode === 'google_places_live' ? 'ok' : 'info',
        text: data.message || 'Google Business Profile synced cleanly.',
      });
    } catch (err) {
      setGbpSyncStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to sync Google Business Profile.',
      });
    } finally {
      setGbpSyncBusy(false);
    }
  }

  function handleScreenshotFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const today = new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
    Promise.all(
      files.map(
        (file, idx) =>
          new Promise<ReviewScreenshotItem | null>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result !== 'string') return resolve(null);
              resolve({
                id: `shot-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
                caption: sanitizeInput(
                  file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
                  60
                ) || 'Google Review Screenshot',
                imageDataUrl: reader.result,
                uploadedAt: today,
              });
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          })
      )
    ).then((loaded) => {
      const valid = loaded.filter((x): x is ReviewScreenshotItem => Boolean(x));
      if (valid.length > 0) {
        onAddReviewScreenshots(valid);
        setImportStatus(`Uploaded ${valid.length} Google review screenshot${valid.length === 1 ? '' : 's'}.`);
      }
    });
    e.target.value = '';
  }

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    setPinMsg(null);
    if (!staffToken) {
      setPinMsg({ type: 'err', text: 'Unlock the staff portal first.' });
      return;
    }
    try {
      const res = await fetch(getApiUrl('/api/staff/change-pin'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ currentPin, newPin }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data.error === 'Unlock the staff portal first.') {
        onAuthExpired?.();
      }
      if (!res.ok) throw new Error(data.error || 'Could not update PIN.');
      setCurrentPin('');
      setNewPin('');
      setPinMsg({ type: 'ok', text: 'Staff unlock PIN updated.' });
    } catch (err) {
      setPinMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update PIN.' });
    }
  }

  const completedCount = checklist.filter((c) => c.checked).length;

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(HOSTINGER_HTACCESS);
      setCopiedHtaccess(true);
      window.setTimeout(() => setCopiedHtaccess(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  let displayHost = 'www.ignitedrivingacademy.com';
  try {
    displayHost = new URL(settings.canonicalUrl).host;
  } catch {
    // Fallback host string
  }

  return (
    <WorkspaceShell
      activeView="admin"
      breadcrumb={`Admin & Security / ${
        tab === 'editor'
          ? 'Live Website Editor'
          : tab === 'academy'
            ? 'Academy Modes & Overrides'
            : tab === 'payments'
              ? 'Bank Transfers & Stripe'
              : tab === 'scheduling'
                ? 'Smart Travel Scheduling'
                : tab === 'instructors'
                  ? 'Instructor Franchise'
                  : tab === 'gallery'
                    ? 'Pass Gallery & Social Post'
                    : tab === 'reviews'
                      ? 'Reviews & Photo Rebrander'
                      : tab === 'governance'
                        ? 'Enterprise, CMS & Backups'
                        : 'Security Hardening'
      }`}
      unreadCount={unreadCount}
      onNavigate={onNavigate}
      onLockStaff={onLockStaff}
      onOpenNotifications={onOpenNotifications}
      headerAction={
        <button
          type="button"
          onClick={() => onNavigate('public')}
          className="px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
        >
          Preview Live Site
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Admin, Website Editor &amp; Security Center
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage multi-instructor franchises, switch lesson transmissions &amp; website sections ON/OFF, edit live SEO/copy, and review Hostinger security hardening.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTab('editor')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'editor' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              Website Editor
            </button>
            <button
              type="button"
              onClick={() => setTab('academy')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'academy' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              Academy &amp; Modes
            </button>
            <button
              type="button"
              onClick={() => setTab('payments')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'payments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              Bank Transfers &amp; Stripe
            </button>
            <button
              type="button"
              onClick={() => setTab('scheduling')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'scheduling' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              Smart Scheduling
            </button>
            <button
              type="button"
              onClick={() => setTab('instructors')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'instructors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Instructors ({instructors.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('gallery')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'gallery' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Pass Gallery &amp; Social ({passPosts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('reviews')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'reviews' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Star className="w-3.5 h-3.5" aria-hidden="true" />
              Reviews &amp; Photos ({reviews.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('security')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'security' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Security ({completedCount}/{checklist.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('governance')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap ${
                tab === 'governance' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Enterprise, CMS &amp; Backups
            </button>
          </div>
        </div>

        {tab === 'editor' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <h2 className="text-base font-semibold text-slate-900">Content, Promo &amp; Meta Tags</h2>
                <button
                  type="button"
                  onClick={onResetSettings}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset defaults
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hero headline</label>
                  <input
                    type="text"
                    value={settings.heroHeadline}
                    onChange={(e) =>
                      onUpdateSettings({ heroHeadline: sanitizeInput(e.target.value, 140) })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hero subheadline</label>
                  <textarea
                    rows={3}
                    value={settings.heroSubheadline}
                    onChange={(e) =>
                      onUpdateSettings({ heroSubheadline: sanitizeInput(e.target.value, 320) })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Student promo code
                    </label>
                    <input
                      type="text"
                      value={settings.promoCode}
                      onChange={(e) =>
                        onUpdateSettings({
                          promoCode: sanitizeInput(e.target.value, 20).toUpperCase().replace(/\s+/g, ''),
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Discount (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={settings.discountPct}
                      onChange={(e) =>
                        onUpdateSettings({
                          discountPct: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Top announcement copy
                  </label>
                  <input
                    type="text"
                    value={settings.announcementText}
                    onChange={(e) =>
                      onUpdateSettings({ announcementText: sanitizeInput(e.target.value, 160) })
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {/* Transmissions & Website Sections ON/OFF Switchboard */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Lesson Transmissions &amp; Website Sections (ON / OFF)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Control Manual, Automatic, Intensive courses, and website guide blocks in one tap across Hero, Booking, Enquiries &amp; Navigation.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-[#F7F8FB]">
                    {[
                      {
                        label: 'Manual Driving Lessons',
                        hint: 'Shows Manual tuition selector across Hero, Checkout, Enquiries & Learners Portal.',
                        checked: settings.manualLessonsEnabled !== false,
                        onToggle: () =>
                          onUpdateSettings({
                            manualLessonsEnabled: settings.manualLessonsEnabled === false,
                          }),
                      },
                      {
                        label: 'Automatic Driving Lessons',
                        hint: 'Currently OFF (Manual & Intensive only). Flip ON anytime to add Automatic instructors & options.',
                        checked: settings.automaticLessonsEnabled === true,
                        onToggle: () =>
                          onUpdateSettings({
                            automaticLessonsEnabled: !settings.automaticLessonsEnabled,
                          }),
                      },
                      {
                        label: 'Intensive Crash Courses',
                        hint: 'Shows 10h, 20h, 30h & 40h Intensive Course packages, Hero selector & Checkout group.',
                        checked: settings.intensiveCoursesEnabled !== false,
                        onToggle: () =>
                          onUpdateSettings({
                            intensiveCoursesEnabled: settings.intensiveCoursesEnabled === false,
                          }),
                      },
                      {
                        label: 'Test Day Car Hire Section',
                        hint: 'Displays Test Day Car Hire (£68 / £85) section and checkout option.',
                        checked: settings.showTestDayHire !== false,
                        onToggle: () =>
                          onUpdateSettings({ showTestDayHire: settings.showTestDayHire === false }),
                      },
                      {
                        label: 'Practical Driving Test & Show Me, Tell Me Guide',
                        hint: 'Shows the 40-min test timeline, 1-of-4 manoeuvres, 1-in-3 Emergency Stop, examiner wordings & 21 Q&As.',
                        checked: settings.showPracticalTestGuide !== false,
                        onToggle: () =>
                          onUpdateSettings({
                            showPracticalTestGuide: settings.showPracticalTestGuide === false,
                          }),
                      },
                      {
                        label: "Examiner's Marking Sheet (Form DL25)",
                        hint: 'Shows the DL25 examiner marking sheet photo and fault scoring guide.',
                        checked: settings.showExaminerSheet !== false,
                        onToggle: () =>
                          onUpdateSettings({ showExaminerSheet: settings.showExaminerSheet === false }),
                      },
                      {
                        label: 'Coventry Roundabouts Aerial Guide',
                        hint: 'Displays Longford Island, Bedworth Double Mini & A444 satellite roundabout maps.',
                        checked: settings.showRoundaboutsGuide !== false,
                        onToggle: () =>
                          onUpdateSettings({
                            showRoundaboutsGuide: settings.showRoundaboutsGuide === false,
                          }),
                      },
                      {
                        label: 'Google Reviews Showcase',
                        hint: 'Shows verified 5.0★ customer reviews and independent status banner.',
                        checked: settings.showReviewsSection !== false,
                        onToggle: () =>
                          onUpdateSettings({ showReviewsSection: settings.showReviewsSection === false }),
                      },
                      {
                        label: 'DVLA Theory & Hazard Simulator',
                        hint: 'Displays interactive highway code & hazard drills on the public page.',
                        checked: settings.showTheorySimulator !== false,
                        onToggle: () =>
                          onUpdateSettings({ showTheorySimulator: !settings.showTheorySimulator }),
                      },
                      {
                        label: 'Frequently Asked Questions (FAQ)',
                        hint: 'Shows searchable FAQ accordion with payment policy & Coventry pick-up details.',
                        checked: settings.showFaqSection !== false,
                        onToggle: () =>
                          onUpdateSettings({ showFaqSection: settings.showFaqSection === false }),
                      },
                      {
                        label: 'Maintenance / Coming Soon Mode (Pause Public Site)',
                        hint: 'Shows a branded "Coming Soon" page to public visitors while you update subdomains & content. You can still preview & edit while unlocked.',
                        checked: settings.maintenanceMode === true,
                        onToggle: () =>
                          onUpdateSettings({ maintenanceMode: settings.maintenanceMode !== true }),
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="px-4 py-3 flex items-center justify-between gap-4 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-slate-900">{row.label}</p>
                          <p className="text-xs text-slate-500">{row.hint}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={row.checked}
                          aria-label={row.label}
                          onClick={row.onToggle}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            row.checked ? 'bg-[#1B43B8]' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              row.checked ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Promotional Deals On/Off Switchboard */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Promotional Deals &amp; Offers (ON / OFF)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Instantly show or hide any promotion on the public website and checkout.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-[#F7F8FB]">
                    {[
                      {
                        label: 'Top Promo Announcement Bar',
                        hint: 'Dark royal-blue discount banner above the main header.',
                        checked: settings.showAnnouncementBanner,
                        onToggle: () =>
                          onUpdateSettings({
                            showAnnouncementBanner: !settings.showAnnouncementBanner,
                          }),
                      },
                      {
                        label: `Promotional Offer: ${settings.discountPct}% Student Block Offer (${settings.promoCode})`,
                        hint: 'Off on standard Lesson Prices. Turn ON here to display the 10% promotional offer for verified students (paid in full, Student ID / .ac.uk required at checkout).',
                        checked: settings.studentDiscountEnabled,
                        onToggle: () =>
                          onUpdateSettings({
                            studentDiscountEnabled: !settings.studentDiscountEnabled,
                            autoApplyStudentDiscount: false,
                          }),
                      },
                      {
                        label: 'Verification Required Notice (Strict Students Only)',
                        hint: 'Public pricing never auto-applies student discounts — blocks stay £170 / £330 / £640 until verified at checkout.',
                        checked: false,
                        disabled: true,
                        onToggle: () =>
                          onUpdateSettings({
                            autoApplyStudentDiscount: false,
                          }),
                      },
                      {
                        label: 'Hot Offers Column (Master Switch)',
                        hint: 'Turn off to hide all promotional Hot Offers at once.',
                        checked: settings.promoDealsEnabled,
                        onToggle: () =>
                          onUpdateSettings({ promoDealsEnabled: !settings.promoDealsEnabled }),
                      },
                      {
                        label: 'Deal: Taster Session (1.5 hrs · £45)',
                        hint: 'Was £54 (17% off) introductory first drive.',
                        checked: settings.promoDealsEnabled && settings.offerToggles.offer_taster,
                        disabled: !settings.promoDealsEnabled,
                        onToggle: () => toggleOffer('offer_taster'),
                      },
                      {
                        label: 'Deal: Beginner Package (£90)',
                        hint: '2hrs + 1.5hrs + Test Slot (50% off).',
                        checked: settings.promoDealsEnabled && settings.offerToggles.offer_beginner,
                        disabled: !settings.promoDealsEnabled,
                        onToggle: () => toggleOffer('offer_beginner'),
                      },
                      {
                        label: 'Deal: Bank Holiday Deal (10 hrs · £300)',
                        hint: 'Seasonal limited-slot 10-hour offer.',
                        checked:
                          settings.promoDealsEnabled && settings.offerToggles.offer_bank_holiday,
                        disabled: !settings.promoDealsEnabled,
                        onToggle: () => toggleOffer('offer_bank_holiday'),
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="px-4 py-3 flex items-center justify-between gap-4 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-slate-900">{row.label}</p>
                          <p className="text-xs text-slate-500">{row.hint}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={row.checked}
                          aria-label={row.label}
                          disabled={row.disabled}
                          onClick={row.onToggle}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40 ${
                            row.checked ? 'bg-[#1B43B8]' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              row.checked ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Lead Instructor, Contact Phone & Google Rating */}
                <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Lead instructor
                    </label>
                    <input
                      type="text"
                      value={settings.leadInstructorName}
                      onChange={(e) =>
                        onUpdateSettings({
                          leadInstructorName: sanitizeInput(e.target.value, 80),
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Phone number
                    </label>
                    <input
                      type="tel"
                      value={settings.phoneNumber}
                      onChange={(e) =>
                        onUpdateSettings({ phoneNumber: sanitizeInput(e.target.value, 24) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Google rating
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      max="5"
                      value={settings.googleRating}
                      onChange={(e) =>
                        onUpdateSettings({
                          googleRating: Math.max(1, Math.min(5, Number(e.target.value) || 5)),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      5-star review count
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={settings.googleReviewCount}
                      onChange={(e) =>
                        onUpdateSettings({
                          googleReviewCount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {/* Lesson & Intensive Courses Pricing Editor Card */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 sm:p-5 space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#061133]">
                        Manual Lessons &amp; Intensive Course Pricing
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Edit the amounts below to update prices live across your website, booking page, and checkout.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#1B43B8]">
                        Manual Driving Lessons
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {(
                          [
                            { id: 'single1', label: '1 Hour', hours: 1, fallback: 36 },
                            { id: 'single2', label: '2 Hours', hours: 2, fallback: 68 },
                            { id: 'block5', label: '5 Hours', hours: 5, fallback: 170 },
                            { id: 'block10', label: '10 Hours', hours: 10, fallback: 330 },
                            { id: 'block20', label: '20 Hours', hours: 20, fallback: 640 },
                          ] as Array<{ id: LessonPackageId; label: string; hours: number; fallback: number }>
                        ).map((item) => {
                          const val = priceDrafts[item.id] ?? item.fallback;
                          const perHr = val / item.hours;
                          return (
                            <div key={item.id}>
                              <div className="flex items-center justify-between text-xs mb-1">
                                <label htmlFor={`price-${item.id}`} className="font-medium text-slate-700">
                                  {item.label} (£)
                                </label>
                                <span className="font-mono text-[#1B43B8]">
                                  £{Number.isInteger(perHr) ? perHr : perHr.toFixed(2)}/hr
                                </span>
                              </div>
                              <input
                                id={`price-${item.id}`}
                                type="number"
                                min="10"
                                max="5000"
                                step="1"
                                value={val}
                                onChange={(e) => {
                                  const num = Number(e.target.value);
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: Number.isFinite(num) ? num : item.fallback,
                                  }));
                                }}
                                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-sky-200/70">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#1B43B8]">
                        Intensive Driving Courses (Manual · 1-to-1)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {(
                          [
                            { id: 'intensive10', label: '10 Hours Intensive', hours: 10, fallback: 500 },
                            { id: 'intensive20', label: '20 Hours Intensive', hours: 20, fallback: 900 },
                            { id: 'intensive30', label: '30 Hours Intensive', hours: 30, fallback: 1300 },
                            { id: 'intensive40', label: '40 Hours Intensive', hours: 40, fallback: 1700 },
                          ] as Array<{ id: LessonPackageId; label: string; hours: number; fallback: number }>
                        ).map((item) => {
                          const val = priceDrafts[item.id] ?? item.fallback;
                          const perHr = val / item.hours;
                          return (
                            <div key={item.id}>
                              <div className="flex items-center justify-between text-xs mb-1">
                                <label htmlFor={`price-${item.id}`} className="font-medium text-slate-700">
                                  {item.label} (£)
                                </label>
                                <span className="font-mono text-[#1B43B8]">
                                  £{Number.isInteger(perHr) ? perHr : perHr.toFixed(2)}/hr
                                </span>
                              </div>
                              <input
                                id={`price-${item.id}`}
                                type="number"
                                min="10"
                                max="5000"
                                step="1"
                                value={val}
                                onChange={(e) => {
                                  const num = Number(e.target.value);
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: Number.isFinite(num) ? num : item.fallback,
                                  }));
                                }}
                                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-[11px] text-slate-600">
                        Practical test fee is not included on intensive courses. No booking fees shown.
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {pricesSaveError && (
                          <span className="text-xs font-semibold text-rose-700">{pricesSaveError}</span>
                        )}
                        {pricesSavedNotice && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Prices Saved!
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={pricesSaving}
                          onClick={async () => {
                            setPricesSaveError(null);
                            setPricesSavedNotice(false);
                            const cleaned: Partial<Record<LessonPackageId, number>> = {
                              ...DEFAULT_PRICING_OVERRIDES,
                            };
                            for (const [k, v] of Object.entries(priceDrafts)) {
                              const num = Number(v);
                              if (Number.isFinite(num) && num >= 10 && num <= 5000) {
                                cleaned[k as LessonPackageId] = Math.round(num * 100) / 100;
                              }
                            }
                            setPricesSaving(true);
                            try {
                              const result = await onUpdateSettings({
                                pricingOverrides: cleaned,
                                defaultHourlyRate: cleaned.single1 ?? 36,
                              });
                              if (result === false) {
                                setPricesSaveError(
                                  staffToken
                                    ? 'Could not save prices. Please unlock and try again.'
                                    : 'Unlock the staff portal first to save prices.'
                                );
                                return;
                              }
                              setPricesSavedNotice(true);
                              window.setTimeout(() => setPricesSavedNotice(false), 2500);
                            } finally {
                              setPricesSaving(false);
                            }
                          }}
                          className="min-h-[40px] inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
                        >
                          {pricesSaving ? 'Saving...' : 'Save Prices'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Manual Bank Transfer Details Card */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 sm:p-5 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-semibold text-[#061133]">
                          Private Bank Transfer Details (Admin Only)
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Stored privately here and <strong>never published publicly</strong> on the website (protects against scams and scraping). Pupils see: &ldquo;Bank transfer details are sent securely on WhatsApp or email once your lesson slot is confirmed.&rdquo;
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2.5 shrink-0 cursor-pointer select-none">
                        <span className="text-xs font-medium text-slate-700 hidden sm:inline">
                          Enable Bank Transfer Option
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={settings.bankTransferEnabled !== false}
                          aria-label="Enable Bank Transfer Option"
                          onClick={() =>
                            onUpdateSettings({
                              bankTransferEnabled: settings.bankTransferEnabled === false,
                            })
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            settings.bankTransferEnabled !== false ? 'bg-[#1B43B8]' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              settings.bankTransferEnabled !== false ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </label>
                    </div>
                    <p className="text-xs font-medium text-slate-700 sm:hidden">
                      Enable Bank Transfer Option:{' '}
                      <span className={settings.bankTransferEnabled !== false ? 'text-[#1B43B8] font-semibold' : 'text-slate-500'}>
                        {settings.bankTransferEnabled !== false ? 'On' : 'Off'}
                      </span>
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="admin-business-email"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Business Contact Email (swap easily when you buy your Hostinger email)
                        </label>
                        <input
                          id="admin-business-email"
                          type="email"
                          value={businessEmailDraft}
                          onChange={(e) => setBusinessEmailDraft(sanitizeInput(e.target.value, 160))}
                          placeholder="ignitedrivingacademyy@gmail.com"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="admin-bank-account-name"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Account Name
                        </label>
                        <input
                          id="admin-bank-account-name"
                          type="text"
                          value={bankAccountNameDraft}
                          onChange={(e) => setBankAccountNameDraft(sanitizeInput(e.target.value, 120))}
                          placeholder="Mohammed Farukh Khan trading as Ignite Driving Academy"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="admin-bank-sort-code"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Sort Code
                        </label>
                        <input
                          id="admin-bank-sort-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          value={bankSortCodeDraft}
                          onChange={(e) => setBankSortCodeDraft(formatUkSortCode(e.target.value))}
                          placeholder="XX-XX-XX"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="admin-bank-account-number"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Account Number
                        </label>
                        <input
                          id="admin-bank-account-number"
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          value={bankAccountNumberDraft}
                          onChange={(e) =>
                            setBankAccountNumberDraft(e.target.value.replace(/\D/g, '').slice(0, 8))
                          }
                          placeholder="8 digits"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="admin-bank-reference"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Payment Reference Instructions
                        </label>
                        <textarea
                          id="admin-bank-reference"
                          rows={2}
                          value={bankRefHintDraft}
                          onChange={(e) => setBankRefHintDraft(sanitizeInput(e.target.value, 240))}
                          placeholder={DEFAULT_BANK_REFERENCE_INSTRUCTIONS}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-[#1B43B8]"
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-3 rounded-lg bg-white border border-sky-200 px-3.5 py-2.5 cursor-pointer select-none">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#061133]">
                          Auto-email bank details when a booking is confirmed
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Sends your private sort code &amp; account number automatically to the pupil&apos;s email when you tap Confirm (uses <span className="font-mono">RESEND_API_KEY</span> on your server/Supabase).
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.autoSendBankDetailsOnConfirm !== false}
                        aria-label="Auto-email bank details when a booking is confirmed"
                        onClick={() =>
                          onUpdateSettings({
                            autoSendBankDetailsOnConfirm: settings.autoSendBankDetailsOnConfirm === false,
                          })
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          settings.autoSendBankDetailsOnConfirm !== false ? 'bg-[#1B43B8]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                            settings.autoSendBankDetailsOnConfirm !== false ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-[11px] text-slate-600">
                        {settings.bankTransferEnabled !== false
                          ? 'Bank transfer option is ON publicly (raw sort code & account number stay hidden — sent automatically on confirm or via WhatsApp below).'
                          : 'Hidden: turn on "Enable Bank Transfer Option" above to offer bank transfer on booking pages.'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {bankSaveError && (
                          <span className="text-xs font-semibold text-rose-700">
                            {bankSaveError}
                          </span>
                        )}
                        {bankSavedNotice && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Saved!
                          </span>
                        )}
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            [
                              `*${(bankAccountNameDraft || 'Mohammed Farukh Khan trading as Ignite Driving Academy').trim()}*`,
                              'Bank Transfer Details (No Fee):',
                              `• Account Name: ${(bankAccountNameDraft || 'Mohammed Farukh Khan trading as Ignite Driving Academy').trim()}`,
                              `• Sort Code: ${formatUkSortCode(bankSortCodeDraft) || '[Add Sort Code in Admin]'}`,
                              `• Account Number: ${bankAccountNumberDraft.replace(/\D/g, '').slice(0, 8) || '[Add Account Number in Admin]'}`,
                              `• Reference: ${(bankRefHintDraft || DEFAULT_BANK_REFERENCE_INSTRUCTIONS).trim()}`,
                              '',
                              'Your booking will be confirmed once your transfer is received.',
                              'Terms & Conditions: https://www.ignitedrivingacademy.com/?policy=terms',
                              `Questions? Call/WhatsApp 0786 66 77 66 7 · ${(businessEmailDraft || 'ignitedrivingacademyy@gmail.com').trim()}`,
                            ].join('\n')
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg transition-colors"
                        >
                          <MessageCircle className="w-4 h-4" aria-hidden="true" />
                          Share via WhatsApp
                        </a>
                        <button
                          type="button"
                          disabled={bankSaving}
                          onClick={async () => {
                            setBankSaveError(null);
                            setBankSavedNotice(false);
                            const cleanedEmail =
                              sanitizeInput(businessEmailDraft, 160).trim() ||
                              'ignitedrivingacademyy@gmail.com';
                            const cleanedAccountName = sanitizeInput(bankAccountNameDraft, 120).trim();
                            const cleanedSortCode = formatUkSortCode(bankSortCodeDraft);
                            const cleanedAccountNumber = bankAccountNumberDraft
                              .replace(/\D/g, '')
                              .slice(0, 8);
                            const cleanedRef =
                              sanitizeInput(bankRefHintDraft, 240).trim() ||
                              DEFAULT_BANK_REFERENCE_INSTRUCTIONS;
                            setBusinessEmailDraft(cleanedEmail);
                            setBankAccountNameDraft(cleanedAccountName);
                            setBankSortCodeDraft(cleanedSortCode);
                            setBankAccountNumberDraft(cleanedAccountNumber);
                            setBankRefHintDraft(cleanedRef);
                            setBankSaving(true);
                            try {
                              const result = await onUpdateSettings({
                                businessEmail: cleanedEmail,
                                bankAccountName: cleanedAccountName,
                                bankSortCode: cleanedSortCode,
                                bankAccountNumber: cleanedAccountNumber,
                                bankReferenceHint: cleanedRef,
                              });
                              if (result === false) {
                                setBankSaveError(
                                  staffToken
                                    ? 'Could not save to server. Please unlock and try again.'
                                    : 'Unlock the staff portal first to save bank details.'
                                );
                                return;
                              }
                              setBankSavedNotice(true);
                              window.setTimeout(() => setBankSavedNotice(false), 2500);
                            } finally {
                              setBankSaving(false);
                            }
                          }}
                          className="min-h-[40px] inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
                        >
                          {bankSaving ? 'Saving...' : 'Save Bank Details'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">SEO &amp; Open Graph Tags</h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Canonical URL</label>
                    <input
                      type="url"
                      value={settings.canonicalUrl}
                      onChange={(e) =>
                        onUpdateSettings({
                          canonicalUrl: sanitizeInput(e.target.value, 200),
                        })
                      }
                      onBlur={(e) =>
                        onUpdateSettings({
                          canonicalUrl: sanitizeUrl(
                            e.target.value,
                            'https://www.ignitedrivingacademy.com'
                          ),
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label className="font-medium text-slate-700">Open Graph &amp; document title</label>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {settings.ogTitle.length}/60
                      </span>
                    </div>
                    <input
                      type="text"
                      value={settings.ogTitle}
                      onChange={(e) => {
                        const clean = sanitizeInput(e.target.value, 90);
                        onUpdateSettings({ ogTitle: clean, seoTitle: clean });
                      }}
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label className="font-medium text-slate-700">
                        Open Graph &amp; meta description
                      </label>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {settings.ogDescription.length}/160
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={settings.ogDescription}
                      onChange={(e) => {
                        const clean = sanitizeInput(e.target.value, 220);
                        onUpdateSettings({ ogDescription: clean, seoDescription: clean });
                      }}
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label className="font-medium text-slate-700">
                        Google Analytics 4 (GA4) Measurement ID
                      </label>
                      <span
                        className={`font-mono tabular-nums ${
                          !settings.gaMeasurementId
                            ? 'text-slate-400'
                            : isValidGaId(settings.gaMeasurementId)
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {!settings.gaMeasurementId
                          ? 'Optional'
                          : isValidGaId(settings.gaMeasurementId)
                            ? 'Valid GA4 ID'
                            : 'Use G-XXXXXXXXXX'}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={settings.gaMeasurementId ?? ''}
                      placeholder="G-XXXXXXXXXX"
                      onChange={(e) =>
                        onUpdateSettings({
                          gaMeasurementId: sanitizeInput(e.target.value, 24)
                            .toUpperCase()
                            .replace(/[^A-Z0-9-]/g, ''),
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Tracks visitor engagement, session duration, and booking funnel events with anonymised IPs strictly after cookie consent.
                    </p>
                  </div>

                  {/* External SEO, Speed & Knowledge Graph Audits */}
                  <div className="p-3.5 bg-[#F7F8FB] border border-slate-200 rounded-lg space-y-2">
                    <p className="text-xs font-semibold text-slate-800">
                      SEO, Performance &amp; Knowledge Graph Audit Tools
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(settings.canonicalUrl)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:border-[#1B43B8]"
                      >
                        PageSpeed Insights
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                      <a
                        href="https://gtmetrix.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:border-[#1B43B8]"
                      >
                        GTmetrix
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                      <a
                        href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(settings.canonicalUrl)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:border-[#1B43B8]"
                      >
                        Google Rich Results
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                      <a
                        href={`https://validator.schema.org/#url=${encodeURIComponent(settings.canonicalUrl)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:border-[#1B43B8]"
                      >
                        Schema.org Validator
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                    <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-700">
                        AI Search &amp; Answer Engine Feeds (ChatGPT, Gemini, Perplexity, Claude)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: '/llms.txt', href: '/llms.txt' },
                          { label: '/llms-full.txt', href: '/llms-full.txt' },
                          { label: '/ai-info.json', href: '/ai-info.json' },
                          { label: '/robots.txt', href: '/robots.txt' },
                          { label: '/sitemap.xml', href: '/sitemap.xml' },
                        ].map((feed) => (
                          <a
                            key={feed.href}
                            href={feed.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-medium text-[#0E2469] bg-white border border-slate-300 rounded hover:border-[#1B43B8]"
                          >
                            {feed.label}
                            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">
                      Manage Facebook, Instagram, TikTok, YouTube, Google, WhatsApp, X links and 1-click pass posting.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('gallery')}
                      className="text-xs font-semibold text-[#1B43B8] hover:underline whitespace-nowrap"
                    >
                      Open Pass Gallery &amp; Social →
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Social Share & Search Result Previews */}
            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-xs font-medium text-slate-500">
                  Live Open Graph &amp; X/Twitter Card Preview
                </div>
                <div className="aspect-video bg-slate-100 overflow-hidden">
                  <SafeImage
                    src={ACADEMY_ASSETS.ogBanner}
                    alt="Open Graph social share preview showing cockpit view approaching a sunlit UK roundabout"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-1 border-t border-slate-200 bg-[#F7F8FB]">
                  <p className="text-xs font-mono text-slate-500 truncate">{displayHost}</p>
                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                    {settings.ogTitle}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    {settings.ogDescription}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                <p className="text-xs font-medium text-slate-500 mb-2">Search Snippet Preview</p>
                <p className="text-xs font-mono text-emerald-800 truncate">{settings.canonicalUrl}</p>
                <p className="text-base font-medium text-[#1B43B8] leading-snug">
                  {settings.seoTitle}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">{settings.seoDescription}</p>
              </div>

              {/* 3-Day Payment Policy Automated Email Reminder Engine */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                      3-Day Payment Policy Automation
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Provisional slots fire automated reminders at 5 days, 3 days (payment deadline), and 48 hours prior.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded shrink-0">
                    {pendingBookingCount} provisional
                  </span>
                </div>

                <button
                  type="button"
                  disabled={reminderBusy || !staffToken}
                  onClick={() => void handleRunPaymentReminders()}
                  className="w-full py-2 px-3.5 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {reminderBusy ? 'Scanning due bookings…' : 'Run Automated Reminder Check (5d / 3d / 48h)'}
                </button>

                {reminderFeedback && (
                  <p className="text-xs text-[#1B43B8] bg-[#EEF2FC] border border-[#1B43B8]/25 rounded-lg px-3 py-2">
                    {reminderFeedback}
                  </p>
                )}

                {paymentReminders.length > 0 && (
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto text-xs">
                    {paymentReminders.slice(0, 6).map((rem) => (
                      <div key={rem.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {rem.bookingId} · {rem.stage.replace('_', ' ')}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{rem.recipientEmail}</p>
                        </div>
                        <span className="font-mono text-[11px] text-emerald-700 shrink-0">
                          {new Date(rem.sentAt).toLocaleDateString('en-GB')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'instructors' && (
          <InstructorEnterpriseDashboard
            staffToken={staffToken || ''}
            onAuthExpired={onAuthExpired}
            instructors={instructors}
            students={students}
            lessons={lessons}
            finances={finances}
            onUpdateInstructors={onUpdateInstructors}
            onAddFinance={onAddFinance}
          />
        )}

        {tab === 'gallery' && (
          <SocialPassPublisher
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            posts={passPosts}
            onAddPost={onAddPassPost}
            onMarkPlatformShared={onMarkPassPlatformShared}
            onDeletePost={onDeletePassPost}
            onJumpToRebrander={() => setTab('reviews')}
          />
        )}

        {tab === 'reviews' && (
          <div className="space-y-6">
            {/* Google Business Profile Sync Panel (Ignite Driving Academy Coventry) */}
            <form
              onSubmit={handleSyncGoogleBusinessProfile}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Google Business Profile Sync — Ignite Driving Academy Coventry
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pulls verified profile rating ({settings.googleRating.toFixed(1)}★), total review count ({settings.googleReviewCount}), and Coventry/Warwick learner reviews (formerly Lucky Driving School Coventry).
                  </p>
                </div>
                <a
                  href={settings.googleReviewsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F276F] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                >
                  Open Google Profile
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-8">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Google Business Profile Share URL or Google Place ID
                  </label>
                  <input
                    type="text"
                    value={gbpInput}
                    onChange={(e) => setGbpInput(e.target.value)}
                    placeholder="https://share.google/tyJpkHLOGfBT5P8X0"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-4">
                  <button
                    type="submit"
                    disabled={gbpSyncBusy}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg"
                  >
                    <RefreshCw className={`w-4 h-4 ${gbpSyncBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {gbpSyncBusy ? 'Syncing Google Profile...' : 'Sync from Google Business Profile'}
                  </button>
                </div>
              </div>
              {gbpSyncStatus && (
                <p
                  className={`text-xs rounded-lg px-3 py-2 border ${
                    gbpSyncStatus.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : gbpSyncStatus.type === 'err'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-blue-50 border-blue-200 text-[#0F276F]'
                  }`}
                >
                  {gbpSyncStatus.text}
                </p>
              )}
            </form>

            {/* Multi-Upload Google Review Screenshots */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Google Review Screenshots ({reviewScreenshots.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select one or multiple screenshots from your Lucky Driving School Coventry Google reviews to publish directly in the Reviews section.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-lg cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Upload Screenshots
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleScreenshotFiles}
                    className="sr-only"
                  />
                </label>
              </div>
              {reviewScreenshots.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {reviewScreenshots.map((shot) => (
                    <div
                      key={shot.id}
                      className="relative border border-slate-200 rounded-lg overflow-hidden bg-slate-50"
                    >
                      <img
                        src={shot.imageDataUrl}
                        alt={shot.caption}
                        className="w-full aspect-[4/3] object-cover object-top"
                      />
                      <button
                        type="button"
                        onClick={() => onDeleteReviewScreenshot(shot.id)}
                        aria-label={`Remove ${shot.caption}`}
                        className="absolute top-1.5 right-1.5 p-1 bg-slate-950/75 hover:bg-rose-700 text-white rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <p className="px-2 py-1.5 text-[11px] text-slate-700 truncate">{shot.caption}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 bg-[#F7F8FB] border border-dashed border-slate-300 rounded-lg p-5 text-center">
                  No Google review screenshots uploaded yet. Tap “Upload Screenshots” above to add yours.
                </p>
              )}
            </div>

            <PhotoRebrander
              defaultPhone={settings.phoneNumber}
              onAttachPhoto={(url) => setReviewPhoto(url)}
              onSendToGallery={async (blob, fileName) => {
                const id = `pass-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                const mediaKey = `media-${id}`;
                await savePassMedia(mediaKey, blob);
                const name = sanitizeInput(reviewerName, 80).trim() || 'IGNITE Learner';
                onAddPassPost({
                  id,
                  mediaType: 'image',
                  mimeType: 'image/jpeg',
                  fileName,
                  mediaKey,
                  learnerName: name,
                  testCentre: reviewCentre || 'Coventry DTC (Bayton Road)',
                  transmission: 'Manual',
                  resultBadge: 'Passed DVSA Test',
                  caption: generatePassCaption({
                    learnerName: name,
                    testCentre: reviewCentre || 'Coventry DTC (Bayton Road)',
                    transmission: 'Manual',
                    resultBadge: 'Passed DVSA Test',
                    phoneNumber: settings.phoneNumber,
                    leadInstructorName: settings.leadInstructorName,
                    canonicalUrl: settings.canonicalUrl,
                  }),
                  hashtags: DEFAULT_PASS_HASHTAGS,
                  dateLabel: new Date().toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }),
                  platforms: ['facebook', 'instagram', 'tiktok', 'youtube', 'google', 'whatsapp', 'x'],
                  sharedPlatforms: [],
                });
                setImportStatus('Rebranded photo added straight to your public Pass Photo & Video Gallery.');
              }}
            />

            {/* Dynamic Multi-Row Batch Builder ("Add Multiple Reviews at Once") */}
            <form
              onSubmit={handleAddBatchRows}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Add Multiple Reviews at Once ({batchRows.length} rows ready)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add multiple learners side by side, include instructor replies, and publish every completed row in a single click.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddBatchRowSlot}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F276F] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Another Review Row
                </button>
              </div>
              <div className="space-y-3">
                {batchRows.map((row, index) => (
                  <div
                    key={row.id}
                    className="p-3.5 rounded-lg border border-slate-200 bg-[#F7F8FB] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F276F]">Review #{index + 1}</span>
                      {batchRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBatchRowSlot(row.id)}
                          className="text-xs text-rose-700 hover:underline"
                        >
                          Remove row
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={row.reviewerName}
                        onChange={(e) => handleUpdateBatchRow(row.id, 'reviewerName', e.target.value)}
                        placeholder="Learner name"
                        aria-label={`Batch row ${index + 1} learner name`}
                        className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={row.dateLabel}
                        onChange={(e) => handleUpdateBatchRow(row.id, 'dateLabel', e.target.value)}
                        placeholder="Date (e.g. 8 Aug 2025)"
                        aria-label={`Batch row ${index + 1} date`}
                        className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={row.testCentre}
                        onChange={(e) => handleUpdateBatchRow(row.id, 'testCentre', e.target.value)}
                        placeholder="Test centre"
                        aria-label={`Batch row ${index + 1} test centre`}
                        className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <textarea
                        rows={2}
                        value={row.comment}
                        onChange={(e) => handleUpdateBatchRow(row.id, 'comment', e.target.value)}
                        placeholder="Learner Google review quote..."
                        aria-label={`Batch row ${index + 1} review quote`}
                        className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      <textarea
                        rows={2}
                        value={row.instructorReply}
                        onChange={(e) => handleUpdateBatchRow(row.id, 'instructorReply', e.target.value)}
                        placeholder="Optional instructor reply (e.g. Congratulations!)..."
                        aria-label={`Batch row ${index + 1} instructor reply`}
                        className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Publish All Added Reviews
                </button>
                {importStatus && <p className="text-xs text-emerald-700 font-medium">{importStatus}</p>}
              </div>
            </form>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddSingleReview}
                className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
                  Add Single Review Card (with Pass Photo)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Learner name
                    </label>
                    <input
                      type="text"
                      required
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="e.g. Sarah Patel"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                    <input
                      type="text"
                      value={reviewDate}
                      onChange={(e) => setReviewDate(e.target.value)}
                      placeholder="e.g. Nov 2026"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Test centre
                  </label>
                  <input
                    type="text"
                    value={reviewCentre}
                    onChange={(e) => setReviewCentre(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Google review text
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Paste the learner's real Google review here..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Instructor reply (optional)
                  </label>
                  <input
                    type="text"
                    value={reviewReply}
                    onChange={(e) => setReviewReply(e.target.value)}
                    placeholder="e.g. Massive congratulations on your first-time pass!"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                {reviewPhoto && (
                  <div className="flex items-center justify-between gap-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={reviewPhoto}
                        alt="Attached rebranded pass photo preview"
                        className="w-16 h-12 object-cover rounded border border-emerald-300 shrink-0"
                      />
                      <span className="text-xs font-medium text-emerald-900 truncate">
                        Rebranded photo attached
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewPhoto(undefined)}
                      className="text-xs text-rose-700 hover:underline shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Publish Review
                </button>
              </form>

              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Bulk Import (.md / .txt / .json / Copy-Paste)
                  </h3>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F276F] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap">
                    <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                    Upload .md / .txt / .json
                    <input
                      type="file"
                      accept=".md,.txt,.json,text/markdown,text/plain,application/json"
                      onChange={handleBulkFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                <p className="text-xs text-slate-600">
                  Upload your Google export file or paste Markdown blocks (<span className="font-mono bg-slate-100 px-1 py-0.5 rounded">## 1. Name — ★★★★★ (YYYY-MM-DD)</span> + <span className="font-mono bg-slate-100 px-1 py-0.5 rounded">**Instructor reply:**</span>), pipe lines (<span className="font-mono bg-slate-100 px-1 py-0.5 rounded">Name | Date | Review | Reply</span>), or JSON.
                </p>
                <textarea
                  rows={8}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'## 1. Sarah Patel — ★★★★★ (2026-06-14)\nPassed first time at Bayton Road!\n**Instructor reply:** Well done Sarah!\n\nOR:\nDaniel M | Oct 2026 | Super patient around Blue Ribbon island... | Thank you Daniel!'}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleBulkImport}
                    className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-lg"
                  >
                    Parse &amp; Import Reviews
                  </button>
                  {importStatus && <p className="text-xs text-emerald-700 font-medium">{importStatus}</p>}
                </div>
              </div>
            </div>

            {reviews.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-900">
                  Published Gallery Reviews ({reviews.length})
                </div>
                <div className="divide-y divide-slate-200">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {rev.photoDataUrl && (
                          <img
                            src={rev.photoDataUrl}
                            alt={rev.reviewerName}
                            className="w-12 h-9 object-cover rounded border border-slate-200 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {rev.reviewerName}{' '}
                            <span className="text-xs font-normal text-slate-500">
                              · {rev.dateLabel} · {rev.testCentre}
                            </span>
                          </p>
                          <p className="text-xs text-slate-600 truncate">{rev.comment}</p>
                          {rev.instructorReply && (
                            <p className="text-[11px] text-[#1B43B8] truncate mt-0.5">
                              Reply: {rev.instructorReply}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteReview(rev.id)}
                        aria-label={`Delete review by ${rev.reviewerName}`}
                        className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'security' && (
          <div className="space-y-6">
            {/* Staff Unlock PIN Management */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Staff Unlock PIN</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {staffPinMode === 'env'
                      ? 'Your PIN is currently controlled by the STAFF_UNLOCK_PIN secret in Settings > Secrets.'
                      : 'Protects Instructor Diary, Operations, Admin, and Website Editor with a server-hashed PIN and 5-attempt lockout.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onLockStaff}
                  className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap"
                >
                  Lock Now
                </button>
              </div>
              {staffPinMode !== 'env' && (
                <form onSubmit={handleChangePin} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    required
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="Current PIN"
                    className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    required
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="New PIN (4–8 digits)"
                    className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                  >
                    Update PIN
                  </button>
                </form>
              )}
              {pinMsg && (
                <p className={`text-xs ${pinMsg.type === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
                  {pinMsg.text}
                </p>
              )}
            </div>

            {/* Secure Backend Architecture, Checklist, Live HMAC Webhook Demo & AI Crew */}
            <BackendSecurityPanel staffToken={staffToken} onAuthExpired={onAuthExpired} />

            {/* Interactive Website Security Scan & SSL Certificate Validator */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                    Website Security Scan &amp; SSL Certificate Validator
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Audit live runtime protections and validate the TLS/SSL certificate and HTTP headers of your live domain.
                  </p>
                </div>
              </div>
              <form onSubmit={runSecurityAndSslScan} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="url"
                  value={scanUrl}
                  onChange={(e) => setScanUrl(sanitizeInput(e.target.value, 220))}
                  placeholder="https://www.ignitedrivingacademy.com"
                  aria-label="Website HTTPS URL to scan"
                  className="flex-1 px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={scanLoading}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg whitespace-nowrap"
                >
                  <Activity className="w-4 h-4" aria-hidden="true" />
                  {scanLoading ? 'Scanning SSL & Headers...' : 'Run Security & SSL Scan'}
                </button>
              </form>
              {scanError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
                  {scanError}
                </p>
              )}
              {scanResult && (
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {scanResult.runtimeChecks.map((check) => (
                      <div
                        key={check.id}
                        className={`p-3 rounded-lg border text-xs ${
                          check.status === 'pass'
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : 'bg-amber-50/80 border-amber-200 text-amber-950'
                        }`}
                      >
                        <p className="font-semibold">
                          {check.status === 'pass' ? 'PASS' : 'CHECK'} · {check.label}
                        </p>
                        <p className="mt-1 opacity-85 leading-relaxed">{check.detail}</p>
                      </div>
                    ))}
                  </div>

                  {scanResult.sslScan.attempted && (
                    <div
                      className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                        scanResult.sslScan.ok
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                          : 'bg-amber-50/80 border-amber-200 text-amber-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-sm">
                          SSL Certificate ({scanResult.sslScan.host || scanResult.sslScan.targetUrl}):{' '}
                          {scanResult.sslScan.ok ? 'Valid & Trusted' : 'Attention Required'}
                        </p>
                        {scanResult.sslScan.protocol && (
                          <span className="font-mono font-semibold px-2 py-0.5 bg-white/80 border border-black/10 rounded">
                            {scanResult.sslScan.protocol}
                          </span>
                        )}
                      </div>
                      {scanResult.sslScan.error && <p className="font-medium">{scanResult.sslScan.error}</p>}
                      {scanResult.sslScan.issuer && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] bg-white/80 border border-black/10 rounded-lg p-3">
                          <div>
                            <p className="text-slate-500">Issuer</p>
                            <p className="font-semibold text-slate-900 truncate">{scanResult.sslScan.issuer}</p>
                          </div>
                          <div>
                            <p className="text-slate-500">Valid Until</p>
                            <p className="font-semibold text-slate-900 truncate">
                              {scanResult.sslScan.validTo || 'N/A'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Days Remaining</p>
                            <p className="font-semibold text-slate-900">
                              {scanResult.sslScan.daysRemaining !== null && scanResult.sslScan.daysRemaining !== undefined
                                ? `${scanResult.sslScan.daysRemaining} days`
                                : 'N/A'}
                            </p>
                          </div>
                        </div>
                      )}
                      {scanResult.sslScan.headers && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {[
                            { label: 'HSTS', ok: scanResult.sslScan.headers.strictTransportSecurity },
                            { label: 'CSP', ok: scanResult.sslScan.headers.contentSecurityPolicy },
                            { label: 'nosniff', ok: scanResult.sslScan.headers.xContentTypeOptions },
                            { label: 'Referrer-Policy', ok: scanResult.sslScan.headers.referrerPolicy },
                            { label: 'Permissions-Policy', ok: scanResult.sslScan.headers.permissionsPolicy },
                          ].map((h) => (
                            <span
                              key={h.label}
                              className={`px-2 py-0.5 rounded border font-mono text-[11px] ${
                                h.ok
                                  ? 'bg-white border-emerald-300 text-emerald-800'
                                  : 'bg-white border-amber-300 text-amber-800'
                              }`}
                            >
                              {h.label}: {h.ok ? 'Present' : 'Missing'}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Active runtime security headers */}
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              <div className="px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">Active Runtime Safeguards</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Applied via index.html meta controls and Express response middleware on all routes.
                </p>
              </div>
              {[
                { header: 'X-Content-Type-Options', value: 'nosniff', scope: 'HTML meta + Express' },
                { header: 'Referrer-Policy', value: 'strict-origin-when-cross-origin', scope: 'HTML meta + Express' },
                { header: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=()', scope: 'Express' },
                { header: 'API Rate Limiter', value: '60 requests / 60s per IP on /api/*', scope: 'Express' },
                { header: 'AI Key Boundary', value: 'GEMINI_API_KEY isolated strictly server-side', scope: 'Express' },
                { header: 'Payment Card Storage', value: 'Zero card fields collected · Hosted Stripe Checkout (SAQ-A) + server pricing', scope: 'Checkout + API' },
              ].map((row) => (
                <div
                  key={row.header}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <span className="font-mono font-semibold text-slate-900">{row.header}</span>
                  <span className="font-mono text-slate-600 break-all">{row.value}</span>
                  <span className="text-slate-400 shrink-0">{row.scope}</span>
                </div>
              ))}
            </div>

            {/* Interactive Input Sanitization Verification */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Input &amp; CSV Sanitization Tester</h2>
              <input
                type="text"
                value={sampleInput}
                onChange={(e) => setSampleInput(e.target.value)}
                aria-label="Test untrusted input string"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 text-xs">
                <div>
                  <p className="text-slate-500 mb-1">Sanitized text output</p>
                  <p className="font-mono bg-[#F7F8FB] border border-slate-200 rounded-md px-3 py-2 text-slate-900 break-all">
                    {sanitizeInput(sampleInput) || '(empty after stripping unsafe markup)'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 mb-1">Formula-safe CSV cell output</p>
                  <p className="font-mono bg-[#F7F8FB] border border-slate-200 rounded-md px-3 py-2 text-slate-900 break-all">
                    {escapeCsvCell(sanitizeInput(sampleInput))}
                  </p>
                </div>
              </div>
            </div>

            {/* Hostinger Deployment & Security Checklist */}
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              <div className="px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Hostinger Production Security Checklist
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Track completion before pointing ignitedrivingacademy.com to live traffic.
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#1B43B8]">
                  {completedCount}/{checklist.length}
                </span>
              </div>
              {checklist.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-3.5 px-5 py-4 cursor-pointer hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => onToggleChecklist(item.id)}
                    className="w-4 h-4 mt-1 accent-[#1B43B8] shrink-0"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {item.title}{' '}
                      <span className="text-xs font-normal text-slate-400">· {item.layer}</span>
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.detail}</p>
                  </div>
                </label>
              ))}
            </div>

            {/* Copyable Hostinger .htaccess production config */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Production Hostinger .htaccess Header Template
                </h2>
                <button
                  type="button"
                  onClick={copySnippet}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B43B8] hover:underline"
                >
                  {copiedHtaccess ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedHtaccess ? 'Copied' : 'Copy snippet'}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-800 bg-[#F7F8FB] overflow-x-auto leading-relaxed">
                {HOSTINGER_HTACCESS}
              </pre>
            </div>

            {/* DNS Email Authentication & Off-Site Backup Guide */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  DNS Email Deliverability (SPF, DKIM &amp; DMARC) &amp; Off-Site SQLite Backups
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add these TXT records in Hostinger DNS Zone Editor so learner booking emails reach inboxes instead of spam, and keep an off-site copy of your SQLite ledger.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="bg-[#F7F8FB] border border-slate-200 rounded-lg p-3 space-y-1">
                  <p className="font-mono font-bold text-[#0F276F]">1. SPF TXT Record</p>
                  <p className="font-mono text-[11px] text-slate-700 break-all">
                    v=spf1 include:_spf.mail.hostinger.com ~all
                  </p>
                </div>
                <div className="bg-[#F7F8FB] border border-slate-200 rounded-lg p-3 space-y-1">
                  <p className="font-mono font-bold text-[#0F276F]">2. DKIM Signature</p>
                  <p className="text-slate-600">
                    Enable Hostinger Email DKIM keys in hPanel (creates two CNAME / TXT selector records).
                  </p>
                </div>
                <div className="bg-[#F7F8FB] border border-slate-200 rounded-lg p-3 space-y-1">
                  <p className="font-mono font-bold text-[#0F276F]">3. DMARC TXT Record</p>
                  <p className="font-mono text-[11px] text-slate-700 break-all">
                    _dmarc · v=DMARC1; p=quarantine; rua=mailto:admin@ignitedrivingacademy.com
                  </p>
                </div>
              </div>
              <div className="bg-slate-900 text-slate-100 rounded-lg p-3 text-xs font-mono overflow-x-auto">
                Nightly SQLite hot backup command: sqlite3 data/ignite.db ".backup '/tmp/ignite-backup.db'" &amp;&amp; gzip -f /tmp/ignite-backup.db
              </div>
            </div>
          </div>
        )}

        {tab === 'scheduling' && (
          <div className="space-y-6">
            <SmartSchedulingPanel
              staffToken={staffToken}
              instructors={instructors}
              date={lessons[0]?.date || new Date().toISOString().slice(0, 10)}
              onOpenDiary={() => onNavigate('diary')}
            />
            <AvailabilityRulesPanel
              staffToken={staffToken}
              onAuthExpired={onAuthExpired}
              instructors={instructors}
              defaultDate={lessons[0]?.date}
            />
          </div>
        )}

        {tab === 'academy' && (
          <AcademyModeControlsPanel
            staffToken={staffToken}
            onAuthExpired={onAuthExpired}
          />
        )}

        {tab === 'payments' && (
          <BankTransfersPaymentsPanel
            staffToken={staffToken}
            onAuthExpired={onAuthExpired}
          />
        )}

        {tab === 'governance' && (
          <EnterpriseGovPanel
            staffToken={staffToken}
            onAuthExpired={onAuthExpired}
            settings={settings}
            instructors={instructors}
            onAppliedSettings={(applied) => onUpdateSettings(applied)}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}
