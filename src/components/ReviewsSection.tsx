import { useRef, useState } from 'react';
import { Award, BadgeCheck, Camera, Check, ChevronLeft, ChevronRight, Copy, ExternalLink, MessageCircle, Pause, Phone, Play, Search, Star, X } from 'lucide-react';
import type { GoogleReviewItem, ReviewScreenshotItem, SiteSettings } from '../types';
import { ACADEMY_ASSETS } from '../lib/assets';
import { SafeImage } from './SafeImage';

interface ReviewsSectionProps {
  settings: SiteSettings;
  reviews: GoogleReviewItem[];
  reviewScreenshots: ReviewScreenshotItem[];
  staffUnlocked: boolean;
  onOpenReviewsAdmin?: () => void;
  onOpenConcierge?: () => void;
}

const FEATURED_PASSED_QUOTES = [
  {
    id: 'featured-jul-2026',
    quote:
      'He is also incredibly knowledgeable about the local roads and test routes, which helped me feel confident and well prepared throughout my lessons.',
    meta: 'Google review · Jul 2026',
  },
  {
    id: 'featured-may-2026',
    quote:
      'He was always patient, helped me learn from my mistakes, and gave me the confidence to become a safe and capable driver.',
    meta: 'Google review · May 2026',
  },
];

const VERIFIED_REVIEW_THEMES = [
  {
    title: 'Calm & Patient Instruction',
    detail:
      'Reviewers consistently praise Mohammed Farukh Khan for calm, reassuring coaching and never raising his voice—ideal for nervous or anxious first-time drivers.',
  },
  {
    title: 'First-Time Practical Passes',
    detail:
      'A high proportion of learners report passing their practical driving test on the very first attempt, frequently with only a few minor faults or zero minors.',
  },
  {
    title: 'Clear Lesson Structure',
    detail:
      'Students highlight thorough step-by-step explanations of Coventry roundabouts (including Blue Ribbon, Ricoh, Longford Island & M6 J3) and constructive feedback.',
  },
  {
    title: 'Real Test-Day Confidence',
    detail:
      'Learners credit structured local route preparation across Coventry, Radford, Bayton Road, Bedworth, and Nuneaton for turning anxiety into test-day confidence.',
  },
];

