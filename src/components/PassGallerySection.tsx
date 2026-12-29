import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  Film,
  LayoutGrid,
  Maximize2,
  Phone,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import type { PassMediaPost, SiteSettings } from '../types';
import { ACADEMY_ASSETS } from '../lib/assets';
import { getPassMedia } from '../lib/mediaDb';
import { sortPassPostsInSequence } from '../lib/passGalleryOrder';
import {
  buildFullPostCaption,
  SOCIAL_PLATFORMS,
  triggerNativeShare,
} from '../lib/socialShare';
import { SafeImage } from './SafeImage';
import { SocialIcon, SocialLinksRow } from './SocialIcons';

interface PassGallerySectionProps {
  settings: SiteSettings;
  posts: PassMediaPost[];
  staffUnlocked: boolean;
  onOpenGalleryAdmin: () => void;
}

export function PassGallerySection({
  settings,
  posts,
  staffUnlocked,
  onOpenGalleryAdmin,
}: PassGallerySectionProps) {
  const [filter, setFilter] = useState<'all' | 'image' | 'video'>('all');
  const [centreFilter, setCentreFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'carousel' | 'grid'>('carousel');
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [lightboxPost, setLightboxPost] = useState<PassMediaPost | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const blobCacheRef = useRef<Record<string, Blob>>({});
  const trackRef = useRef<HTMLDivElement | null>(null);

  function scrollTrack(direction: 'left' | 'right') {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -380 : 380, behavior: 'smooth' });
  }

  const orderedPosts = sortPassPostsInSequence(posts);

  useEffect(() => {
    let cancelled = false;
    const activeUrls: string[] = [];

    async function loadAll() {
      const next: Record<string, string> = {};
      for (const post of orderedPosts) {
        if (post.imageUrl) continue;
        const blob = await getPassMedia(post.mediaKey);
        if (cancelled) {
          return;
        }
        if (blob) {
          blobCacheRef.current[post.mediaKey] = blob;
          const url = URL.createObjectURL(blob);
          activeUrls.push(url);
          next[post.mediaKey] = url;
        }
      }
      if (!cancelled) {
        setMediaUrls(next);
      }
    }

    void loadAll();
    return () => {
      cancelled = true;
      for (const url of activeUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [posts]);

  const photoCount = orderedPosts.filter((p) => p.mediaType === 'image').length;
  const videoCount = orderedPosts.filter((p) => p.mediaType === 'video').length;
  const centres = Array.from(new Set(orderedPosts.map((p) => p.testCentre).filter(Boolean)));

  const visiblePosts = orderedPosts.filter((post) => {
    if (filter !== 'all' && post.mediaType !== filter) return false;
    if (centreFilter !== 'all' && post.testCentre !== centreFilter) return false;
    return true;
  });

  const lightboxIndex = lightboxPost
    ? visiblePosts.findIndex((p) => p.id === lightboxPost.id)
    : -1;

  function stepLightbox(delta: number) {
    if (visiblePosts.length < 2 || lightboxIndex === -1) return;
    const nextIdx = (lightboxIndex + delta + visiblePosts.length) % visiblePosts.length;
    setLightboxPost(visiblePosts[nextIdx]);
  }

  useEffect(() => {
    if (!lightboxPost) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxPost(null);
      if (e.key === 'ArrowRight') stepLightbox(1);
      if (e.key === 'ArrowLeft') stepLightbox(-1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxPost, lightboxIndex, visiblePosts.length]);

  async function handleCopyCaption(post: PassMediaPost) {
    try {
      await navigator.clipboard.writeText(buildFullPostCaption(post));
      setCopiedId(post.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === post.id ? null : prev));
      }, 2200);
    } catch {
      // Clipboard unavailable in restricted browser frame
    }
  }

  async function handleSharePost(post: PassMediaPost) {
    const fullText = buildFullPostCaption(post);
    let blob: Blob | undefined = blobCacheRef.current[post.mediaKey];
    if (!blob && post.imageUrl) {
      try {
        const resp = await fetch(post.imageUrl);
        if (resp.ok) {
          blob = await resp.blob();
          blobCacheRef.current[post.mediaKey] = blob;
        }
      } catch {
        // Fallback to text/URL share if offline or fetch fails
      }
    }
    const file = blob
      ? new File([blob], post.fileName || `ignite-pass.${post.mediaType === 'video' ? 'mp4' : 'jpg'}`, {
          type: post.mimeType || blob.type,
        })
      : null;

    const outcome = await triggerNativeShare({
      title: `${post.learnerName} passed with IGNITE DRIVING ACADEMY`,
      text: fullText,
      url: settings.canonicalUrl,
      file,
    });

    if (outcome === 'shared-with-file') {
      setShareNote(`Shared ${post.learnerName}'s pass ${post.mediaType}.`);
    } else if (outcome === 'shared-text') {
      setShareNote('Opened share menu and copied caption.');
    } else if (outcome === 'copied') {
      setShareNote('Caption and hashtags copied — ready to paste on social media.');
    } else {
      return;
    }
    window.setTimeout(() => setShareNote(null), 3200);
  }

  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;

  return (
    <section id="gallery" className="py-20 md:py-28 border-t border-slate-200/80 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-9">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="eyebrow-luxury text-[#AD7508]">
              Passed with Ignite · Sequential pass photos &amp; videos
            </p>
            <h2 className="text-3xl sm:text-4xl md:text-[2.65rem] font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
              Passed with Ignite Gallery.
            </h2>
            <p className="text-base text-[#475569] leading-[1.5] pt-1">
              Celebrating DVSA Approved Driving Instructor (ADI) practical test passes across Coventry (Bayton Road), Warwick (Wedgnock House), and Nuneaton (Vernons Lane), always arranged in pass number sequence. Follow us across every platform below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
            {staffUnlocked && (
              <button
                type="button"
                onClick={onOpenGalleryAdmin}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-semibold text-white bg-[#0A1B4D] hover:bg-[#1639A6] border border-[#F2C144]/40 rounded-xl transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                Post Pass Photo / Video
              </button>
            )}
          </div>
        </div>

        {/* Social Media Follow Bar */}
        <div className="p-5 sm:p-6 bg-[#F6F7FB] border border-slate-200/85 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 leading-[1.5]">
          <div>
            <p className="font-mono text-[13px] font-bold uppercase tracking-[0.05em] text-[#0A1B4D]">
              Follow IGNITE DRIVING ACADEMY
            </p>
            <p className="text-base text-[#475569] mt-0.5">
              Watch daily test passes, Coventry roundabout clips, and driving tips on our official channels.
            </p>
          </div>
          <SocialLinksRow settings={settings} tone="light" showLabels />
        </div>

        {orderedPosts.length > 0 ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                {(
                  [
                    { id: 'all', label: `All (${orderedPosts.length})` },
                    { id: 'image', label: `Photos (${photoCount})`, icon: Camera },
                    { id: 'video', label: `Videos (${videoCount})`, icon: Film },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-medium rounded-md transition-colors whitespace-nowrap ${
                      filter === item.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-[#475569] hover:text-slate-900'
                    }`}
                  >
                    {'icon' in item && <item.icon className="w-4 h-4" aria-hidden="true" />}
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {shareNote && (
                  <p className="text-[13px] font-medium text-emerald-700">{shareNote}</p>
                )}
                {centres.length > 1 && (
                  <select
                    aria-label="Filter passes by test centre"
                    value={centreFilter}
                    onChange={(e) => setCentreFilter(e.target.value)}
                    className="min-h-[44px] px-3 py-2 text-base bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    <option value="all">All test centres</option>
                    {centres.map((centre) => (
                      <option key={centre} value={centre}>
                        {centre}
                      </option>
                    ))}
                  </select>
                )}
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('carousel')}
                    aria-label="Horizontal scroll view"
                    className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-base font-medium rounded-md transition-colors ${
                      viewMode === 'carousel'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-[#475569] hover:text-slate-900'
                    }`}
                  >
                    <Columns3 className="w-4 h-4" aria-hidden="true" />
                    Scroll
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-base font-medium rounded-md transition-colors ${
                      viewMode === 'grid'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-[#475569] hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                    Grid
                  </button>
                </div>
                {viewMode === 'carousel' && visiblePosts.length > 1 && (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollTrack('left')}
                      aria-label="Scroll gallery left"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-[#0A1B4D] hover:text-white hover:border-[#0A1B4D] text-slate-800 shadow-xs transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollTrack('right')}
                      aria-label="Scroll gallery right"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-[#0A1B4D] hover:text-white hover:border-[#0A1B4D] text-slate-800 shadow-xs transition-colors"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {visiblePosts.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-2xl p-10 text-center text-base text-[#475569]">
                No {filter === 'video' ? 'pass videos' : filter === 'image' ? 'pass photos' : 'posts'} match this filter yet.
              </div>
            ) : (
              <div
                ref={trackRef}
                aria-label="Pass photos and videos"
                className={
                  viewMode === 'carousel'
                    ? 'ignite-scroll-track flex gap-6 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-5 -mx-1 px-1'
                    : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
                }
              >
                {visiblePosts.map((post) => {
                  const mediaUrl = post.imageUrl || mediaUrls[post.mediaKey];
                  const isCopied = copiedId === post.id;
                  return (
                    <article
                      key={post.id}
                      className={`group luxury-light-card luxury-card-hover rounded-2xl overflow-hidden flex flex-col leading-[1.5] ${
                        viewMode === 'carousel'
                          ? 'snap-start shrink-0 w-[82%] sm:w-[340px] lg:w-[360px]'
                          : ''
                      }`}
                    >
                      <div className="relative aspect-[3/4] bg-[#061133] overflow-hidden">
                        {mediaUrl ? (
                          post.mediaType === 'video' ? (
                            <video
                              src={mediaUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setLightboxPost(post)}
                              aria-label={`View full size ${post.learnerName}`}
                              className="block w-full h-full cursor-zoom-in"
                            >
                              <img
                                src={mediaUrl}
                                alt={`${post.learnerName} — ${post.resultBadge} at ${post.testCentre}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-[1.02]"
                              />
                            </button>
                          )
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[13px] text-[#CBD5E1]">
                            Loading {post.mediaType}...
                          </div>
                        )}
                        <span className="absolute top-3 left-3 px-2.5 py-1 text-[13px] font-mono tracking-[0.04em] font-semibold bg-[#061133]/92 text-[#FAE392] border border-[#F2C144]/40 rounded-lg backdrop-blur-xs pointer-events-none">
                          {post.resultBadge}
                        </span>
                        {mediaUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxPost(post)}
                            aria-label={`Expand ${post.learnerName}'s pass ${post.mediaType}`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center absolute top-3 right-3 bg-slate-950/75 hover:bg-slate-900 text-white rounded-md transition-colors"
                          >
                            <Maximize2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="text-base font-bold text-slate-900 truncate">
                              {post.learnerName}
                            </h3>
                            <span className="text-[13px] font-mono text-[#475569] shrink-0">
                              {post.dateLabel}
                            </span>
                          </div>
                          <p className="text-[13px] font-medium text-[#1B43B8]">
                            {post.testCentre} · {post.transmission}
                          </p>
                          <p className="text-base text-slate-700 leading-[1.5] line-clamp-3">
                            {post.caption}
                          </p>
                          {post.hashtags && (
                            <p className="text-[13px] text-[#475569] line-clamp-2 break-words">
                              {post.hashtags}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[#475569]">
                            {post.platforms.slice(0, 6).map((pid) => {
                              const meta = SOCIAL_PLATFORMS.find((p) => p.id === pid);
                              return (
                                <span key={pid} title={meta?.label || pid} className="inline-flex">
                                  <SocialIcon platform={pid} className="w-4 h-4" />
                                </span>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleCopyCaption(post)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-base font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                            >
                              {isCopied ? (
                                <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                              ) : (
                                <Copy className="w-4 h-4" aria-hidden="true" />
                              )}
                              {isCopied ? 'Copied' : 'Copy'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSharePost(post)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-md whitespace-nowrap"
                            >
                              <Share2 className="w-4 h-4" aria-hidden="true" />
                              Share
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="group grid grid-cols-1 lg:grid-cols-12 gap-0 items-stretch luxury-light-card rounded-3xl overflow-hidden leading-[1.5]">
            <div className="lg:col-span-6 relative min-h-[260px] overflow-hidden">
              <SafeImage
                src={ACADEMY_ASSETS.fleetEv}
                alt="Ignite Driving Academy royal blue dual-control training fleet ready for Coventry, Warwick and Nuneaton test passes"
                loading="lazy"
                className="w-full h-full object-cover"
                fallbackTitle={`IGNITE DRIVING ACADEMY · ${settings.phoneNumber}`}
              />
            </div>
            <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-center space-y-4">
              <p className="text-[13px] font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                {settings.googleRating.toFixed(1)} ★ Google · {settings.googleReviewCount} Five-Star Google Reviews
              </p>
              <h3 className="text-2xl font-bold tracking-tight text-slate-900">
                Real learner pass photos &amp; videos are uploaded right here.
              </h3>
              <p className="text-base text-[#475569] leading-[1.5]">
                We only publish genuine DVSA practical test pass photos and short celebration videos with our learners&apos; permission — never stock images. New Coventry, Warwick, Nuneaton, and Bedworth passes are posted here alongside our Facebook, Instagram, TikTok, YouTube, and Google Business pages.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={phoneHref}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-base font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-lg whitespace-nowrap"
                >
                  <Phone className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                  Book on {settings.phoneNumber}
                </a>
                <a
                  href={settings.socialLinks.google || settings.googleReviewsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-base font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  View Google Profile Photos
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxPost && (lightboxPost.imageUrl || mediaUrls[lightboxPost.mediaKey]) && (() => {
        const activeLightboxUrl = lightboxPost.imageUrl || mediaUrls[lightboxPost.mediaKey];
        return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${lightboxPost.learnerName} pass celebration`}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPost(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900 truncate">
                  {lightboxPost.learnerName} · {lightboxPost.resultBadge}
                </p>
                <p className="text-[13px] text-[#475569] truncate">
                  {lightboxPost.testCentre} · {lightboxPost.transmission} · {lightboxPost.dateLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPost(null)}
                aria-label="Close preview"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#475569] hover:text-slate-900 rounded-md hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative bg-slate-950 flex items-center justify-center max-h-[68vh]">
              {visiblePosts.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepLightbox(-1)}
                    aria-label="Previous pass media"
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center absolute left-3 z-10 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/20 transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepLightbox(1)}
                    aria-label="Next pass media"
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center absolute right-3 z-10 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/20 transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
              {lightboxPost.mediaType === 'video' ? (
                <video
                  src={activeLightboxUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[68vh] w-full object-contain"
                />
              ) : (
                <img
                  src={activeLightboxUrl}
                  alt={`${lightboxPost.learnerName} pass photo`}
                  loading="lazy"
                  className="max-h-[68vh] w-full object-contain"
                />
              )}
            </div>
            <div className="p-5 space-y-3 leading-[1.5]">
              <p className="text-base text-slate-700 leading-[1.5]">{lightboxPost.caption}</p>
              {lightboxPost.hashtags && (
                <p className="text-[13px] text-[#475569] break-words">{lightboxPost.hashtags}</p>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyCaption(lightboxPost)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  {copiedId === lightboxPost.id ? 'Copied' : 'Copy Caption'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSharePost(lightboxPost)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                  Share
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
    </section>
  );
}
