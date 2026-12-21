import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Bell,
  BookOpen,
  CalendarClock,
  Car,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  Laptop,
  Lock,
  MapPin,
  Menu,
  Navigation,
  Phone,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  GoogleReviewItem,
  Instructor,
  LegalDocId,
  LessonPackage,
  PassMediaPost,
  ReviewScreenshotItem,
  SiteSettings,
  TransmissionType,
} from '../types';
import {
  HOT_OFFER_PACKAGES,
  INTENSIVE_PACKAGES,
  LESSON_PACKAGES,
  SERVICE_AREAS,
  SINGLE_LESSON_PACKAGES,
  TEST_DAY_HIRE_PACKAGES,
} from '../data/seedData';
import { BAYTON_ROAD_TEST_CENTRE } from '../data/roundaboutsData';
import { ACADEMY_ASSETS } from '../lib/assets';
import type { BrowserPushPermission } from '../lib/push';
import { isCoventryPostcode, sanitizeInput } from '../lib/sanitize';
import { SafeImage } from './SafeImage';
import { AiToolsHub } from './AiToolsHub';
import { TheoryTestSimulator } from './TheoryTestSimulator';
import { RoundaboutsGuide } from './RoundaboutsGuide';
import { PracticalTestGuideSection } from './PracticalTestGuideSection';
import { ExaminerMarkingSheetSection } from './ExaminerMarkingSheetSection';
import { ReviewsSection } from './ReviewsSection';
import { PassGallerySection } from './PassGallerySection';
import { EnquiryContactSection } from './EnquiryContactSection';
import {
  AboutAcademySection,
  DvsaNewsSection,
  JoinTeamSection,
  LearnersHubSection,
} from './AcademyExtrasSections';
import { FaqSection } from './FaqSection';
import { LocalGuidesSection } from './LocalGuidesSection';
import { FloatingContactActions } from './FloatingContactActions';
import { SocialLinksRow } from './SocialIcons';

interface PublicWebsiteProps {
  settings: SiteSettings;
  instructors: Instructor[];
  reviews: GoogleReviewItem[];
  reviewScreenshots: ReviewScreenshotItem[];
  passPosts: PassMediaPost[];
  promoActive: boolean;
  onTogglePromo: (active: boolean) => void;
  onOpenReviewsAdmin: () => void;
  onOpenGalleryAdmin: () => void;
  staffUnlocked: boolean;
  onOpenCheckout: (opts: {
    packageId: LessonPackage['id'];
    postcode: string;
    transmission: TransmissionType;
    promoApplied: boolean;
  }) => void;
  onOpenConcierge: () => void;
  onApplyOgFromAi: (ogTitle: string, ogDescription: string) => void;
  pushPermission: BrowserPushPermission;
  onEnableWebPush: () => void;
  onOpenLegalDoc: (doc: LegalDocId) => void;
  onOpenCustomerPortal: () => void;
  activeGuideSlug?: string | null;
  onSelectGuide?: (slug: string | null) => void;
}

const DOWNLOAD_PLATFORMS = [
  {
    id: 'ios',
    name: 'iOS App',
    meta: 'iPhone & iPad · iOS 16+',
    detail: 'Instant lesson pickup alerts, theory flashcards, and digital progress logbook.',
    icon: Smartphone,
  },
  {
    id: 'android',
    name: 'Android App',
    meta: 'Google Play · Android 10+',
    detail: 'Real-time dispatch notifications, hazard clip drills, and instructor updates.',
    icon: Smartphone,
  },
  {
    id: 'macos',
    name: 'macOS Desktop',
    meta: 'Apple Silicon & Intel · macOS 13+',
    detail: 'Large-screen theory test practice, hazard perception clips, and booking receipts.',
    icon: Laptop,
  },
  {
    id: 'windows',
    name: 'Windows 11',
    meta: '64-bit MSIX · Windows 11',
    detail: 'Native desktop lesson reminders, DVLA exam prep, and receipt archive.',
    icon: Laptop,
  },
];

