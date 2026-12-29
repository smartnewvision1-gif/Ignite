export type WorkspaceView = 'public' | 'book' | 'staff' | 'operations' | 'diary' | 'admin' | 'staging';

export type UserRole = 'owner' | 'admin' | 'instructor' | 'customer';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  postcode?: string;
  role: UserRole;
  instructorId?: string | null;
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

export interface CmsRevisionRecord {
  id: string;
  version: number;
  note: string;
  publishedBy: string;
  publishedAt: string;
  snapshot: SiteSettings;
}

export interface BackupSnapshotRecord {
  id: string;
  fileName: string;
  sha256: string;
  bytes: number;
  integrityStatus: 'verified' | 'failed';
  createdAt: string;
  verifiedAt: string;
}

export interface RefundRequestRecord {
  id: string;
  bookingId: string;
  userEmail: string;
  requestType: '14_day_unused_refund' | '24h_notice_cancellation' | 'emergency_waiver';
  reason: string;
  status: 'pending_review' | 'approved_refund' | 'approved_credit' | 'declined';
  createdAt: string;
}

export interface ReceiptDispatchRecord {
  id: string;
  bookingId: string;
  recipientEmail: string;
  deliveryMode: 'resend' | 'stored_receipt_copy';
  subject: string;
  sentAt: string;
}

export type PaymentReminderStage = '5_days' | '3_days_deadline' | '48_hours';

export interface PaymentReminderRecord {
  id: string;
  bookingId: string;
  recipientEmail: string;
  stage: PaymentReminderStage;
  deliveryMode: 'resend' | 'stored_reminder_copy';
  subject: string;
  sentAt: string;
}

export type OperationsTab =
  | 'students'
  | 'skills'
  | 'payroll'
  | 'finance'
  | 'dvla'
  | 'reports'
  | 'notifications'
  | 'settings';

export type DvsaSkillLevel = 0 | 1 | 2 | 3 | 4 | 5;

export type TransmissionType = 'Manual' | 'Automatic' | 'Intensive';

export type LessonPackageId =
  | 'single1'
  | 'single1_5'
  | 'single2'
  | 'block5'
  | 'block10'
  | 'block20'
  | 'offer_taster'
  | 'offer_beginner'
  | 'offer_bank_holiday'
  | 'intensive10'
  | 'intensive20'
  | 'intensive30'
  | 'intensive40'
  | 'test_hire_2'
  | 'test_hire_2_5';

export type LessonPackageGroup = 'single' | 'block' | 'offer' | 'intensive' | 'test_hire';

export type LegalDocId = 'terms' | 'privacy' | 'cookies';

export interface LessonPackage {
  id: LessonPackageId;
  group: LessonPackageGroup;
  name: string;
  subtitle?: string;
  audience: string;
  hours: number;
  basePrice: number;
  wasPrice?: number;
  savingsNote?: string;
  promoEligible?: boolean;
  featured?: boolean;
  highlights: string[];
}

export interface LessonDebriefRecord {
  id: string;
  date: string;
  whatWentWell: string;
  focusNextLesson: string;
  testReadyScore: number;
  /** Strictly private instructor note — never sent to WhatsApp or public read-only progress view. */
  instructorPrepBriefing?: string;
  createdBy?: string;
  createdAt: string;
}

export interface Student {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsappPhone?: string;
  postcode: string;
  transmission: TransmissionType;
  instructorId: string;
  nextSlot: string;
  hoursCompleted: number;
  hoursBooked: number;
  hourlyRate?: number;
  amountPaid?: number;
  lastPaymentReminderAt?: string;
  dvsaSkills?: Record<string, DvsaSkillLevel>;
  lastAiSkillsSummary?: string;
  lastInstructorPrepBriefing?: string;
  lessonDebriefs?: LessonDebriefRecord[];
  progressShareToken?: string;
  progressPinHash?: string;
  progressPinEnabled?: boolean;
  attendanceRate: number;
  syllabusProgress: number;
  readinessScore: number;
  status: 'Active' | 'Test Ready' | 'Paused';
}