export function ReviewsSection({
  settings,
  reviews,
  reviewScreenshots,
  staffUnlocked,
  onOpenReviewsAdmin,
  onOpenConcierge,
}: ReviewsSectionProps) {
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const shotsCarouselRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<'All' | '2026' | '2025' | '2024' | '2023' | 'Warwick'>('All');
  const [photosOnly, setPhotosOnly] = useState(false);
  const [expandedGrid, setExpandedGrid] = useState(false);
  const [marqueePaused, setMarqueePaused] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  const [selectedReview, setSelectedReview] = useState<GoogleReviewItem | null>(null);

  const RATING_ONLY_TEXT = 'Verified 5-star Google Business Profile rating.';

  function scrollCarousel(direction: 'left' | 'right') {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -360 : 360, behavior: 'smooth' });
  }

  function scrollShotsCarousel(direction: 'left' | 'right') {
    const el = shotsCarouselRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -340 : 340, behavior: 'smooth' });
  }

  const writtenFirstReviews = [
    ...reviews.filter((r) => r.comment !== RATING_ONLY_TEXT),
    ...reviews.filter((r) => r.comment === RATING_ONLY_TEXT),
  ];

  const passedCards =
    writtenFirstReviews.length > 0
      ? writtenFirstReviews.map((r) => ({
          id: r.id,
          quote: r.comment,
          isRatingOnly: r.comment === RATING_ONLY_TEXT,
          meta: `${r.reviewerName} · ${r.dateLabel} · ${r.testCentre}`,
        }))
      : FEATURED_PASSED_QUOTES.map((q) => ({ ...q, isRatingOnly: false }));

  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;
  const normalizedQuery = query.trim().toLowerCase();

  const filteredReviews = reviews.filter((r) => {
    if (photosOnly && !r.photoDataUrl) return false;
    if (yearFilter === 'Warwick' && !r.testCentre.toLowerCase().includes('warwick')) return false;
    if (
      yearFilter !== 'All' &&
      yearFilter !== 'Warwick' &&
      !r.dateLabel.includes(yearFilter)
    ) {
      return false;
    }
    if (!normalizedQuery) return true;
    return (
      r.reviewerName.toLowerCase().includes(normalizedQuery) ||
      r.comment.toLowerCase().includes(normalizedQuery) ||
      r.testCentre.toLowerCase().includes(normalizedQuery) ||
      (r.instructorReply?.toLowerCase().includes(normalizedQuery) ?? false)
    );
  });

  const photoCount = reviews.filter((r) => Boolean(r.photoDataUrl)).length;

  // Balance written reviews evenly across Row 1 (scrolls left) and Row 2 (scrolls right)
  const sortedFilteredReviews = [
    ...filteredReviews.filter((r) => r.comment !== RATING_ONLY_TEXT),
    ...filteredReviews.filter((r) => r.comment === RATING_ONLY_TEXT),
  ];
  const marqueeRowOne = sortedFilteredReviews.filter((_, idx) => idx % 2 === 0);
  const marqueeRowTwo = sortedFilteredReviews.filter((_, idx) => idx % 2 === 1);

  function getMarqueeDurationClass(itemCount: number, slightlySlower: boolean): string {
    if (itemCount <= 4) return slightlySlower ? 'reviews-marquee-dur-52' : 'reviews-marquee-dur-32';
    if (itemCount <= 10) return slightlySlower ? 'reviews-marquee-dur-80' : 'reviews-marquee-dur-52';
    if (itemCount <= 20) return slightlySlower ? 'reviews-marquee-dur-120' : 'reviews-marquee-dur-80';
    if (itemCount <= 35) return slightlySlower ? 'reviews-marquee-dur-180' : 'reviews-marquee-dur-120';
    return slightlySlower ? 'reviews-marquee-dur-260' : 'reviews-marquee-dur-180';
  }

  function getReviewerInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'ID';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  return (
    <section id="reviews" className="py-20 md:py-28 border-t border-slate-200/80 bg-[#F6F7FB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Passed with Ignite — Midnight Blue Glass Review Showcase */}
        <div className="ignite-obsidian-band gold-rule-top relative rounded-3xl text-white border border-[#F2C144]/35 px-5 sm:px-11 py-14 sm:py-16 overflow-hidden shadow-[0_32px_76px_-26px_rgba(4,10,29,0.78)]">
          <div className="text-center max-w-xl mx-auto space-y-2.5 mb-11">
            <p className="eyebrow-luxury text-[#FAE392] justify-center">
              {settings.googleRating.toFixed(1)} Rated · {settings.googleReviewCount} Five-Star Google Reviews
            </p>
            <h2 className="font-display italic font-extrabold text-3xl sm:text-5xl tracking-tight text-white">
              Passed with <span className="gold-text-gradient">Ignite.</span>
            </h2>
            <p className="text-base text-slate-200 leading-[1.5]">
              {settings.googleReviewCount} verified 5-star Google reviews for Ignite Driving Academy Coventry.
            </p>
            <p className="text-[13px] text-[#CBD5E1] leading-[1.5]">
              Independent Coventry driving academy.
            </p>
          </div>

          <div
            ref={carouselRef}
            className="ignite-scroll-track-dark flex gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-4 -mx-1 px-1"
            aria-label="Passed with Ignite verified Google reviews"
          >
            {passedCards.map((card) => (
              <article
                key={card.id}
                className="gold-hairline-card luxury-card-hover snap-start shrink-0 w-[85%] sm:w-[375px] rounded-2xl p-6 sm:p-7 flex flex-col justify-between min-h-[268px] leading-[1.5]"
              >
                <div className="space-y-5">
                  <div className="inline-flex items-center gap-1" aria-label="5 out of 5 stars">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className="w-4 h-4 sm:w-5 sm:h-5 fill-[#F2C144] text-[#F2C144]"
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <p className="text-base text-white leading-[1.5] font-normal">
                    {card.isRatingOnly ? card.quote : <>&ldquo;{card.quote}&rdquo;</>}
                  </p>
                </div>
                <p className="text-[13px] font-mono text-[#CBD5E1] pt-5 mt-5 border-t border-white/10">
                  {card.meta}
                </p>
              </article>
            ))}

            {/* Final CTA Card linking directly to Google Business Profile */}
            <a
              href={settings.googleReviewsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="gold-rule-top luxury-card-hover snap-start shrink-0 w-[85%] sm:w-[325px] rounded-2xl border border-[#F2C144]/55 bg-gradient-to-b from-[#1B43B8]/45 to-[#081640]/80 hover:from-[#1E4AD1]/55 transition-all p-6 sm:p-7 flex flex-col justify-between min-h-[268px] leading-[1.5]"
            >
              <div className="space-y-3">
                <p className="text-4xl font-extrabold font-mono gold-text-gradient tabular-nums">
                  {settings.googleRating.toFixed(1)} ★
                </p>
                <p className="text-xl font-bold text-white leading-[1.5]">
                  Read all {settings.googleReviewCount} verified 5-star Google reviews
                </p>
                <p className="text-[13px] text-[#CBD5E1]">
                  Ignite Driving Academy · {settings.leadInstructorName}
                </p>
              </div>
              <span className="min-h-[44px] inline-flex items-center gap-2 text-base font-bold text-[#FAE392] pt-4">
                Open Google Profile
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </span>
            </a>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollCarousel('left')}
                aria-label="Scroll reviews left"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-white/20 bg-white/8 hover:bg-white/16 hover:border-[#F2C144]/60 text-white transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel('right')}
                aria-label="Scroll reviews right"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-white/20 bg-white/8 hover:bg-white/16 hover:border-[#F2C144]/60 text-white transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={settings.googleReviewsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-semibold text-white border border-white/25 hover:border-[#F2C144]/60 hover:bg-white/10 rounded-full transition-colors"
              >
                All {settings.googleReviewCount} Google Reviews
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
              {onOpenConcierge && (
                <button
                  type="button"
                  onClick={onOpenConcierge}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-base font-extrabold text-[#050D26] bg-gradient-to-r from-[#D99B16] via-[#F8D468] to-[#D49617] hover:brightness-105 rounded-full shadow-lg transition"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  Ask Alisha (AI Assistant)
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Authentic Google Business Profile Rating Card */}
        <div className="luxury-light-card rounded-2xl p-6 sm:p-9 leading-[1.5]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700">
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                <span>Google Business Profile · Verified Listing</span>
              </div>

              <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Ignite Driving Academy Coventry.
                </h2>
                <p className="text-base font-semibold text-[#1B43B8] mt-1">
                  Ignite Driving Academy · {settings.googleReviewCount} Verified Google Reviews
                </p>
                <p className="text-[13px] text-[#475569] mt-1.5 leading-[1.5]">
                  <strong>Independent Local Academy:</strong> Based exclusively in Coventry (CV1–CV6 pick-up).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-slate-700">
                <BadgeCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Lead Instructor:</span>
                <span className="font-bold text-slate-900">{settings.leadInstructorName}</span>
              </div>

              <p className="text-base text-[#475569] leading-[1.5]">
                Coventry (CV1–CV6 pick-up) · Bayton Road Test Centre · Direct bookings on{' '}
                <a href={phoneHref} className="font-mono font-semibold text-slate-900 hover:underline">
                  {settings.phoneNumber}
                </a>
                .
              </p>
            </div>

            {/* 5.0 Star Score & Distribution Bars */}
            <div className="lg:col-span-4 border-y lg:border-y-0 lg:border-x border-slate-200 py-5 lg:py-0 lg:px-7 flex items-center gap-6">
              <div className="text-center shrink-0">
                <p className="text-5xl font-extrabold font-mono tabular-nums text-slate-900 leading-none">
                  {settings.googleRating.toFixed(1)}
                </p>
                <div className="inline-flex items-center gap-0.5 mt-2" aria-label="5 out of 5 stars">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className="w-4 h-4 fill-[#F59E0B] text-[#F59E0B]"
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <p className="text-[13px] font-medium text-[#475569] mt-1 tabular-nums">
                  {settings.googleReviewCount} reviews
                </p>
              </div>

              <div className="flex-1 space-y-1.5 text-[13px] font-mono tabular-nums text-[#475569]">
                {[5, 4, 3, 2, 1].map((stars) => (
                  <div key={stars} className="flex items-center gap-2">
                    <span className="w-3 text-right">{stars}</span>
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          stars === 5 ? 'w-full bg-[#F59E0B]' : 'w-0 bg-slate-200'
                        }`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="lg:col-span-3 flex flex-col gap-2.5">
              <a
                href={settings.googleReviewsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg transition-colors whitespace-nowrap"
              >
                View All {settings.googleReviewCount} on Google
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
              <a
                href={phoneHref}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-base font-semibold text-slate-900 bg-[#F7F8FB] hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
              >
                <Phone className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                Call {settings.phoneNumber}
              </a>
              {staffUnlocked && onOpenReviewsAdmin && (
                <button
                  type="button"
                  onClick={onOpenReviewsAdmin}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-base font-medium text-[#0F276F] bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  Add Multiple Reviews &amp; Sync Google
                </button>
              )}
              {staffUnlocked && (() => {
                const inviteText = `Massive congratulations on passing your practical driving test with Ignite Driving Academy! If you have 30 seconds, we'd really appreciate a quick Google review so other Coventry learners can find us:\n${settings.googleReviewsUrl}`;
                const waInviteHref = `https://wa.me/?text=${encodeURIComponent(inviteText)}`;
                return (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <a
                      href={waInviteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg transition-colors text-center"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Send Review Invite
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(inviteText);
                        setCopiedInvite(true);
                        window.setTimeout(() => setCopiedInvite(false), 2000);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-semibold text-[#0F276F] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                    >
                      {copiedInvite ? (
                        <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      {copiedInvite ? 'Invite Copied' : 'Copy Invite'}
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Uploaded Google Review Screenshots Gallery (horizontally scrollable) */}
        {reviewScreenshots.length > 0 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-2xl font-bold tracking-tight text-slate-900">
                  Google Review Screenshots ({reviewScreenshots.length})
                </h3>
                <p className="text-base text-[#475569] mt-0.5 leading-[1.5]">
                  Swipe or use arrows to browse, and tap any screenshot from Ignite Driving Academy ({settings.leadInstructorName}) to inspect full size.
                </p>
              </div>
              {reviewScreenshots.length > 1 && (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => scrollShotsCarousel('left')}
                    aria-label="Scroll review screenshots left"
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-[#0A1B4D] hover:text-white hover:border-[#0A1B4D] text-slate-800 shadow-xs transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollShotsCarousel('right')}
                    aria-label="Scroll review screenshots right"
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-[#0A1B4D] hover:text-white hover:border-[#0A1B4D] text-slate-800 shadow-xs transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
            <div
              ref={shotsCarouselRef}
              className="ignite-scroll-track flex gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-4 -mx-1 px-1"
            >
              {reviewScreenshots.map((shot) => (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() =>
                    setLightboxImage({
                      src: shot.imageDataUrl,
                      title: shot.caption || 'Google Review Screenshot',
                      subtitle: `Ignite Driving Academy · ${settings.leadInstructorName}`,
                    })
                  }
                  className="luxury-light-card luxury-card-hover snap-start shrink-0 w-[82%] sm:w-[330px] lg:w-[360px] rounded-2xl overflow-hidden text-left group"
                >
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={shot.imageDataUrl}
                      alt={shot.caption || 'Google review screenshot for Ignite Driving Academy'}
                      loading="lazy"
                      className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[13px]">
                    <span className="font-semibold text-[#061133] truncate">{shot.caption}</span>
                    <span className="font-mono text-[#475569] shrink-0">{shot.uploadedAt}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Branded Fleet Photo + Verified Google Review Highlights */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="group lg:col-span-5 luxury-light-card rounded-2xl overflow-hidden flex flex-col">
            <div className="relative flex-1 min-h-[260px] overflow-hidden">
              <SafeImage
                src={ACADEMY_ASSETS.fleetEv}
                alt="Ignite Driving Academy royal cobalt blue dual-control training cars displaying 0786 66 77 66 7 plates and L roof boxes outside Ignite Driving Academy"
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                fallbackTitle="Ignite Driving Academy · 0786 66 77 66 7"
              />
            </div>
            <div className="bg-gradient-to-r from-[#061133] via-[#0F276F] to-[#061133] border-t border-[#F2C144]/30 text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-base font-bold tracking-wide">IGNITE DRIVING ACADEMY</p>
                <p className="text-[13px] text-[#CBD5E1]">{settings.leadInstructorName}</p>
              </div>
              <a
                href={phoneHref}
                className="min-h-[44px] inline-flex items-center font-mono text-base font-bold text-[#FAE392] hover:underline whitespace-nowrap"
              >
                {settings.phoneNumber}
              </a>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
            {VERIFIED_REVIEW_THEMES.map((theme) => (
              <div
                key={theme.title}
                className="luxury-light-card luxury-card-hover rounded-2xl p-6 flex flex-col justify-between space-y-3 leading-[1.5]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-lg bg-[#0A1B4D] text-[#F2C144] flex items-center justify-center">
                      <Award className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#D49617]">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      ))}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#061133]">{theme.title}</h3>
                  <p className="text-base text-[#475569] leading-[1.5]">{theme.detail}</p>
                </div>
                <p className="text-[13px] font-mono text-[#475569] pt-3 border-t border-slate-100">
                  From {settings.googleReviewCount} five-star Google reviews
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Uploaded / Imported Individual Learner Reviews & Pass Photos */}
        {reviews.length > 0 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-2xl font-bold tracking-tight text-slate-900">
                  Published Learner Reviews ({reviews.length})
                </h3>
                <p className="text-base text-[#475569] mt-0.5 leading-[1.5]">
                  Showing {filteredReviews.length} of {reviews.length} verified Google Business Profile testimonials for Ignite Driving Academy Coventry ({settings.phoneNumber}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search reviews..."
                    className="min-h-[44px] pl-9 pr-3 py-2 text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                  />
                </div>
                {photoCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setPhotosOnly((v) => !v)}
                    className={`min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      photosOnly
                        ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    With Photos ({photoCount})
                  </button>
                )}
              </div>
            </div>

            {/* Year & Test Centre Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter testimonials by year or test centre">
                {(['All', '2026', '2025', '2024', '2023', 'Warwick'] as const).map((tab) => {
                  const count =
                    tab === 'All'
                      ? reviews.length
                      : tab === 'Warwick'
                        ? reviews.filter((r) => r.testCentre.toLowerCase().includes('warwick')).length
                        : reviews.filter((r) => r.dateLabel.includes(tab)).length;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={yearFilter === tab}
                      onClick={() => setYearFilter(tab)}
                      className={`min-h-[44px] px-3.5 py-2 text-[13px] font-semibold rounded-lg border transition-colors ${
                        yearFilter === tab
                          ? 'bg-[#0A1B4D] text-white border-[#0A1B4D]'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-[#1B43B8]'
                      }`}
                    >
                      {tab} ({count})
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!expandedGrid && filteredReviews.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => setMarqueePaused((p) => !p)}
                    aria-pressed={marqueePaused}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors"
                  >
                    {marqueePaused ? (
                      <>
                        <Play className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
                        Resume Scroll
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
                        Pause Scroll
                      </>
                    )}
                  </button>
                )}
                {filteredReviews.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setExpandedGrid((v) => !v)}
                    className="min-h-[44px] px-4 py-2 text-[13px] font-semibold text-[#1B43B8] bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors"
                  >
                    {expandedGrid
                      ? 'Back to Ticker View'
                      : `View All ${filteredReviews.length} as Grid`}
                  </button>
                )}
              </div>
            </div>

            {filteredReviews.length === 0 ? (
              <p className="text-base text-[#475569] bg-white border border-slate-200 rounded-xl p-6 text-center">
                No published reviews match “{query}”.
              </p>
            ) : !expandedGrid && filteredReviews.length >= 2 ? (
              <div className="space-y-3">
                <div
                  className={`reviews-marquee-wrap space-y-4 ${marqueePaused ? 'reviews-marquee-paused' : ''}`}
                  aria-label="Continuous two-row ticker of verified Google reviews"
                >
                  {[
                    { key: 'row-1', items: marqueeRowOne, direction: 'reviews-marquee-left', slower: false },
                    { key: 'row-2', items: marqueeRowTwo, direction: 'reviews-marquee-right', slower: true },
                  ]
                    .filter((row) => row.items.length > 0)
                    .map((row) => {
                      const durationClass = getMarqueeDurationClass(row.items.length, row.slower);
                      // Repeat small filtered sets enough times so both halves fill wide viewports seamlessly
                      const baseSet =
                        row.items.length < 6
                          ? [...row.items, ...row.items, ...row.items]
                          : row.items;
                      return (
                        <div key={row.key} className="reviews-marquee-mask py-1">
                          <div className={`reviews-marquee-track ${row.direction} ${durationClass}`}>
                            {[0, 1].map((dupIdx) => (
                              <div
                                key={`${row.key}-copy-${dupIdx}`}
                                className="flex items-stretch gap-4 pr-4 shrink-0"
                                aria-hidden={dupIdx === 1}
                              >
                                {baseSet.map((review, itemIdx) => {
                                  const isRatingOnly = review.comment === RATING_ONLY_TEXT;
                                  return (
                                    <button
                                      key={`${row.key}-${dupIdx}-${itemIdx}-${review.id}`}
                                      type="button"
                                      tabIndex={dupIdx === 1 ? -1 : 0}
                                      onClick={() => setSelectedReview(review)}
                                      className="luxury-light-card group w-[295px] sm:w-[340px] shrink-0 rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between gap-3 border border-slate-200/90 hover:border-[#1B43B8]/45 hover:shadow-lg transition-all cursor-pointer"
                                    >
                                      <div className="space-y-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="inline-flex items-center gap-0.5 text-[#F59E0B]" aria-label={`${review.rating} out of 5 stars`}>
                                            {Array.from({ length: review.rating }).map((_, idx) => (
                                              <Star key={idx} className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                            ))}
                                          </div>
                                          <span className="text-[12px] font-mono text-[#475569] shrink-0">
                                            {review.dateLabel}
                                          </span>
                                        </div>
                                        <p
                                          className={`text-[14px] leading-[1.45] line-clamp-3 ${
                                            isRatingOnly
                                              ? 'font-medium text-slate-600 italic'
                                              : 'text-slate-700'
                                          }`}
                                        >
                                          {isRatingOnly ? review.comment : <>&ldquo;{review.comment}&rdquo;</>}
                                        </p>
                                        {review.instructorReply && (
                                          <p className="text-[11px] font-medium text-[#0F276F] bg-[#F5F7FC] border border-[#1B43B8]/15 rounded-md px-2 py-1 truncate">
                                            Instructor reply · {settings.leadInstructorName}
                                          </p>
                                        )}
                                      </div>
                                      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          {review.photoDataUrl ? (
                                            <img
                                              src={review.photoDataUrl}
                                              alt=""
                                              loading="lazy"
                                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                                            />
                                          ) : (
                                            <span className="w-8 h-8 rounded-full bg-[#0A1B4D] text-[#FAE392] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                                              {getReviewerInitials(review.reviewerName)}
                                            </span>
                                          )}
                                          <div className="min-w-0">
                                            <p className="text-[13px] font-semibold text-slate-900 truncate">
                                              {review.reviewerName}
                                            </p>
                                            <p className="text-[11px] text-[#475569] truncate">
                                              {review.testCentre}
                                            </p>
                                          </div>
                                        </div>
                                        {!isRatingOnly && (
                                          <span className="text-[11px] font-semibold text-[#1B43B8] group-hover:underline shrink-0">
                                            Read
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </div>
                <p className="text-center text-[12px] text-[#475569]">
                  Hover over either row to pause · Click any card to read the full review{filteredReviews.some((r) => Boolean(r.instructorReply)) ? ' & instructor reply' : ''}
                </p>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 ${
                  expandedGrid || filteredReviews.length <= 9
                    ? ''
                    : 'max-h-[900px] overflow-y-auto pr-1'
                }`}
              >
                {filteredReviews.map((review) => {
                  const isRatingOnly = review.comment === RATING_ONLY_TEXT;
                  return (
                    <article
                      key={review.id}
                      className="luxury-light-card luxury-card-hover rounded-2xl overflow-hidden flex flex-col leading-[1.5]"
                    >
                      {review.photoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              src: review.photoDataUrl!,
                              title: review.reviewerName,
                              subtitle: `${review.testCentre} · ${review.dateLabel}`,
                            })
                          }
                          className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden group text-left"
                        >
                          <img
                            src={review.photoDataUrl}
                            alt={`Driving test pass photo for ${review.reviewerName} with Ignite Driving Academy`}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                          />
                        </button>
                      )}
                      <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-0.5 text-[#F59E0B]">
                              {Array.from({ length: review.rating }).map((_, idx) => (
                                <Star key={idx} className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                              ))}
                            </div>
                            <span className="text-[13px] text-[#475569]">{review.dateLabel}</span>
                          </div>
                          {isRatingOnly ? (
                            <p className="text-base font-medium text-slate-700 italic leading-[1.5]">
                              {review.comment}
                            </p>
                          ) : (
                            <p className="text-base text-slate-700 leading-[1.5]">“{review.comment}”</p>
                          )}
                          {review.instructorReply && (
                            <div className="rounded-lg bg-[#F5F7FC] border border-[#1B43B8]/20 px-3.5 py-2.5 text-[13px] text-slate-700 leading-[1.5]">
                              <p className="font-semibold text-[#0F276F]">
                                Instructor reply · {settings.leadInstructorName}
                              </p>
                              <p className="mt-0.5">{review.instructorReply}</p>
                            </div>
                          )}
                        </div>
                        <footer className="pt-3 border-t border-slate-100 text-[13px]">
                          <p className="font-semibold text-slate-900">{review.reviewerName}</p>
                          <p className="text-[#475569] mt-0.5">
                            {review.testCentre} · {review.sourceLabel}
                          </p>
                        </footer>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full-Size Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <p className="text-base font-bold text-slate-900">{lightboxImage.title}</p>
                {lightboxImage.subtitle && (
                  <p className="text-[13px] text-[#475569]">{lightboxImage.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close image"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#475569] hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.title}
              loading="lazy"
              className="w-full max-h-[78vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
      {/* Full Review Reader Modal */}
      {selectedReview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full Google review by ${selectedReview.reviewerName}`}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedReview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-full bg-[#0A1B4D] text-[#FAE392] text-xs font-bold inline-flex items-center justify-center shrink-0">
                  {getReviewerInitials(selectedReview.reviewerName)}
                </span>
                <div className="min-w-0">
                  <p className="text-base font-bold text-slate-900 truncate">{selectedReview.reviewerName}</p>
                  <p className="text-[13px] text-[#475569] truncate">
                    {selectedReview.testCentre} · {selectedReview.dateLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReview(null)}
                aria-label="Close review"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#475569] hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {selectedReview.photoDataUrl && (
              <div className="bg-slate-100 aspect-[16/10] overflow-hidden">
                <img
                  src={selectedReview.photoDataUrl}
                  alt={`Driving test pass photo for ${selectedReview.reviewerName}`}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-0.5 text-[#F59E0B]" aria-label={`${selectedReview.rating} out of 5 stars`}>
                  {Array.from({ length: selectedReview.rating }).map((_, idx) => (
                    <Star key={idx} className="w-4 h-4 fill-current" aria-hidden="true" />
                  ))}
                </div>
                <span className="text-[12px] font-medium text-[#475569]">{selectedReview.sourceLabel}</span>
              </div>
              <p
                className={`text-base leading-[1.6] ${
                  selectedReview.comment === RATING_ONLY_TEXT
                    ? 'italic text-slate-600'
                    : 'text-slate-800'
                }`}
              >
                {selectedReview.comment === RATING_ONLY_TEXT
                  ? selectedReview.comment
                  : <>&ldquo;{selectedReview.comment}&rdquo;</>}
              </p>
              {selectedReview.instructorReply && (
                <div className="rounded-xl bg-[#F5F7FC] border border-[#1B43B8]/20 px-4 py-3 text-[13px] text-slate-700 leading-[1.55]">
                  <p className="font-semibold text-[#0F276F]">
                    Instructor reply · {settings.leadInstructorName}
                  </p>
                  <p className="mt-1">{selectedReview.instructorReply}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