export function PublicWebsite({
  settings,
  instructors,
  reviews,
  reviewScreenshots,
  passPosts,
  promoActive,
  onTogglePromo,
  onOpenReviewsAdmin,
  onOpenGalleryAdmin,
  staffUnlocked,
  onOpenCheckout,
  onOpenConcierge,
  onApplyOgFromAi,
  pushPermission,
  onEnableWebPush,
  onOpenLegalDoc,
  onOpenCustomerPortal,
  activeGuideSlug = null,
  onSelectGuide,
}: PublicWebsiteProps) {
  const manualOn = settings.manualLessonsEnabled !== false;
  const autoOn = settings.automaticLessonsEnabled === true;
  const intensiveOn = settings.intensiveCoursesEnabled !== false;
  const rawTransmissions: TransmissionType[] = [
    ...(manualOn ? (['Manual'] as const) : []),
    ...(autoOn ? (['Automatic'] as const) : []),
    ...(intensiveOn ? (['Intensive'] as const) : []),
  ];
  const availableTransmissions: TransmissionType[] =
    rawTransmissions.length > 0 ? rawTransmissions : ['Manual'];
  const defaultLessonTransmission: TransmissionType = manualOn
    ? 'Manual'
    : autoOn
      ? 'Automatic'
      : 'Manual';

  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [postcode, setPostcode] = useState('');
  const [postcodeSubmittedError, setPostcodeSubmittedError] = useState(false);
  const [transmission, setTransmission] = useState<TransmissionType>(() => availableTransmissions[0]);
  const [downloadedPlatform, setDownloadedPlatform] = useState<string | null>(null);
  const [openResources, setOpenResources] = useState<{
    roundabouts: boolean;
    practicalTest: boolean;
    theory: boolean;
  }>({ roundabouts: false, practicalTest: false, theory: false });

  useEffect(() => {
    if (!availableTransmissions.includes(transmission)) {
      setTransmission(availableTransmissions[0]);
    }
  }, [manualOn, autoOn, intensiveOn, transmission]);

  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;
  const effectivePromoActive = false;
  const trimmedPostcode = sanitizeInput(postcode, 14).trim().toUpperCase();
  const hasTypedPostcode = trimmedPostcode.length > 0;
  const postcodeIsValidCoventry = hasTypedPostcode && isCoventryPostcode(trimmedPostcode);
  const showOutsidePickupMessage =
    (hasTypedPostcode && !postcodeIsValidCoventry) || (postcodeSubmittedError && !postcodeIsValidCoventry);

  const activeHotOffers = settings.promoDealsEnabled
    ? HOT_OFFER_PACKAGES.filter((pkg) => {
        if (pkg.id === 'offer_taster') return settings.offerToggles.offer_taster;
        if (pkg.id === 'offer_beginner') return settings.offerToggles.offer_beginner;
        if (pkg.id === 'offer_bank_holiday') return settings.offerToggles.offer_bank_holiday;
        return true;
      })
    : [];

  function effectivePrice(pkg: LessonPackage): number {
    return pkg.basePrice;
  }

  function formatGbp(amount: number): string {
    return Number.isInteger(amount)
      ? `£${amount.toLocaleString('en-GB')}`
      : `£${amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function blockSavingsLabel(pkg: LessonPackage): string {
    if (pkg.id === 'block10') return 'Save £3/hr vs single lessons';
    if (pkg.id === 'block20') return 'Save £4/hr vs single lessons';
    return 'Best value per hour';
  }

  function handleInstantBook(e: React.FormEvent) {
    e.preventDefault();
    if (!isCoventryPostcode(trimmedPostcode)) {
      setPostcodeSubmittedError(true);
      return;
    }
    setPostcodeSubmittedError(false);
    onOpenCheckout({
      packageId: transmission === 'Intensive' ? 'intensive20' : 'block10',
      postcode: trimmedPostcode,
      transmission,
      promoApplied: false,
    });
  }

  function handleDownloadPackage(id: string, name: string) {
    setDownloadedPlatform(id);
    window.setTimeout(() => {
      setDownloadedPlatform((prev) => (prev === id ? null : prev));
    }, 3200);
    const content = [
      `Ignite Driving Academy — ${name}`,
      `Serving Coventry (CV1–CV6 pick-up only), Warwick & Nuneaton routes`,
      `Portal URL: ${settings.canonicalUrl}`,
      ...(settings.studentDiscountEnabled
        ? [`Promotional Offer: ${settings.discountPct}% off block bookings for verified students, paid in full (ID required)`]
        : []),
      `Install Tip: Open the academy web URL in Safari (iOS), Chrome (Android), or Edge/Chrome (macOS & Windows 11) and select "Install App" or "Add to Home Screen" for lesson push alerts.`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ignite-${id}-companion.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7FB] text-slate-900">
      {/* Slim announcement strip (scrolls out of view naturally so sticky header stays <= 56px) */}
      {settings.showAnnouncementBanner && !bannerDismissed && (
        <div className="bg-[#040B20] border-b border-[#F2C144]/25 text-slate-100 text-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
            <p className="text-slate-200">
              {!settings.studentDiscountEnabled && /10%|IGNITE10|STUDENT10/i.test(settings.announcementText)
                ? 'Coventry CV1–CV6 pick-up only · 2 hrs lesson recommended (£65.00) · Best value per hour on 5, 10 & 20-hour blocks.'
                : settings.announcementText}
            </p>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss announcement"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-300 hover:text-white shrink-0 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Slim Sticky Top Bar (max 56px tall) */}
      <header className="sticky top-0 z-30 h-14 max-h-[56px] bg-gradient-to-r from-[#0E132E] via-[#10183B] to-[#0B122E] border-b border-[#F2C144]/40 shadow-[0_10px_28px_-12px_rgba(4,10,29,0.75)]">
        <div className="max-w-7xl mx-auto h-full pl-1 pr-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3">
          <a
            href="#top"
            aria-label="Ignite Driving Academy home"
            className="flex-1 xl:flex-initial min-w-0 h-full min-h-[44px] flex items-center overflow-hidden group"
          >
            <img
              src={ACADEMY_ASSETS.headerLogo}
              alt="Ignite Driving Academy — Ignite Your Independence"
              className="h-full max-h-[55px] w-auto max-w-full object-contain object-left scale-[1.08] origin-left [mask-image:linear-gradient(to_right,black_88%,transparent)] transition-transform duration-300 group-hover:scale-[1.11]"
            />
            <span
              aria-hidden="true"
              className="block xl:hidden flex-1 h-px ml-1.5 mr-1 bg-gradient-to-r from-[#F2C144]/45 via-[#F2C144]/15 to-transparent"
            />
          </a>

          <nav className="hidden xl:flex items-center gap-5 text-base font-semibold text-slate-100" aria-label="Primary">
            <a href="#top" className="nav-link-luxury min-h-[44px] inline-flex items-center hover:text-[#FAE392] whitespace-nowrap shrink-0">
              Home
            </a>
            <a href="#pricing" className="nav-link-luxury min-h-[44px] inline-flex items-center hover:text-[#FAE392] whitespace-nowrap shrink-0">
              Courses
            </a>
            <a href="#learners-hub" className="nav-link-luxury min-h-[44px] inline-flex items-center hover:text-[#FAE392] whitespace-nowrap shrink-0">
              Learners hub
            </a>
            <a href="#roundabouts" className="nav-link-luxury min-h-[44px] inline-flex items-center hover:text-[#FAE392] whitespace-nowrap shrink-0">
              Roundabouts
            </a>
            <a href="#faq" className="nav-link-luxury min-h-[44px] inline-flex items-center hover:text-[#FAE392] whitespace-nowrap shrink-0">
              FAQ
            </a>
            <a href="#enquiry" className="nav-link-luxury min-h-[44px] inline-flex items-center hover:text-[#FAE392] whitespace-nowrap shrink-0">
              Contact us
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={phoneHref}
              aria-label={`Call Ignite Driving Academy on ${settings.phoneNumber}`}
              className="w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#FAE392] bg-white/10 hover:bg-white/20 border border-[#F2C144]/45 transition-colors shrink-0"
            >
              <Phone className="w-5 h-5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() =>
                onOpenCheckout({
                  packageId: 'block10',
                  postcode,
                  transmission,
                  promoApplied: effectivePromoActive,
                })
              }
              className="book-lesson-pop min-h-[44px] px-4 sm:px-5 text-base font-bold tracking-wide text-white rounded-xl whitespace-nowrap shrink-0"
            >
              Book
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle full navigation menu"
              aria-expanded={mobileMenuOpen}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 sm:px-4 text-base font-bold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
              <span className="hidden sm:inline">{mobileMenuOpen ? 'Close' : 'Menu'}</span>
            </button>
          </div>
        </div>

        {/* Full Scrollable Site Directory Dropdown (all sections + Client/Learner Login) */}
        {mobileMenuOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 top-14 bg-slate-950/40 z-30"
            />
            <div className="relative max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 z-40">
              <div
                role="menu"
                aria-label="Full site navigation menu"
                className="gold-rule-top absolute right-3 sm:right-6 lg:right-8 top-2 w-[calc(100vw-1.5rem)] sm:w-[38rem] md:w-[44rem] max-h-[calc(100vh-4.5rem)] overflow-y-auto overscroll-contain rounded-2xl bg-gradient-to-b from-[#112E8A] via-[#091A4F] to-[#040B22] text-white border border-[#F2C144]/40 shadow-[0_28px_64px_-18px_rgba(2,6,23,0.88)] p-4 sm:p-5 space-y-4 z-40"
              >
                <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-white/15">
                  <div>
                    <p className="text-[13px] font-mono uppercase tracking-[0.05em] text-[#FAE392]">
                      Ignite Driving Academy · Full Directory
                    </p>
                    <p className="text-sm text-slate-200 mt-0.5">
                      Jump directly to any section or open your Client/Learner account
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-200 hover:text-white hover:bg-white/10"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenCustomerPortal();
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-base font-bold bg-[#F2C144]/18 text-[#FAE392] border border-[#F2C144]/45 hover:bg-[#F2C144]/28 transition-colors text-left"
                >
                  <span className="flex items-start gap-2.5 min-w-0">
                    <UserCheck className="w-5 h-5 text-[#F2C144] shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate">Client/Learner Login</span>
                      <span className="block text-[13px] font-normal text-slate-200">
                        Create account · Sign in · Lessons taken · Paid email receipts · Hours remaining · DVSA 27 skills · Refunds
                      </span>
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 opacity-90 shrink-0" aria-hidden="true" />
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { label: 'Home & Hero Overview', href: '#top', highlight: true, show: true },
                    { label: 'Courses & Lesson Prices', href: '#pricing', show: true },
                    { label: '3-Day Payment Policy', href: '#payment-policy', show: true },
                    { label: 'Intensive Crash Courses', href: '#intensive', show: intensiveOn },
                    { label: 'Test Day Car Hire (£65 / £82)', href: '#test-day-hire', show: settings.showTestDayHire !== false },
                    { label: 'Learners Hub & Portal Link', href: '#learners-hub', show: true },
                    { label: 'Roundabout Aerial Guide', href: '#roundabouts', show: settings.showRoundaboutsGuide !== false },
                    { label: 'How Practical Test Works (~40 Mins)', href: '#practical-test-guide', show: settings.showPracticalTestGuide !== false },
                    { label: 'Show Me, Tell Me Questions (21 Q&As)', href: '#show-me-tell-me', show: settings.showPracticalTestGuide !== false },
                    { label: "Examiner's Marking Sheet (DL25)", href: '#examiner-sheet', show: settings.showExaminerSheet !== false },
                    { label: `Google Reviews (${settings.googleReviewCount})`, href: '#reviews', show: settings.showReviewsSection !== false },
                    { label: 'Pass Photo & Video Gallery', href: '#gallery', show: true },
                    { label: 'DVLA Theory & Hazard Test', href: '#theory-simulator', show: settings.showTheorySimulator },
                    { label: 'Areas Covered & Bayton Rd Map', href: '#test-centre', show: true },
                    { label: 'About Ignite', href: '#about', show: true },
                    { label: 'Join Our Team (ADIs)', href: '#join-team', show: true },
                    { label: 'DVSA Official News', href: '#dvsa-news', show: true },
                    { label: 'Coventry Areas & Driving Guides (9)', href: '#guides', show: true },
                    { label: 'Frequently Asked Questions (FAQ)', href: '#faq', show: settings.showFaqSection !== false },
                    { label: 'Enquiry Form', href: '#enquiry', show: true },
                    { label: 'Contact Us & Phone', href: '#contact', show: true },
                    { label: 'Get the App (iOS / Android)', href: '#get-app', show: true },
                  ]
                    .filter((item) => item.show)
                    .map((item) => (
                      <a
                        key={item.label}
                        href={item.href}
                        role="menuitem"
                        onClick={() => setMobileMenuOpen(false)}
                        className={`min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-xl text-base font-semibold transition-colors ${
                          item.highlight
                            ? 'bg-white/12 text-white border border-white/20'
                            : 'bg-white/5 text-slate-100 hover:bg-white/14 hover:text-white border border-white/10'
                        }`}
                      >
                        <span className="truncate pr-2">{item.label}</span>
                        <ArrowRight className="w-4 h-4 opacity-70 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenConcierge();
                    }}
                    className="min-h-[44px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-base font-semibold bg-[#1B43B8]/35 hover:bg-[#1B43B8]/55 text-white border border-[#F2C144]/40 transition-colors text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
                      <span className="truncate">Ask Alisha (AI Assistant)</span>
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0 opacity-90" aria-hidden="true" />
                  </button>

                  <a
                    href="https://www.gov.uk/government/publications/national-standard-for-driver-and-rider-training"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[44px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-base font-semibold bg-white/10 hover:bg-white/15 text-[#FAE392] border border-[#F2C144]/35 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <BookOpen className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
                      <span className="truncate">National Standard for Driver and Rider Training (GOV.UK)</span>
                    </span>
                    <ExternalLink className="w-4 h-4 shrink-0 opacity-90" aria-hidden="true" />
                  </a>
                </div>

                <div className="pt-2.5 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenCheckout({
                        packageId: 'block10',
                        postcode,
                        transmission,
                        promoApplied: false,
                      });
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-base font-bold text-white bg-[#1B43B8] hover:bg-[#2250E8] border border-white/20 transition-colors"
                  >
                    Book Lesson Online Now
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                  <a
                    href={phoneHref}
                    role="menuitem"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-base font-mono font-bold text-[#050D26] bg-gradient-to-r from-[#D99B16] via-[#F8D468] to-[#D49617] hover:brightness-105 transition shadow-md"
                  >
                    <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Call {settings.phoneNumber}
                  </a>
                </div>
              </div>
            </div>
          </>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* Signature Obsidian Midnight-Sapphire Hero Showcase */}
        <section className="ignite-luxury-hero overflow-hidden text-white border-b border-[#F2C144]/25">
          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 sm:pt-12 sm:pb-16 md:pt-14 md:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-slate-200">
                    <a
                      href="#reviews"
                      className="min-h-[44px] inline-flex items-center gap-1 font-semibold text-white hover:text-[#FAE392] tabular-nums transition-colors"
                    >
                      <Star className="w-4 h-4 fill-[#F2C144] text-[#F2C144]" aria-hidden="true" />
                      {settings.googleRating.toFixed(1)} Google ({settings.googleReviewCount} reviews)
                    </a>
                    <span className="text-[#F2C144]/75" aria-hidden="true">·</span>
                    <span className="font-mono text-[13px] font-semibold tracking-[0.05em] text-[#FAE392]">
                      DVSA Approved Driving Instructor (ADI)
                    </span>
                  </div>

                  <h1 className="font-display font-extrabold tracking-[-0.03em] text-white text-[clamp(2.15rem,4.1vw,3.5rem)] leading-[1.06]">
                    {settings.heroHeadline}
                  </h1>

                  <p className="text-base md:text-[17px] text-slate-200 leading-relaxed max-w-xl">
                    {settings.heroSubheadline}
                  </p>
                </div>

                {/* Key Hero Bullets */}
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm font-semibold text-white">
                  {[
                    { icon: BadgeCheck, text: 'DVSA ADI · Client-centred coaching' },
                    { icon: ClipboardList, text: '2-hour lessons recommended' },
                    { icon: Award, text: '14-day refund on unused hours' },
                    { icon: Check, text: 'Clear 24-hour cancellation' },
                  ].map(({ icon: Icon, text }) => (
                    <li
                      key={text}
                      className="gold-hairline-card rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 leading-[1.4]"
                    >
                      <span className="w-7 h-7 rounded-lg bg-[#F2C144]/15 border border-[#F2C144]/30 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                      </span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>

                {/* Primary Hero CTAs */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCheckout({
                          packageId: 'single2',
                          postcode,
                          transmission,
                          promoApplied: effectivePromoActive,
                        })
                      }
                      className="book-btn-flash-amber min-h-[44px] w-full py-3 px-4 text-sm sm:text-[15px] font-extrabold tracking-tight rounded-xl leading-tight"
                    >
                      Book a 2-hour lesson – £65
                    </button>
                    <a
                      href={phoneHref}
                      className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm sm:text-[15px] font-bold text-white bg-white/[0.1] hover:bg-white/[0.16] border border-[#F2C144]/45 hover:border-[#FAE392]/75 backdrop-blur-md rounded-xl shadow-[0_12px_28px_-14px_rgba(0,0,0,0.65)] transition-all leading-tight text-center"
                    >
                      <Phone className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
                      <span>Call / WhatsApp {settings.phoneNumber}</span>
                    </a>
                  </div>
                  <p className="text-[13px] text-slate-300">
                    Free cancellation with 24+ hours&rsquo; notice · Taster sessions from £45
                  </p>
                </div>

                {/* Compact Courses & Prices Jump Strip */}
                <a
                  href="#pricing"
                  className="group gold-hairline-card min-h-[44px] flex items-center justify-between gap-4 rounded-xl px-4 py-3.5"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#F8D468] to-[#C98E0C] text-[#050D26] flex items-center justify-center shrink-0 shadow-md">
                      <BookOpen className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-bold text-white group-hover:text-[#FAE392] transition-colors">
                        Courses and prices · 14-day unused refund
                      </p>
                      <p className="text-[13px] text-slate-300">
                        Lessons from £{settings.defaultHourlyRate}/hr · Binley, Earlsdon, Allesley &amp; Coventry CV1–CV6
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="w-5 h-5 text-[#F2C144] shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </a>
              </div>

              {/* Single HTML-Text Hero Showcase Banner (rendered ONCE on home hero with text as real DOM HTML) */}
              <div className="lg:col-span-6 order-first lg:order-last">
                <div className="gold-rule-top rounded-2xl overflow-hidden bg-[#040B20] hero-crest-plinth border border-[#F2C144]/40">
                  <div className="relative overflow-hidden bg-[#040B20]">
                    <SafeImage
                      src={ACADEMY_ASSETS.heroFrontBanner}
                      alt="Ignite Driving Academy Coventry — dual-control blue training cars, glass academy centre, and Coventry skyline"
                      className="w-full aspect-video object-cover object-center"
                      loading="eager"
                      fetchPriority="high"
                      fallbackTitle="Ignite Driving Academy Coventry"
                    />
                  </div>

                  <div className="p-5 sm:p-6 space-y-4 bg-gradient-to-b from-[#07143A] to-[#040B20] text-white">
                    <div>
                      <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.05em] text-[#FAE392]">
                        IGNITE DRIVING ACADEMY · IGNITE YOUR INDEPENDENCE
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1">
                        Learn, Drive and Succeed
                      </h2>
                      <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-[1.5]">
                        Independent, client-centred driving lessons in Coventry with DVSA Approved Driving Instructor{' '}
                        <strong className="text-white">{settings.leadInstructorName}</strong>.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {[
                        {
                          title: 'Expert Instruction',
                          body: 'Calm, structured coaching focused on the 27 official DVSA skills.',
                        },
                        {
                          title: 'High First-Time Pass Rate',
                          body: `Proven results — see our ${settings.googleRating.toFixed(1)} Google rating and real pupil reviews.`,
                        },
                        {
                          title: 'Safe & Confident Drivers',
                          body: 'Skills for life, not just the test. Dual-control car for complete safety.',
                        },
                        {
                          title: 'Flexible 2-Hour Lessons',
                          body: 'Recommended length for real progress. Clear pricing and 14-day refund.',
                        },
                      ].map((item) => (
                        <div
                          key={item.title}
                          className="rounded-xl bg-white/8 border border-[#F2C144]/30 px-3.5 py-3 flex items-start gap-2.5"
                        >
                          <Check className="w-4 h-4 text-[#F2C144] shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white leading-snug">{item.title}</p>
                            <p className="text-[13px] text-slate-300 mt-0.5 leading-snug">{item.body}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCheckout({
                            packageId: 'block10',
                            postcode,
                            transmission,
                            promoApplied: effectivePromoActive,
                          })
                        }
                        className="book-btn-flash-amber min-h-[44px] flex-1 px-4 py-2.5 rounded-xl text-base font-extrabold whitespace-nowrap"
                      >
                        Book a lesson
                      </button>
                      <a
                        href={phoneHref}
                        aria-label={`Tap to call ${settings.phoneNumber}`}
                        className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/25 text-base font-mono font-bold text-white transition-colors whitespace-nowrap"
                      >
                        <Phone className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
                        Call {settings.phoneNumber}
                      </a>
                    </div>
                    <p className="text-[13px] text-slate-300 text-center">
                      CV1–CV6 door-to-door pick-up · Free cancellation with 24+ hours&rsquo; notice
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-width Instant Postcode Checker & Booking Console */}
            <form
              onSubmit={handleInstantBook}
              className="hero-booking-console mt-10 p-4 sm:p-5 lg:p-6 rounded-2xl grid grid-cols-1 md:grid-cols-12 gap-4 items-end text-slate-900"
            >
              <div className="md:col-span-4">
                <label htmlFor="hero-postcode" className="block text-[13px] font-mono font-semibold uppercase tracking-[0.05em] text-slate-600 mb-1.5">
                  Pick-up postcode checker (Coventry CV1–CV6)
                </label>
                <input
                  id="hero-postcode"
                  type="text"
                  value={postcode}
                  onChange={(e) => {
                    setPostcode(e.target.value);
                    if (postcodeSubmittedError) setPostcodeSubmittedError(false);
                  }}
                  placeholder="e.g. CV3 2AB"
                  className="w-full min-h-[44px] px-4 py-2.5 bg-[#F6F7FB] border border-slate-300 rounded-xl text-base font-mono font-semibold uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/25 focus:border-[#1B43B8] transition-all"
                />
              </div>

              <div className="md:col-span-5">
                <span className="block text-[13px] font-mono font-semibold uppercase tracking-[0.05em] text-slate-600 mb-1.5">
                  Transmission &amp; pace
                </span>
                <div
                  className={`grid gap-1 p-1 bg-[#EEF1F7] rounded-xl border border-slate-200/80 ${
                    availableTransmissions.length === 1
                      ? 'grid-cols-1'
                      : availableTransmissions.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                  }`}
                >
                  {availableTransmissions.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTransmission(mode)}
                      className={`min-h-[44px] py-2 text-base font-semibold rounded-lg transition-all whitespace-nowrap ${
                        transmission === mode
                          ? 'bg-[#0A1B4D] text-white shadow-sm'
                          : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-3 space-y-1">
                <button
                  type="submit"
                  className="book-lesson-pop min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-bold text-white rounded-xl whitespace-nowrap"
                >
                  Book Lesson
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <p className="text-[13px] text-slate-600 text-center">
                  Free cancellation 24+ hrs before.
                </p>
              </div>

              {postcodeIsValidCoventry && (
                <p role="status" className="md:col-span-12 text-base font-bold text-emerald-700">
                  Pick-up available
                </p>
              )}

              {showOutsidePickupMessage && (
                <p role="status" className="md:col-span-12 text-base font-semibold text-amber-800">
                  Outside pick-up area. Warwick and Nuneaton are available for tests and practice only. Call 0786 66 77 66 7.
                </p>
              )}

              <p className="md:col-span-12 text-sm text-slate-600 -mt-1 leading-[1.5]">
                <strong className="text-[#061133]">All lessons start in Coventry (pick-up Coventry CV1–CV6 only):</strong>{' '}
                Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave &amp; Willenhall —{' '}
                <strong className="text-[#AD7508]">2 hrs lesson recommended (2hrs recommended).</strong>
              </p>
            </form>
          </div>
        </section>

        {/* Transparent Pricing Overview + Full Lesson Prices & Offers */}
        <section id="pricing" className="py-20 md:py-28 bg-[#F6F7FB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl space-y-2.5">
                <p className="eyebrow-luxury text-[#AD7508]">
                  Lessons start in Coventry (CV1–CV6 pick-up only) · Split payment on intensives
                </p>
                <h2 className="text-3xl sm:text-4xl md:text-[2.75rem] font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
                  Transparent Pricing
                </h2>
                <p className="text-base text-slate-600 leading-[1.55]">
                  Clear rates with no hidden fees. Single lessons &amp; blocks paid upfront; intensive courses can be split into 2 equal payments. 14-day cancellation right on unused hours.
                </p>
              </div>

              {settings.studentDiscountEnabled && (
                <div className="bg-white border border-[#F2C144]/60 rounded-xl px-5 py-4 text-sm text-slate-700 max-w-md shadow-xs leading-[1.5]">
                  <p className="font-mono text-[13px] uppercase tracking-[0.05em] font-bold text-[#AD7508]">
                    Promotional Offer
                  </p>
                  <p className="font-bold text-[#061133] mt-0.5">
                    Verified Student Block Offer ({settings.discountPct}% Off)
                  </p>
                  <p className="text-slate-600 mt-1">
                    {settings.discountPct}% off block bookings for verified students, paid in full (ID required).
                  </p>
                </div>
              )}
            </div>

            {/* Quick 4-Card Transparent Pricing Summary (Swipeable on Mobile) */}
            <div className="mb-12">
              <p className="sm:hidden text-[12px] font-semibold uppercase tracking-[0.05em] text-[#1B43B8] mb-2">
                Swipe cards to compare →
              </p>
              <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-3 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:overflow-visible sm:grid sm:grid-cols-2 lg:grid-cols-4">
                {([
                  {
                    id: 'single1',
                    title: '1 Hour Lesson',
                    price: '£34',
                    note: 'Best for short top-ups',
                    featured: false,
                  },
                  {
                    id: 'single2',
                    title: '2 Hour Lesson (Recommended)',
                    price: '£65',
                    note: 'Best value for real progress',
                    featured: true,
                  },
                  {
                    id: 'block10',
                    title: '10 Hour Block',
                    price: '£310',
                    note: 'Save £3 per hour',
                    featured: false,
                  },
                  {
                    id: 'offer_taster',
                    title: 'Taster Session',
                    price: '£45',
                    note: '1.5 hours – ideal for beginners',
                    featured: false,
                  },
                ] as const).map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() =>
                      onOpenCheckout({
                        packageId: card.id,
                        postcode,
                        transmission,
                        promoApplied: effectivePromoActive && card.id === 'block10',
                      })
                    }
                    className={`min-w-[78%] sm:min-w-0 shrink-0 snap-start text-left rounded-2xl p-5 transition-all flex flex-col justify-between gap-3 ${
                      card.featured
                        ? 'bg-gradient-to-br from-[#0B1F5C] to-[#050E2B] text-white border-2 border-[#F2C144]/75 shadow-[0_18px_40px_-16px_rgba(6,17,51,0.55)] hover:translate-y-[-2px]'
                        : 'luxury-light-card luxury-card-hover text-[#061133]'
                    }`}
                  >
                    <div>
                      <p
                        className={`text-sm font-bold leading-snug ${
                          card.featured ? 'text-[#FAE392]' : 'text-[#061133]'
                        }`}
                      >
                        {card.title}
                      </p>
                      <p
                        className={`text-3xl font-extrabold font-mono tabular-nums mt-2 ${
                          card.featured ? 'text-white' : 'text-[#061133]'
                        }`}
                      >
                        {card.price}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span
                        className={`text-[13px] leading-snug ${
                          card.featured ? 'text-slate-200' : 'text-slate-600'
                        }`}
                      >
                        {card.note}
                      </span>
                      <ArrowRight
                        className={`w-4 h-4 shrink-0 ${
                          card.featured ? 'text-[#F2C144]' : 'text-[#1B43B8]'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                ))}
              </div>
              <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <a
                  href="#all-packages"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0A1B4D] hover:bg-[#1B43B8] text-white text-sm sm:text-base font-bold transition-colors self-start"
                >
                  View all packages &amp; prices
                  <ArrowRight className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                </a>
                <p className="text-[13px] text-slate-600 font-medium">
                  Free cancellation with 24+ hours&rsquo; notice · CV1–CV6 pick-up only
                </p>
              </div>
            </div>

            <div
              id="all-packages"
              className={`grid grid-cols-1 gap-7 items-stretch scroll-mt-20 ${
                activeHotOffers.length > 0 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
              }`}
            >
              {/* Column 1: Single Lessons */}
              <div className="bg-white border border-slate-200 shadow-sm rounded-2xl overflow-hidden flex flex-col">
                <div className="bg-gradient-to-br from-[#0B1F5C] to-[#050E2B] text-white px-6 py-5 border-b border-[#F2C144]/35">
                  <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#FAE392] mb-1">
                    Pay as you learn
                  </p>
                  <h3 className="font-display text-2xl font-bold tracking-tight">Single lessons</h3>
                  <p className="text-sm text-slate-200 mt-1 leading-[1.45]">
                    Pay per session. 2-hour lesson recommended.
                  </p>
                </div>
                <div className="bg-white flex-1 flex flex-col p-3 gap-2">
                  {SINGLE_LESSON_PACKAGES.map((pkg) => {
                    const isRecommended = pkg.id === 'single2';
                    const singleTitle =
                      pkg.id === 'single1'
                        ? '1-hour lesson'
                        : pkg.id === 'single1_5'
                          ? '1.5-hour lesson'
                          : '2-hour lesson';
                    return (
                      <div
                        key={pkg.id}
                        className={`p-4 sm:p-5 flex-1 flex items-center justify-between gap-4 transition-colors leading-[1.45] rounded-xl ${
                          isRecommended
                            ? 'border-2 border-[#E0A92A] bg-[#FFFDF5] shadow-[0_6px_18px_-10px_rgba(224,169,42,0.5)]'
                            : 'border border-transparent border-b-slate-200 rounded-none last:border-b-0 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <p className="text-lg sm:text-xl font-bold text-[#061133] leading-tight">
                            {singleTitle}
                          </p>
                          {isRecommended && (
                            <span className="inline-block rounded-md bg-[#F6E6A9] text-[#5C4100] px-2.5 py-0.5 text-xs font-bold tracking-wide">
                              Recommended
                            </span>
                          )}
                          <p className="text-sm text-slate-600 leading-[1.45]">{pkg.audience}</p>
                        </div>
                        <div className="flex flex-col items-end shrink-0 gap-2">
                          <span className="text-2xl sm:text-[1.75rem] font-extrabold font-mono tabular-nums text-[#061133] leading-none">
                            {formatGbp(pkg.basePrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenCheckout({
                                packageId: pkg.id,
                                postcode,
                                transmission: transmission === 'Intensive' ? defaultLessonTransmission : transmission,
                                promoApplied: false,
                              })
                            }
                            className="min-h-[44px] min-w-[96px] px-5 py-2.5 text-base font-bold text-[#061133] bg-[#DFB953] hover:bg-[#D1A93E] rounded-xl transition-colors whitespace-nowrap"
                          >
                            Book
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Column 2: Block Bookings */}
              <div className="bg-white border border-slate-200 shadow-sm rounded-2xl overflow-hidden flex flex-col">
                <div className="bg-gradient-to-br from-[#0B1F5C] to-[#050E2B] text-white px-6 py-5 border-b border-[#F2C144]/35">
                  <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#FAE392] mb-1">
                    Save more per hour
                  </p>
                  <h3 className="font-display text-2xl font-bold tracking-tight">Block bookings</h3>
                  <p className="text-sm text-slate-200 mt-1 leading-[1.45]">
                    Best value per hour — 5, 10 and 20-hour packs. Save £2 to £4 per hour.
                  </p>
                </div>
                <div className="bg-white flex-1 flex flex-col p-3 gap-2">
                  {LESSON_PACKAGES.map((pkg) => {
                    const price = effectivePrice(pkg);
                    const perHour = price / pkg.hours;
                    const blockTitle = `${pkg.hours}-hour block`;
                    return (
                      <div
                        key={pkg.id}
                        className={`p-4 sm:p-5 flex-1 flex items-center justify-between gap-4 transition-colors leading-[1.45] ${
                          pkg.featured
                            ? 'bg-[#FFFDF5] border border-[#E0A92A]/55 rounded-xl'
                            : 'border border-transparent border-b-slate-200 last:border-b-0 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <p className="text-lg sm:text-xl font-bold text-[#061133] leading-tight">
                            {blockTitle}
                          </p>
                          {pkg.featured && (
                            <span className="inline-block rounded-md bg-[#F6E6A9] text-[#5C4100] px-2.5 py-0.5 text-xs font-bold tracking-wide">
                              Most popular
                            </span>
                          )}
                          <p className="text-sm text-slate-600 leading-[1.45]">
                            <span className="font-mono tabular-nums font-semibold text-slate-700">
                              {formatGbp(Number(perHour.toFixed(2)))}/hr
                            </span>{' '}
                            · {blockSavingsLabel(pkg)}
                          </p>
                        </div>
                        <div className="flex flex-col items-end shrink-0 gap-2">
                          <span className="text-2xl sm:text-[1.75rem] font-extrabold font-mono tabular-nums text-[#061133] leading-none">
                            £{price.toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenCheckout({
                                packageId: pkg.id,
                                postcode,
                                transmission: transmission === 'Intensive' ? defaultLessonTransmission : transmission,
                                promoApplied: false,
                              })
                            }
                            className="min-h-[44px] min-w-[116px] px-5 py-2.5 text-base font-bold text-[#061133] bg-[#DFB953] hover:bg-[#D1A93E] rounded-xl transition-colors whitespace-nowrap"
                          >
                            Book block
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Column 3: Hot Offers (controlled by Admin promotional toggles) */}
              {activeHotOffers.length > 0 && (
                <div className="bg-white border border-slate-200 shadow-sm rounded-2xl overflow-hidden flex flex-col">
                  <div className="bg-gradient-to-br from-[#0B1F5C] to-[#050E2B] text-white px-6 py-5 border-b border-[#F2C144]/35">
                    <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#FAE392] mb-1">
                      Limited release
                    </p>
                    <h3 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2">
                      <span>Hot offers</span>
                      <img
                        src={ACADEMY_ASSETS.hotOffersGif}
                        alt="Hot offers animated flame"
                        width={24}
                        height={24}
                        loading="lazy"
                        decoding="async"
                        className="w-6 h-6 shrink-0"
                      />
                    </h3>
                    <p className="text-sm text-slate-200 mt-1 leading-[1.45]">
                      Introductory and seasonal deals while slots last.
                    </p>
                  </div>
                  <div className="bg-white flex-1 flex flex-col p-3 gap-2">
                    {activeHotOffers.map((pkg) => (
                      <div
                        key={pkg.id}
                        className={`p-4 sm:p-5 flex-1 flex items-center justify-between gap-4 transition-colors leading-[1.45] ${
                          pkg.id === 'offer_beginner'
                            ? 'bg-[#FFFDF5] border border-[#E0A92A]/55 rounded-xl'
                            : 'border border-transparent border-b-slate-200 last:border-b-0 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <p className="text-lg sm:text-xl font-bold text-[#061133] leading-tight">
                            {pkg.name}
                          </p>
                          {pkg.savingsNote && (
                            <span className="inline-block rounded-md bg-[#F6E6A9] text-[#5C4100] px-2.5 py-0.5 text-xs font-bold tracking-wide">
                              {pkg.savingsNote}
                            </span>
                          )}
                          <p className="text-sm text-slate-600 leading-[1.45]">{pkg.subtitle}</p>
                        </div>
                        <div className="flex flex-col items-end shrink-0 gap-1.5">
                          <span className="text-2xl sm:text-[1.75rem] font-extrabold font-mono tabular-nums text-[#061133] leading-none">
                            {formatGbp(pkg.basePrice)}
                          </span>
                          {pkg.wasPrice && (
                            <span className="text-[12px] font-mono tabular-nums text-slate-500 line-through leading-none">
                              Was {formatGbp(pkg.wasPrice)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenCheckout({
                                packageId: pkg.id,
                                postcode,
                                transmission: transmission === 'Intensive' ? defaultLessonTransmission : transmission,
                                promoApplied: false,
                              })
                            }
                            className="min-h-[44px] min-w-[96px] mt-0.5 px-5 py-2.5 text-base font-bold text-[#061133] bg-[#DFB953] hover:bg-[#D1A93E] rounded-xl transition-colors whitespace-nowrap"
                          >
                            Claim
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3-Day Payment Policy Explainer Card */}
            <div
              id="payment-policy"
              className="mt-10 gold-rule-top bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs leading-[1.5]"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                <div className="max-w-xl space-y-2">
                  <p className="eyebrow-luxury text-[#AD7508]">
                    Payment Policy · Clear Booking Rules
                  </p>
                  <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#061133]">
                    How our 3-day payment policy confirms your booking
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenLegalDoc('terms')}
                  className="min-h-[44px] inline-flex items-center text-base font-semibold text-[#1B43B8] hover:underline self-start lg:self-center shrink-0"
                >
                  View Full Terms &amp; Cancellation Policy →
                </button>
              </div>
              <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-[#F7F8FB] border border-slate-200 space-y-1.5 leading-[1.5]">
                  <p className="text-base font-bold text-[#061133] inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                    Provisional Slot Request
                  </p>
                  <p className="text-base text-slate-600">
                    You can submit a booking request anytime without immediate payment, but your slot is{' '}
                    <strong className="text-slate-900">provisional</strong> and{' '}
                    <strong className="text-slate-900">not confirmed or guaranteed until paid</strong>.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F7F8FB] border border-slate-200 space-y-1.5 leading-[1.5]">
                  <p className="text-base font-bold text-[#061133] inline-flex items-center gap-1.5">
                    <CalendarClock className="w-4 h-4 text-[#AD7508]" aria-hidden="true" />
                    Automated 5d · 3d · 48h Reminders
                  </p>
                  <p className="text-base text-slate-600">
                    Automated email reminders fire at <strong className="text-slate-900">5 days</strong>,{' '}
                    <strong className="text-slate-900">3 days (payment deadline)</strong>, and{' '}
                    <strong className="text-slate-900">48 hours prior</strong> to remind you to confirm your slot.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F7F8FB] border border-slate-200 space-y-1.5 leading-[1.5]">
                  <p className="text-base font-bold text-[#061133] inline-flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                    24+ Hours Full Refund / Reschedule
                  </p>
                  <p className="text-base text-slate-600">
                    Confirmed bookings cancelled <strong className="text-slate-900">24+ hours ahead</strong> receive a{' '}
                    <strong className="text-slate-900">full refund or free reschedule</strong>. Late cancellation inside 24 hours: full charge for the entire duration of the lesson, No Refund.
                  </p>
                </div>
              </div>
            </div>

            <div className="text-sm text-slate-600 mt-6 pt-4 border-t border-slate-200/80 space-y-2.5 leading-[1.5]">
              <p>
                <strong className="text-[#061133]">14-Day Cancellation Right:</strong> You can cancel your booking or package within 14 days of purchase and receive a refund of any lessons not yet taken. If you ask us to start lessons within the 14 days, we&apos;ll deduct the proportionate cost of lessons already delivered (e.g. if you take 2 hours of a 10-hour block, we refund the remaining 8 hours at the block rate). Refunds go to your original payment method within 14 days of your cancellation.
              </p>
              <p>
                <strong className="text-[#061133]">Changing or cancelling a lesson:</strong> Give at least 24 hours&apos; notice to change, refund or credit a lesson. Under 24 hours&apos; notice, or if you aren&apos;t at the pick-up point within 15 minutes of the agreed time, the full lesson fee is charged. We may waive this for genuine emergencies. To cancel, message or call{' '}
                <a href={phoneHref} className="font-mono font-semibold text-[#1B43B8] hover:underline">
                  {settings.phoneNumber}
                </a>
                .
              </p>
              <p>
                <strong className="text-[#061133]">Fitness, Eyesight &amp; Photography Policies:</strong> Learners must bring a valid UK provisional licence, read a number plate at 20 metres (wearing glasses/lenses if needed), wear suitable footwear, and be fit to drive. Pass/milestone photography is entirely voluntary and only published with separate permission (parent/guardian permission for under-18s).{' '}
                <span className="font-semibold text-slate-900">Credit card charges may apply for all payment methods.</span>{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegalDoc('terms')}
                  className="min-h-[44px] inline-flex items-center text-base text-[#1B43B8] font-semibold underline underline-offset-2 hover:text-[#0A1B4D]"
                >
                  Read full Terms, Refund &amp; Safety Policies
                </button>
              </p>
            </div>
          </div>
        </section>

        {/* Intensive Course Prices (10 / 20 / 30 / 40 Hours — Paid in Full) */}
        {intensiveOn && (
        <section id="intensive" className="py-20 md:py-26 border-t border-slate-200/80 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12 space-y-2.5">
              <p className="eyebrow-luxury text-[#1B43B8]">
                Fast-track crash courses · Pay in full or split into 2 payments (50/50)
              </p>
              <h2 className="text-3xl sm:text-4xl md:text-[2.65rem] font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
                Intensive Course Prices.
              </h2>
              <p className="text-base text-slate-600 leading-[1.5] pt-1">
                All intensive courses start in Coventry (pick-up Coventry CV1–CV6 only). Spread the cost easily: pay in full or split into two equal payments (50% deposit to reserve your dates, 50% balance before day 1).
              </p>
            </div>

            <p className="sm:hidden text-[12px] font-semibold uppercase tracking-[0.05em] text-[#1B43B8] mb-2">
              Swipe intensive packages →
            </p>
            <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-3 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:overflow-visible sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-6 items-stretch">
              {INTENSIVE_PACKAGES.map((pkg) => (
                <div
                  key={pkg.id}
                  className={`min-w-[82%] sm:min-w-0 shrink-0 snap-start rounded-2xl p-6 sm:p-7 flex flex-col justify-between luxury-card-hover leading-[1.5] ${
                    pkg.featured
                      ? 'ignite-obsidian-band gold-rule-top text-white border border-[#F2C144]/50 shadow-[0_26px_58px_-22px_rgba(4,10,29,0.68)]'
                      : 'luxury-light-card text-slate-900'
                  }`}
                >
                  <div>
                    <p
                      className={`font-mono text-[13px] font-semibold uppercase tracking-[0.05em] ${
                        pkg.featured ? 'text-[#FAE392]' : 'text-[#AD7508]'
                      }`}
                    >
                      {pkg.hours} hours{pkg.featured ? ' · Most booked' : ''}
                    </p>
                    <h3
                      className={`text-lg font-bold mt-1.5 tracking-tight ${
                        pkg.featured ? 'text-white' : 'text-[#061133]'
                      }`}
                    >
                      {pkg.name}
                    </h3>
                    <p
                      className={`text-sm mt-1 min-h-[2.5rem] leading-[1.5] ${
                        pkg.featured ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {pkg.audience}
                    </p>
                    <div
                      className={`mt-5 pb-5 border-b flex items-baseline justify-between gap-2 ${
                        pkg.featured ? 'border-white/15' : 'border-slate-100'
                      }`}
                    >
                      <span
                        className={`text-3xl font-extrabold font-mono tabular-nums ${
                          pkg.featured ? 'gold-text-gradient' : 'text-[#061133]'
                        }`}
                      >
                        {formatGbp(pkg.basePrice)}
                      </span>
                      <span
                        className={`text-[13px] font-mono tabular-nums ${
                          pkg.featured ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        £{(pkg.basePrice / pkg.hours).toFixed(0)}/hr
                      </span>
                    </div>
                    <ul
                      className={`mt-5 space-y-2.5 text-sm ${
                        pkg.featured ? 'text-slate-200' : 'text-slate-700'
                      }`}
                    >
                      {pkg.highlights.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <Check
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              pkg.featured ? 'text-[#F2C144]' : 'text-[#1B43B8]'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-7 space-y-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCheckout({
                          packageId: pkg.id,
                          postcode,
                          transmission: 'Intensive',
                          promoApplied: false,
                        })
                      }
                      className={`min-h-[44px] w-full py-3 px-4 text-base font-bold rounded-xl whitespace-nowrap ${
                        pkg.featured ? 'book-btn-flash-amber font-extrabold' : 'book-btn-flash-dark text-white'
                      }`}
                    >
                      Book {pkg.hours} hrs ({formatGbp(pkg.basePrice)})
                    </button>
                    <p className={`text-[13px] text-center ${pkg.featured ? 'text-slate-300' : 'text-slate-600'}`}>
                      Free cancellation 24+ hrs before.
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-sm text-slate-600 mt-6 leading-[1.5]">
              Intensive courses can be paid in full or split into 2 equal payments (50% deposit to lock dates, 50% balance before day 1).{' '}
              <span className="font-semibold text-slate-900">Credit card charges may apply for all payment methods.</span>
            </p>
          </div>
        </section>
        )}

        {/* Test Day Car Hire — Exclusively for Ignite Driving Academy Learners */}
        {settings.showTestDayHire !== false && (
        <section id="test-day-hire" className="py-20 md:py-26 border-t border-slate-200/80 bg-[#F6F7FB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-12">
              <div className="max-w-2xl space-y-2.5">
                <p className="eyebrow-luxury text-[#AD7508]">
                  Exclusively for Ignite learners · 2 hours minimum
                </p>
                <h2 className="text-3xl sm:text-4xl md:text-[2.65rem] font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
                  Test Day Car Hire.
                </h2>
                <p className="text-base text-slate-600 leading-[1.5] pt-1">
                  Use your familiar dual-controlled tuition car on practical test day. All hires start in Coventry (CV1–CV6 pick-up only — we can take you to Warwick or Nuneaton for your test only, with no pick-up from Warwick or Nuneaton). Standard pricing applies when leaving close to the test centre — book and pay upfront below.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#061133] border border-[#F2C144]/40 text-[#FAE392] text-[13px] font-mono font-semibold uppercase tracking-[0.05em] self-start lg:self-auto shrink-0 shadow-sm">
                <Lock className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
                Current Ignite Learners Only
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-7">
              {TEST_DAY_HIRE_PACKAGES.map((pkg) => (
                <div
                  key={pkg.id}
                  className={`gold-rule-top rounded-2xl bg-white overflow-hidden flex flex-col justify-between luxury-card-hover leading-[1.5] ${
                    pkg.featured
                      ? 'border border-[#1B43B8]/55 ring-1 ring-[#F2C144]/40 shadow-[0_22px_54px_-22px_rgba(15,39,111,0.32)]'
                      : 'luxury-light-card'
                  }`}
                >
                  <div>
                    <div
                      className={`px-7 py-6 flex items-center justify-between gap-4 border-b border-[#F2C144]/35 ${
                        pkg.featured
                          ? 'bg-gradient-to-r from-[#1639A6] via-[#1E4AD1] to-[#0E266E] text-white'
                          : 'bg-gradient-to-r from-[#061133] via-[#0F276F] to-[#081745] text-white'
                      }`}
                    >
                      <div>
                        <p className="font-mono text-[13px] uppercase tracking-[0.05em] text-[#FAE392] mb-1">
                          {pkg.featured ? 'Recommended slot' : 'Minimum hire'}
                        </p>
                        <h3 className="font-display text-xl font-bold tracking-tight">{pkg.hours} Hours Test Hire</h3>
                        <p className="text-sm text-slate-200 mt-0.5">{pkg.subtitle}</p>
                      </div>
                      <span className="text-4xl font-extrabold font-mono tabular-nums gold-text-gradient shrink-0">
                        {formatGbp(pkg.basePrice)}
                      </span>
                    </div>
                    <div className="p-7">
                      <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.05em] text-[#1B43B8] mb-4">
                        {pkg.audience}
                      </p>
                      <ul className="space-y-3 text-base text-slate-700">
                        {pkg.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#1B43B8] shrink-0 mt-1" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="px-7 pb-7 space-y-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCheckout({
                          packageId: pkg.id,
                          postcode,
                          transmission: transmission === 'Intensive' ? defaultLessonTransmission : transmission,
                          promoApplied: false,
                        })
                      }
                      className={`min-h-[44px] w-full py-3.5 px-5 text-base font-bold rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                        pkg.featured ? 'book-lesson-pop text-white' : 'book-btn-flash-amber font-extrabold'
                      }`}
                    >
                      Book &amp; Pay {pkg.hours} hrs ({formatGbp(pkg.basePrice)})
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <p className="text-[13px] text-slate-600 text-center">
                      Free cancellation 24+ hrs before.
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 luxury-light-card border-[#F2C144]/45 rounded-xl p-5 flex items-start gap-3.5 leading-[1.5]">
              <ShieldAlert className="w-5 h-5 text-[#AD7508] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm text-slate-700">
                <strong className="text-[#061133]">Important conditions:</strong> Strictly available to existing Ignite Driving Academy learners taking regular lessons — no external test hires. Prices cover the 2-hour minimum (£65) or 2.5-hour slot (£82) leaving close to the test centre (DVSA test fee not included). Please confirm instructor availability and test readiness before booking. Your instructor reserves the right to withhold the car on safety grounds. Late cancellation inside 24 hours: full charge for the entire duration of the lesson, No Refund — call or msg on {settings.phoneNumber} direct or on WhatsApp.{' '}
                <strong className="text-[#061133]">Credit card charges may apply for all payment methods.</strong>{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegalDoc('terms')}
                  className="min-h-[44px] inline-flex items-center text-base text-[#1B43B8] font-semibold underline underline-offset-2 hover:text-[#0A1B4D]"
                >
                  Read full Terms &amp; Conditions
                </button>
                .
              </p>
            </div>
          </div>
        </section>
        )}

        {/* Learners Hub Quick-Jump Section */}
        <LearnersHubSection
          settings={settings}
          onOpenLegalDoc={onOpenLegalDoc}
          onOpenConcierge={onOpenConcierge}
          onOpenCustomerPortal={onOpenCustomerPortal}
        />

        {/* Coventry Resource Hub — Deep Educational Guides in Collapsible Accordions */}
        <section id="resource-hub" className="py-12 md:py-16 border-t border-slate-200/80 bg-[#F6F7FB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <p className="eyebrow-luxury text-[#1B43B8]">
                  Coventry Learning Resource Hub
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.025em] text-[#061133]">
                  Local Roundabouts, Test Guide &amp; Theory Practice
                </h2>
                <p className="text-base text-slate-600">
                  Open only the guides you need to keep this page fast and focused — or jump straight to{' '}
                  <a href="#test-centre" className="font-semibold text-[#1B43B8] hover:underline">
                    Coventry test centre (Bayton Road) map
                  </a>{' '}
                  and{' '}
                  <a href="#areas" className="font-semibold text-[#1B43B8] hover:underline">
                    CV1–CV6 pick-up areas
                  </a>
                  .
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {settings.showRoundaboutsGuide !== false && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openResources.roundabouts}
                    onClick={() => setOpenResources((prev) => ({ ...prev, roundabouts: !prev.roundabouts }))}
                    className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7F8FB] transition-colors"
                  >
                    <div>
                      <p className="text-base font-bold text-[#061133]">
                        Coventry, Exhall, Bedworth &amp; Nuneaton Roundabout Aerial Guide
                      </p>
                      <p className="text-[13px] text-slate-600">
                        Interactive satellite &amp; road maps for Longford Island, Blue Ribbon, Coton Arches &amp; more.
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-[#1B43B8] shrink-0 transition-transform ${
                        openResources.roundabouts ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openResources.roundabouts && (
                    <div className="border-t border-slate-200">
                      <RoundaboutsGuide />
                    </div>
                  )}
                </div>
              )}

              {settings.showPracticalTestGuide !== false && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openResources.practicalTest}
                    onClick={() => setOpenResources((prev) => ({ ...prev, practicalTest: !prev.practicalTest }))}
                    className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7F8FB] transition-colors"
                  >
                    <div>
                      <p className="text-base font-bold text-[#061133]">
                        How the UK Practical Test Works + 21 Show Me, Tell Me Q&amp;As
                      </p>
                      <p className="text-[13px] text-slate-600">
                        Full ~40-min test timeline, 4 manoeuvres, exact examiner wordings &amp; self-test quiz mode.
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-[#1B43B8] shrink-0 transition-transform ${
                        openResources.practicalTest ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openResources.practicalTest && (
                    <div className="border-t border-slate-200">
                      <PracticalTestGuideSection />
                    </div>
                  )}
                </div>
              )}

              {settings.showTheorySimulator && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openResources.theory}
                    onClick={() => setOpenResources((prev) => ({ ...prev, theory: !prev.theory }))}
                    className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7F8FB] transition-colors"
                  >
                    <div>
                      <p className="text-base font-bold text-[#061133]">
                        Interactive DVLA Theory Test &amp; Hazard Perception Simulator
                      </p>
                      <p className="text-[13px] text-slate-600">
                        Practise multiple-choice questions and hazard awareness directly on the site.
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-[#1B43B8] shrink-0 transition-transform ${
                        openResources.theory ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openResources.theory && (
                    <div className="border-t border-slate-200">
                      <TheoryTestSimulator />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Official Examiner's Marking Sheet (Form DL25) Visual Photo & Scoring Breakdown */}
        {settings.showExaminerSheet !== false && <ExaminerMarkingSheetSection />}

        {/* Dedicated 5.0 Google Reviews & Pass Photo Gallery */}
        {settings.showReviewsSection !== false && (
          <ReviewsSection
            settings={settings}
            reviews={reviews}
            reviewScreenshots={reviewScreenshots}
            staffUnlocked={staffUnlocked}
            onOpenReviewsAdmin={onOpenReviewsAdmin}
            onOpenConcierge={onOpenConcierge}
          />
        )}

        {/* Pass Photo & Video Gallery + Official Social Media Channels */}
        <PassGallerySection
          settings={settings}
          posts={passPosts}
          staffUnlocked={staffUnlocked}
          onOpenGalleryAdmin={onOpenGalleryAdmin}
        />

        {/* Built-In AI Tools */}
        <AiToolsHub
          settings={settings}
          instructors={instructors}
          staffUnlocked={staffUnlocked}
          onApplyOgFromAi={onApplyOgFromAi}
          onOpenConcierge={onOpenConcierge}
          onBookMatch={(matchedPostcode, matchedTrans) =>
            onOpenCheckout({
              packageId: matchedTrans === 'Intensive' ? 'intensive20' : 'block10',
              postcode: matchedPostcode,
              transmission: matchedTrans,
              promoApplied: false,
            })
          }
        />

        {/* Areas Covered */}
        <section id="areas" className="py-20 md:py-26 border-t border-slate-200/80 bg-[#F6F7FB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="space-y-2.5 max-w-3xl">
              <p className="eyebrow-luxury text-[#1B43B8]">
                Coventry pick-up only (CV1–CV6) · Practice &amp; test routes
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.1]">
                All lessons start in Coventry.
              </h2>
              <p className="text-base text-slate-600 leading-[1.5] pt-1">
                Pick-up is available from Coventry postcodes only (CV1–CV6): Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave &amp; Willenhall —{' '}
                <strong className="text-[#061133]">2 hrs lesson recommended (2hrs recommended).</strong>{' '}
                We can take you from Coventry to Warwick or Nuneaton for route practice and practical driving tests only — no pick-up from Warwick or Nuneaton.
              </p>
            </div>
            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              {SERVICE_AREAS.map((area, idx) => (
                <div key={area.town} className="luxury-light-card luxury-card-hover rounded-2xl p-7 space-y-2.5 leading-[1.5]">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <span className="font-mono text-[13px] font-bold tracking-[0.05em] text-[#AD7508]">
                      0{idx + 1}
                    </span>
                    <span className="text-[13px] font-mono font-semibold text-[#1B43B8]">{area.postcodes}</span>
                  </div>
                  <h3 className="text-xl font-bold tracking-tight text-[#061133] pt-1">{area.town}</h3>
                  <p className="text-[13px] font-semibold text-slate-600">{area.testCentre}</p>
                  <p className="text-base text-slate-600 leading-[1.5] pt-1">{area.coverage}</p>
                </div>
              ))}
            </div>

            {/* Coventry DVSA Practical Test Centre · Bayton Road Photo, Interactive Map & Navigation Link */}
            <div
              id="test-centre"
              className="mt-10 gold-rule-top bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
            >
              <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200">
                <div className="space-y-1">
                  <p className="eyebrow-luxury text-[#1B43B8]">
                    Primary Coventry DVSA Test Centre · Live Directions &amp; Location
                  </p>
                  <h3 className="text-xl sm:text-2xl font-extrabold text-[#061133]">
                    {BAYTON_ROAD_TEST_CENTRE.name}
                  </h3>
                  <p className="text-base font-medium text-slate-700 inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#AD7508] shrink-0" aria-hidden="true" />
                    Bayton Road Industrial Estate, Exhall, CV7 9EJ
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={BAYTON_ROAD_TEST_CENTRE.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-base font-bold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Navigation className="w-4 h-4" aria-hidden="true" />
                    Navigate to Bayton Road (CV7 9EJ)
                  </a>
                  <a
                    href={BAYTON_ROAD_TEST_CENTRE.mapsSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 text-base font-semibold text-[#061133] bg-[#F7F8FB] hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors whitespace-nowrap"
                  >
                    Open Map Pin
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 bg-[#040B20] relative">
                  <img
                    src={BAYTON_ROAD_TEST_CENTRE.photo}
                    alt="Coventry DVSA Practical Test Centre · Bayton Road Industrial Estate, Exhall, CV7 9EJ"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-64 sm:h-72 object-cover"
                  />
                  <div className="p-4 bg-[#061133] text-white border-t border-[#F2C144]/30 text-sm space-y-1 leading-[1.5]">
                    <p className="font-mono font-bold text-[#FAE392]">
                      Coventry DVSA Practical Test Centre · Bayton Road Industrial Estate, Exhall, CV7 9EJ
                    </p>
                    <p className="text-slate-300">
                      Every mock test and test-day warm-up rehearses Longford Island, Bedworth double mini-roundabouts, and Exhall A444 approaches directly from here.
                    </p>
                  </div>
                </div>
                <div className="lg:col-span-7 min-h-[260px] bg-slate-100">
                  <iframe
                    title="Coventry DVSA Practical Test Centre Map — Bayton Road Industrial Estate, Exhall, CV7 9EJ"
                    src={BAYTON_ROAD_TEST_CENTRE.embedUrl}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    className="w-full h-full min-h-[300px] border-0"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* About Ignite Driving Academy & Modern Dual-Control Car */}
        <AboutAcademySection settings={settings} />

        {/* Join Our Team (ADIs & PDIs) */}
        <JoinTeamSection settings={settings} />

        {/* Official DVSA News & Links */}
        <DvsaNewsSection />

        {/* Frequently Asked Questions */}
        {settings.showFaqSection !== false && (
          <FaqSection
            settings={settings}
            onOpenCustomerPortal={onOpenCustomerPortal}
            onOpenLegalDoc={onOpenLegalDoc}
          />
        )}

        {/* Tap-and-Click Enquiry & Direct Contact Us */}
        <EnquiryContactSection
          settings={settings}
          onOpenConcierge={onOpenConcierge}
          onOpenLegalDoc={onOpenLegalDoc}
        />

        {/* Local Coventry Area Guides (8 Areas) & Original Helpful Driving Articles (9 Guides) */}
        <LocalGuidesSection
          settings={settings}
          activeGuideSlug={activeGuideSlug}
          onSelectGuide={(slug) => onSelectGuide?.(slug)}
          onBookClick={() =>
            onOpenCheckout({
              packageId: 'block10',
              postcode,
              transmission,
              promoApplied: effectivePromoActive,
            })
          }
        />

        {/* Get App (Phone & Desktop) + Learner Browser Push Alerts */}
        <section id="get-app" className="py-20 md:py-28 border-t border-slate-200/80 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl space-y-2.5">
                <p className="eyebrow-luxury text-[#1B43B8]">
                  Phone &amp; desktop companion apps · Lesson reminder alerts
                </p>
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.1]">
                  Get Ignite on iOS, Android, macOS, and Windows 11.
                </h2>
              </div>
              <button
                type="button"
                onClick={onEnableWebPush}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 text-base font-semibold text-white bg-[#0A1B4D] hover:bg-[#1639A6] border border-[#F2C144]/40 rounded-xl shadow-sm transition-colors whitespace-nowrap self-start lg:self-auto"
              >
                <Bell className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                {pushPermission === 'granted' ? 'Lesson Alerts Active' : 'Enable Browser Lesson Alerts'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {DOWNLOAD_PLATFORMS.map((platform) => {
                const Icon = platform.icon;
                const isDone = downloadedPlatform === platform.id;
                return (
                  <div
                    key={platform.id}
                    className="luxury-light-card luxury-card-hover rounded-2xl p-6 flex flex-col justify-between leading-[1.5]"
                  >
                    <div>
                      <div className="w-10 h-10 rounded-xl bg-[#0A1B4D] text-[#F2C144] flex items-center justify-center mb-5 shadow-xs">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <h3 className="text-lg font-bold text-[#061133]">{platform.name}</h3>
                      <p className="text-[13px] font-mono text-slate-600 mt-0.5">{platform.meta}</p>
                      <p className="text-base text-slate-600 mt-3 leading-[1.5]">{platform.detail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadPackage(platform.id, platform.name)}
                      className="mt-6 min-h-[44px] inline-flex items-center justify-center gap-2 w-full py-2.5 px-3.5 text-base font-semibold text-[#061133] bg-[#F6F7FB] border border-slate-200 rounded-xl hover:bg-[#0A1B4D] hover:text-white hover:border-[#0A1B4D] transition-colors whitespace-nowrap"
                    >
                      {isDone ? <Check className="w-4 h-4 text-emerald-600" /> : <Download className="w-4 h-4" />}
                      {isDone ? 'Install Guide Saved' : `Download for ${platform.name.replace(' App', '').replace(' Desktop', '')}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Luxury Footer (with 80px extra bottom padding so floating Ask Alisha icon never covers content) */}
      <footer className="ignite-obsidian-band gold-rule-top text-slate-200 border-t border-[#F2C144]/25 pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-3">
            <p className="font-display text-xl font-extrabold tracking-wide text-white uppercase">
              IGNITE <span className="gold-text-gradient">DRIVING ACADEMY</span>
            </p>
            <p className="text-base text-slate-300 leading-[1.5]">
              {settings.leadInstructorName} · Independent Coventry driving academy (previously trading as Lucky Driving School Coventry).
            </p>
            <p className="text-base text-[#FAE392] font-semibold tabular-nums">
              {settings.googleRating.toFixed(1)} ★ Google rating ({settings.googleReviewCount} reviews)
            </p>
            <a
              href={phoneHref}
              className="min-h-[44px] inline-flex items-center gap-2 text-base font-mono font-bold text-white hover:text-[#FAE392] transition-colors pt-1"
            >
              <Phone className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
              {settings.phoneNumber}
            </a>
            <p className="text-[13px] font-mono text-slate-300 break-all">{settings.canonicalUrl}</p>
            <div className="pt-3">
              <SocialLinksRow settings={settings} tone="dark" showLabels />
            </div>
          </div>
          <div className="md:col-span-3 space-y-3 text-base">
            <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.05em] text-[#FAE392]">
              Learners
            </p>
            <div className="flex flex-col space-y-1 text-slate-300">
              <a href="#pricing" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Lesson Prices &amp; Offers
              </a>
              <a href="#payment-policy" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                3-Day Payment Policy
              </a>
              {intensiveOn && (
                <a href="#intensive" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  Intensive Courses
                </a>
              )}
              {settings.showTestDayHire !== false && (
                <a href="#test-day-hire" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  Test Day Car Hire (£65 / £82)
                </a>
              )}
              {settings.showRoundaboutsGuide !== false && (
                <a href="#roundabouts" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  Coventry Roundabout Guide
                </a>
              )}
              {settings.showPracticalTestGuide !== false && (
                <>
                  <a href="#practical-test-guide" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                    How Practical Test Works
                  </a>
                  <a href="#show-me-tell-me" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                    Show Me, Tell Me Questions
                  </a>
                </>
              )}
              {settings.showExaminerSheet !== false && (
                <a href="#examiner-sheet" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  Examiner&apos;s Marking Sheet (DL25)
                </a>
              )}
              {settings.showReviewsSection !== false && (
                <a href="#reviews" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  Google Reviews ({settings.googleReviewCount})
                </a>
              )}
              <a href="#gallery" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Pass Photo &amp; Video Gallery
              </a>
              {settings.showTheorySimulator && (
                <a href="#theory-simulator" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  DVLA Theory Simulator
                </a>
              )}
              <a href="#learners-hub" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Learners Hub
              </a>
              <a href="#about" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                About Ignite
              </a>
              <a href="#join-team" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Join Our Team
              </a>
              <a href="#dvsa-news" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                DVSA News
              </a>
              {settings.showFaqSection !== false && (
                <a href="#faq" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                  Frequently Asked Questions (FAQ)
                </a>
              )}
              <a href="#guides" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Coventry Areas &amp; Driving Guides
              </a>
              <a href="#get-app" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Get the App
              </a>
              <a href="#enquiry" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Enquiry &amp; Contact Us
              </a>
            </div>
          </div>
          <div className="md:col-span-4 space-y-3 text-base">
            <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.05em] text-[#FAE392]">
              Areas Covered
            </p>
            <div className="flex flex-col items-start space-y-1 text-slate-300">
              <a href="#areas" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Coventry Pick-Up Only (CV1 – CV6 · Bayton Road DTC)
              </a>
              <a href="#areas" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Warwick DTC — Practice &amp; test only (no pick-up)
              </a>
              <a href="#areas" className="min-h-[44px] inline-flex items-center hover:text-white transition-colors">
                Nuneaton DTC — Practice &amp; test only (no pick-up)
              </a>
              <button type="button" onClick={onOpenConcierge} className="min-h-[44px] inline-flex items-center text-base hover:text-[#FAE392] transition-colors">
                Ask Alisha (AI Assistant)
              </button>
            </div>
            <div className="pt-4 mt-3 border-t border-white/10 w-full">
              <p className="font-mono text-[13px] font-semibold uppercase tracking-[0.05em] text-[#FAE392] mb-2">
                Legal &amp; Policies
              </p>
              <div className="flex flex-col items-start space-y-1 text-slate-300">
                <button type="button" onClick={() => onOpenLegalDoc('terms')} className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                  Terms &amp; Conditions
                </button>
                <button type="button" onClick={() => onOpenLegalDoc('privacy')} className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                  Privacy Policy
                </button>
                <button type="button" onClick={() => onOpenLegalDoc('cookies')} className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                  Cookie Policy
                </button>
                <a href="/learner-photography-policy" className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                  Learner Photography Policy
                </a>
              </div>
              <p className="text-xs text-slate-300 mt-3">
                Credit card charges may apply for all payment methods.
              </p>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
            <span className="font-mono uppercase tracking-[0.05em] text-[#FAE392] font-semibold">
              Coventry Pages:
            </span>
            <a href="/driving-lessons-coventry" className="hover:text-white transition-colors">Driving Lessons Coventry</a>
            <a href="/driving-instructor-coventry" className="hover:text-white transition-colors">Driving Instructor</a>
            <a href="/intensive-driving-courses-coventry" className="hover:text-white transition-colors">Intensive Courses</a>
            <a href="/nervous-drivers-coventry" className="hover:text-white transition-colors">Nervous Drivers</a>
            <a href="/driving-lesson-prices-coventry" className="hover:text-white transition-colors">Lesson Prices</a>
            <a href="/coventry-roundabout-guides" className="hover:text-white transition-colors">Roundabout Guides</a>
            <a href="/driving-test-preparation-coventry" className="hover:text-white transition-colors">Test Preparation</a>
            <a href="/coventry-areas-covered" className="hover:text-white transition-colors">Areas Covered</a>
            <a href="/coventry-driving-guides" className="hover:text-white transition-colors">Driving Guides</a>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-300">
            <span>© {new Date().getFullYear()} Ignite Driving Academy</span>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button type="button" onClick={() => onOpenLegalDoc('terms')} className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                Terms
              </button>
              <button type="button" onClick={() => onOpenLegalDoc('privacy')} className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                Privacy
              </button>
              <button type="button" onClick={() => onOpenLegalDoc('cookies')} className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors">
                Cookies
              </button>
              <button
                type="button"
                onClick={onOpenCustomerPortal}
                className="min-h-[44px] inline-flex items-center text-base hover:text-white transition-colors whitespace-nowrap"
              >
                Client/Learner Login
              </button>
            </div>
          </div>
        </div>
      </footer>
      <FloatingContactActions phoneNumber={settings.phoneNumber} />
    </div>
  );
}