export interface Instructor {
  id: string;
  name: string;
  adiBadge: string;
  grade: string;
  zones: string;
  transmission: string;
  vehicle: string;
  vehicleReg: string;
  hourlyRate: number;
  hoursThisMonth: number;
  passRate: number;
  rating: number;
  payrollStatus: 'Pending' | 'Approved' | 'Paid';
  email?: string;
  phone?: string;
  status?: 'Active' | 'Paused' | 'Onboarding' | 'Suspended';
  franchiseModel?: 'Weekly Flat' | 'Percentage Split' | 'Independent';
  franchiseFeeWeekly?: number;
  commissionPct?: number;
  weeksBilled?: number;
  franchisePaidGbp?: number;
  franchiseStatus?: 'Paid' | 'Due' | 'Exempt (Owner)';
  carOwnership?: 'Academy Dual-Control' | 'Instructor Owned';
  adiExpiryDate?: string;
  dbsChecked?: boolean;
}

export interface LessonSlot {
  id: string;
  date: string;
  time: string;
  durationHours: number;
  studentId: string;
  instructorId: string;
  pickupAddress: string;
  postcode: string;
  dropoffAddress?: string;
  dropoffPostcode?: string;
  entryType?: 'lesson' | 'block' | 'break';
  transmission: TransmissionType;
  focusTopic: string;
  mockTestDaysAway: number | null;
  status: 'Scheduled' | 'En Route' | 'Completed' | 'Cancelled';
  dispatchSent: boolean;
  lastRecap?: string;
  travelEstimatedMinutes?: number;
  travelBufferBeforeMinutes?: number;
  travelSource?: string;
  trafficNoticeSentAt?: string;
  trafficNoticeMessage?: string;
}

export interface SlotOverrideRecord {
  id: string;
  instructorId: string;
  date: string;
  time: string;
  durationHours: number;
  mode: 'open' | 'closed';
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface SchedulingConfig {
  earliestStartTime: string;
  latestFinishTime: string;
  advanceNoticeDays: number;
  autoReleaseShortNoticeEmptySlots: boolean;
  showPreferredTimeSlot?: boolean;
  blockedDates: string[];
  slotOverrides: SlotOverrideRecord[];
  updatedAt: string;
  updatedBy?: string;
}

export interface FinancialEntry {
  id: string;
  date: string;
  time?: string;
  instructorId?: string;
  instructorName?: string;
  studentId?: string;
  studentName?: string;
  hours?: number;
  description: string;
  category: 'Lesson Income' | 'Fleet & Fuel' | 'Insurance' | 'DVLA Fee' | 'Marketing' | 'Payroll';
  type: 'Income' | 'Expense';
  amount: number;
  status: 'Paid' | 'Outstanding';
  reference: string;
}

export interface DvlaCandidate {
  id: string;
  studentName: string;
  provisionalNumber: string;
  theoryStatus: 'Passed' | 'Booked' | 'Preparing';
  theoryScore?: string;
  practicalDate: string;
  testCentre: string;
  feeAmount: number;
  feeReceipt: string;
  reminderSent: boolean;
}

export interface OfferToggles {
  offer_taster: boolean;
  offer_beginner: boolean;
  offer_bank_holiday: boolean;
}

export type SocialPlatformId =
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'google'
  | 'whatsapp'
  | 'x';

export interface SocialLinks {
  facebook: string;
  instagram: string;
  tiktok: string;
  youtube: string;
  google: string;
  whatsapp: string;
  x: string;
  webhookUrl: string;
}

export interface SiteSettings {
  heroHeadline: string;
  heroSubheadline: string;
  leadInstructorName: string;
  phoneNumber: string;
  googleRating: number;
  googleReviewCount: number;
  googleReviewsUrl: string;
  socialLinks: SocialLinks;
  announcementText: string;
  showAnnouncementBanner: boolean;
  studentDiscountEnabled: boolean;
  promoDealsEnabled: boolean;
  offerToggles: OfferToggles;
  promoCode: string;
  discountPct: number;
  autoApplyStudentDiscount: boolean;
  automatedDvlaSms: boolean;
  autoBookingPush: boolean;
  showTheorySimulator: boolean;
  manualLessonsEnabled: boolean;
  automaticLessonsEnabled: boolean;
  intensiveCoursesEnabled: boolean;
  showTestDayHire: boolean;
  showRoundaboutsGuide: boolean;
  showReviewsSection: boolean;
  showExaminerSheet: boolean;
  showPracticalTestGuide?: boolean;
  showFaqSection: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  defaultHourlyRate: number;
  mockTestIntervalDays: number;
  canonicalUrl: string;
  seoTitle: string;
  seoDescription: string;
  ogTitle: string;
  ogDescription: string;
  gaMeasurementId?: string;
  businessEmail?: string;
  bankTransferEnabled?: boolean;
  autoSendBankDetailsOnConfirm?: boolean;
  bankName?: string;
  bankAccountName?: string;
  bankSortCode?: string;
  bankAccountNumber?: string;
  bankReferenceHint?: string;
  pricingOverrides?: Partial<Record<LessonPackageId, number>>;
}

export interface PassMediaPost {
  id: string;
  passNumber?: number;
  mediaType: 'image' | 'video';
  mimeType: string;
  fileName: string;
  mediaKey: string;
  imageUrl?: string;
  learnerName: string;
  testCentre: string;
  transmission: TransmissionType;
  resultBadge: string;
  caption: string;
  hashtags: string;
  dateLabel: string;
  platforms: SocialPlatformId[];
  sharedPlatforms: SocialPlatformId[];
  webhookSent?: boolean;
}

export interface GoogleReviewItem {
  id: string;
  reviewerName: string;
  rating: 5 | 4;
  dateLabel: string;
  testCentre: string;
  comment: string;
  instructorReply?: string;
  sourceLabel: string;
  photoDataUrl?: string;
}

export interface ReviewScreenshotItem {
  id: string;
  caption: string;
  imageDataUrl: string;
  uploadedAt: string;
}

export type PushCategory = 'lesson' | 'dispatch' | 'dvla' | 'booking';
export type PushPlatform = 'web' | 'ios' | 'android';

export interface NotificationRule {
  id: string;
  category: PushCategory;
  name: string;
  description: string;
  enabled: boolean;
  triggerTiming: string;
  channels: PushPlatform[];
  template: string;
}

export interface NotificationItem {
  id: string;
  category: PushCategory;
  title: string;
  body: string;
  recipient: string;
  channels: PushPlatform[];
  createdAt: string;
  read: boolean;
}

export interface DeviceSubscription {
  id: string;
  label: string;
  platform: PushPlatform;
  owner: string;
  enabled: boolean;
  lastActive: string;
}

export interface BookingRecord {
  id: string;
  studentName: string;
  email: string;
  phone: string;
  postcode: string;
  pickupAddress?: string;
  transmission: TransmissionType;
  packageLabel: string;
  hours: number;
  lessonDate: string;
  lessonTime?: string;
  instructorId?: string;
  travelEstimatedMinutes?: number;
  travelBufferMinutes?: number;
  travelSource?: string;
  basePrice: number;
  discountAmount: number;
  subtotalAmount?: number;
  cardFeeAmount?: number;
  totalAmount: number;
  promoApplied: boolean;
  status: 'pending' | 'paid' | 'confirmed' | 'cancelled' | 'completed';
  paymentMethod: 'stripe_checkout' | 'bank_or_direct';
  stripeSessionId?: string;
  checkoutUrl?: string | null;
  stripeHostedReady: boolean;
  adminCopyEmail?: string;
  adminCopySummary?: string;
  bankDetailsEmailSent?: boolean;
  bankDetailsEmailMessage?: string;
  createdAt: string;
}

export interface ServerBooking {
  id: string;
  name: string;
  phone: string;
  email: string;
  postcode: string;
  pickupAddress?: string;
  transmission: string;
  packageId: string;
  packageLabel: string;
  hours: number;
  lessonDate: string;
  lessonTime?: string;
  instructorId?: string;
  travelEstimatedMinutes?: number;
  travelBufferMinutes?: number;
  travelSource?: string;
  student: boolean;
  studentVerified: boolean;
  amountPence: number;
  discountPence: number;
  subtotalPence?: number;
  cardFeePence?: number;
  status: 'pending' | 'paid' | 'confirmed' | 'cancelled' | 'completed';
  paymentMethod: 'stripe_checkout' | 'bank_or_direct';
  stripeSession: string;
  createdAt: string;
}

export interface TheoryQuestion {
  id: string;
  category: string;
  prompt: string;
  signKey?: 'give-way' | 'no-overtaking' | 'national-speed' | 'mini-roundabout' | 'school-crossing';
  options: string[];
  correctIndex: number;
  explanation: string;
  highwayCodeRef: string;
}

export interface HazardClip {
  id: 'residential-cyclist' | 'school-bus' | 'wet-dual-carriageway';
  title: string;
  roadType: string;
  speedMph: number;
  durationSec: number;
  windowStartSec: number;
  windowEndSec: number;
  hazardLabel: string;
  examinerFeedback: string;
}

export interface SecurityChecklistItem {
  id: string;
  layer: string;
  title: string;
  detail: string;
  hostingerReady: boolean;
  checked: boolean;
}

// --- Master Three-Phase Expansion & Multi-Method Payment Types ---

export type OperationalPhase = 'phase_1' | 'phase_2' | 'phase_3';
export type Phase1BookingMode =
  | 'option_a_request'
  | 'option_b_manual_live'
  | 'option_c_auto_live';

export type MultiPaymentMethod =
  | 'bank_transfer_bacs'
  | 'stripe_card'
  | 'cash'
  | 'prepaid_wallet';

export type PaymentStatus =
  | 'awaiting_payment'
  | 'payment_notification_received'
  | 'awaiting_verification'
  | 'partially_paid'
  | 'verified_paid'
  | 'payment_failed'
  | 'refunded'
  | 'cancelled';

export type VerificationStatus = 'unverified' | 'pending_review' | 'verified' | 'rejected';

export type LearnerApprovalStatus =
  | 'new_registration'
  | 'awaiting_approval'
  | 'approved'
  | 'established'
  | 'restricted'
  | 'suspended';

export interface AcademySettings {
  id: string;
  operationalPhase: OperationalPhase;
  phase1BookingMode: Phase1BookingMode;
  pauseNewBookings: boolean;
  pauseReason: string;
  pauseMessage: string;
  advanceNoticeDays: number;
  minGapMinutes: number;
  travelBufferMinutes: number;
  manualHoldHours: number;
  autoHoldMinutes: number;
  cancelNoticeHours: number;
  newLearnerApprovalRequired: boolean;
  timezone: 'Europe/London';
  diaryPrivateByDefault: boolean;
  bacsEnabledSingle: boolean;
  bacsEnabledPackage: boolean;
  cashEnabledSingle: boolean;
  cashEnabledPackage: boolean;
  stripeEnabledSingle: boolean;
  stripeEnabledPackage: boolean;
  stripeMode: 'test' | 'live';
  stripeConnected: boolean;
  stripeWebhookVerifiedAt?: string | null;
  bankDetailsVisibility: 'after_approval' | 'authenticated_checkout';
  defaultInstructorId: string;
  updatedAt: string;
  updatedBy: string;
}

export interface BookingModeHistoryEntry {
  id: string;
  previousPhase?: OperationalPhase | null;
  newPhase: OperationalPhase;
  previousSubmode?: Phase1BookingMode | null;
  newSubmode?: Phase1BookingMode | null;
  pauseChangedTo?: boolean | null;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface BankAccountConfig {
  businessAccountName: string;
  bankName: string;
  accountHolderName: string;
  sortCode: string;
  accountNumber: string;
  paymentInstructions: string;
  referenceInstructions: string;
  updatedAt: string;
  updatedBy: string;
}

export interface PolicyVersionRecord {
  id: string;
  versionCode: string;
  title: string;
  cancellationNoticeHours: number;
  statutoryCoolingOffDays: number;
  summaryText: string;
  fullTermsText: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface LearnerApprovalProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  postcode: string;
  approvalStatus: LearnerApprovalStatus;
  autoBookingApproved: boolean;
  approvedBy?: string | null;
  approvedAt?: string | null;
  assignedInstructorId: string;
  privateNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyBookingRequest {
  id: string;
  learnerEmail: string;
  learnerName: string;
  phone: string;
  postcode: string;
  pickupAddress: string;
  dropoffLocation: string;
  instructorId: string;
  packageId: string;
  packageLabel: string;
  durationMinutes: number;
  preferredDate: string;
  preferredTimeRange: string;
  selectedStartTime: string;
  transmission: string;
  amountDuePence: number;
  submittedPhase: OperationalPhase;
  submittedSubmode: Phase1BookingMode;
  policyVersionId: string;
  requestStatus:
    | 'pending'
    | 'approved_awaiting_payment'
    | 'confirmed'
    | 'declined'
    | 'alternative_offered'
    | 'expired'
    | 'cancelled';
  alternativeDate?: string | null;
  alternativeTime?: string | null;
  ownerNote: string;
  holdExpiresAt?: string | null;
  travelEstimatedMin?: number | null;
  requiredGapMin?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  paymentReference: string;
  bookingId?: string | null;
  bookingRequestId?: string | null;
  packagePurchaseId?: string | null;
  learnerEmail: string;
  learnerName: string;
  instructorId: string;
  method: MultiPaymentMethod;
  amountDuePence: number;
  amountReceivedPence: number;
  refundedPence: number;
  currency: 'GBP';
  paymentStatus: PaymentStatus;
  verificationStatus: VerificationStatus;
  receivedDate?: string | null;
  reservationDeadline?: string | null;
  latePaymentFlag: boolean;
  stripeSessionId?: string | null;
  privateNote: string;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentNotificationRecord {
  id: string;
  paymentId: string;
  paymentReference: string;
  learnerEmail: string;
  claimedAmountPence: number;
  transferDate?: string | null;
  senderReferenceUsed: string;
  learnerNote: string;
  receiptFilename: string;
  reviewStatus: 'pending' | 'verified' | 'rejected';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNote: string;
  createdAt: string;
}

export interface PackagePurchaseRecord {
  id: string;
  learnerEmail: string;
  learnerName: string;
  instructorId: string;
  packageId: string;
  packageLabel: string;
  purchasedMinutes: number;
  usedMinutes: number;
  refundedMinutes: number;
  pricePence: number;
  paymentReference: string;
  status: 'awaiting_payment' | 'active' | 'exhausted' | 'refunded' | 'expired' | 'cancelled';
  policyVersionId: string;
  purchasedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditLedgerEntry {
  id: string;
  idempotencyKey: string;
  packagePurchaseId?: string | null;
  learnerEmail: string;
  bookingId?: string | null;
  entryType:
    | 'purchase_credit'
    | 'lesson_deduction'
    | 'cancellation_return'
    | 'refund_debit'
    | 'owner_adjustment'
    | 'complimentary_credit';
  deltaMinutes: number;
  balanceAfterMinutes: number;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface AcademyRefundRecord {
  id: string;
  paymentId?: string | null;
  bookingId?: string | null;
  packagePurchaseId?: string | null;
  learnerEmail: string;
  refundType:
    | 'full'
    | 'partial'
    | 'unused_package_credit'
    | 'lesson_specific'
    | 'instructor_cancellation'
    | 'statutory_14_day';
  amountPence: number;
  calculationSummary: string;
  originalMethod: MultiPaymentMethod;
  status: 'pending' | 'processing' | 'completed' | 'declined';
  reason: string;
  processedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LegalConsentRecord {
  id: string;
  learnerEmail: string;
  bookingId?: string | null;
  packagePurchaseId?: string | null;
  policyVersionId: string;
  consentType:
    | 'terms_acceptance'
    | 'early_start_14day_request'
    | 'early_start_acknowledgement'
    | 'statutory_14day_cancellation'
    | 'marketing_opt_in';
  granted: boolean;
  statementText: string;
  createdAt: string;
}

export interface ComplaintRecord {
  id: string;
  learnerEmail: string;
  learnerName: string;
  bookingId?: string | null;
  subject: string;
  details: string;
  status: 'open' | 'acknowledged' | 'investigating' | 'resolved' | 'closed';
  responseText: string;
  handledBy?: string | null;
  acknowledgedAt?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerOverrideRecord {
  id: string;
  category: 'booking' | 'diary' | 'payment' | 'cancellation';
  action: string;
  targetRef: string;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  reason: string;
  adminActor: string;
  createdAt: string;
}

export interface WaitingListRecord {
  id: string;
  learnerEmail: string;
  learnerName: string;
  postcode: string;
  preferredInstructorId?: string | null;
  transmission: string;
  preferredDays: string;
  preferredTimeRange: string;
  status: 'waiting' | 'notified' | 'booked' | 'removed';
  createdAt: string;
}

