import { useEffect } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';
import {
  COVENTRY_AREA_GUIDES,
  DRIVING_GUIDE_ARTICLES,
  type DrivingGuideArticle,
} from '../data/seoContentData';
import type { SiteSettings } from '../types';

interface LocalGuidesSectionProps {
  settings: SiteSettings;
  activeGuideSlug: string | null;
  onSelectGuide: (slug: string | null) => void;
  onBookClick: () => void;
}

export function LocalGuidesSection({
  settings,
  activeGuideSlug,
  onSelectGuide,
  onBookClick,
}: LocalGuidesSectionProps) {
  const activeArticle: DrivingGuideArticle | null =
    activeGuideSlug
      ? DRIVING_GUIDE_ARTICLES.find((a) => a.slug === activeGuideSlug) ?? null
      : null;

  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;
  const whatsappUrl = settings.socialLinks?.whatsapp || 'https://wa.me/447866677667';
  const baseUrl = (settings.canonicalUrl || 'https://www.ignitedrivingacademy.com').replace(/\/+$/, '');

  // Dynamically inject Article + BreadcrumbList JSON-LD and SEO tags when reading an article
  useEffect(() => {
    const scriptId = 'ignite-article-jsonld';
    const existing = document.getElementById(scriptId);
    if (!activeArticle) {
      existing?.remove();
      return;
    }

    const prevTitle = document.title;
    const descEl = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const prevDesc = descEl?.content || '';
    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const prevCanonical = canonicalEl?.href || '';

    const articleUrl = `${baseUrl}/?guide=${encodeURIComponent(activeArticle.slug)}`;
    document.title = activeArticle.seoTitle;
    if (descEl) descEl.content = activeArticle.metaDescription;
    if (canonicalEl) canonicalEl.href = articleUrl;

    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: activeArticle.title,
          description: activeArticle.metaDescription,
          datePublished: activeArticle.publishedDate,
          dateModified: activeArticle.publishedDate,
          inLanguage: 'en-GB',
          mainEntityOfPage: articleUrl,
          author: {
            '@type': 'Person',
            name: settings.leadInstructorName,
            jobTitle: 'DVSA Approved Driving Instructor (ADI)',
          },
          publisher: {
            '@type': 'Organization',
            name: 'Ignite Driving Academy',
            url: `${baseUrl}/`,
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: `${baseUrl}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Driving Guides',
              item: `${baseUrl}/?section=guides`,
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: activeArticle.title,
              item: articleUrl,
            },
          ],
        },
      ],
    };

    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(ld);
    document.head.appendChild(script);

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectGuide(null);
    };
    window.addEventListener('keydown', onEsc);

    return () => {
      window.removeEventListener('keydown', onEsc);
      script.remove();
      document.title = prevTitle;
      if (descEl) descEl.content = prevDesc;
      if (canonicalEl) canonicalEl.href = prevCanonical;
    };
  }, [activeArticle, baseUrl, onSelectGuide, settings.leadInstructorName]);

  return (
    <section
      id="guides"
      className="py-20 md:py-28 border-t border-slate-200/80 bg-[#F7F8FB]"
      aria-labelledby="guides-heading"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* Part 1: 8 Genuine Coventry Local Area Guides */}
        <div className="space-y-8">
          <div className="max-w-3xl space-y-2.5">
            <p className="eyebrow-luxury text-[#1B43B8]">
              Coventry CV1–CV6 local pickup areas · Genuine road coverage
            </p>
            <h2
              id="local-areas-heading"
              className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.1]"
            >
              Driving lessons across Coventry neighbourhoods.
            </h2>
            <p className="text-base text-slate-600 leading-[1.6]">
              All lessons start in Coventry (CV1–CV6 pick-up only) with a DVSA-approved driving instructor.
              Explore how tuition adapts to local roads around Earlsdon, Tile Hill, Canley, Cheylesmore,
              Allesley, Coundon, Binley, and Walsgrave.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {COVENTRY_AREA_GUIDES.map((area) => (
              <article
                key={area.slug}
                id={`area-${area.slug}`}
                className="luxury-light-card luxury-card-hover rounded-2xl p-5 flex flex-col justify-between bg-white border border-slate-200/80"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-[#061133] flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#1B43B8] shrink-0" aria-hidden="true" />
                      {area.name}
                    </h3>
                    <span className="text-xs font-mono font-semibold text-[#0F276F] bg-[#EEF2FC] px-2 py-0.5 rounded">
                      {area.postcode}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 leading-[1.55]">{area.summary}</p>
                  <p className="text-xs text-slate-700 leading-[1.5]">
                    <strong className="text-[#061133]">Key roads:</strong> {area.keyRoads}.
                  </p>
                  <p className="text-xs text-slate-600 leading-[1.5] pt-2 border-t border-slate-100">
                    <strong className="text-[#1B43B8]">Local tip:</strong> {area.tip}
                  </p>
                </div>
                <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onBookClick}
                    className="text-xs font-bold text-[#1B43B8] hover:text-[#0A1B4D] inline-flex items-center gap-1 min-h-[36px]"
                  >
                    Book in {area.name}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <a
                    href={phoneHref}
                    className="text-xs font-mono font-semibold text-slate-600 hover:text-[#061133] min-h-[36px] inline-flex items-center"
                  >
                    Call
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Part 2: 9 Original Helpful Coventry Driving Guides */}
        <div className="space-y-8 pt-6 border-t border-slate-200">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-3xl space-y-2.5">
              <p className="eyebrow-luxury text-[#1B43B8]">
                Learner Knowledge Hub · Practical Coventry driving advice
              </p>
              <h2
                id="guides-heading"
                className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.1]"
              >
                Coventry driving lesson guides &amp; test advice.
              </h2>
              <p className="text-base text-slate-600 leading-[1.6]">
                Straightforward, honest articles written to help new learners, nervous drivers, and test
                candidates prepare with confidence.
              </p>
            </div>
            <a
              href="#enquiry"
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-xl border border-[#F2C144]/40 transition-colors self-start lg:self-auto whitespace-nowrap"
            >
              Ask a Question
              <ArrowRight className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {DRIVING_GUIDE_ARTICLES.map((article) => (
              <article
                key={article.slug}
                className="luxury-light-card luxury-card-hover rounded-2xl p-6 bg-white border border-slate-200/80 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono font-semibold text-[#1B43B8] uppercase tracking-wider">
                      {article.category}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      {article.readTime}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#061133] leading-snug">
                    <a
                      href={`/?guide=${encodeURIComponent(article.slug)}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onSelectGuide(article.slug);
                      }}
                      className="hover:text-[#1B43B8] transition-colors"
                    >
                      {article.title}
                    </a>
                  </h3>
                  <p className="text-sm text-slate-600 leading-[1.6]">{article.summary}</p>
                </div>
                <div className="pt-5 mt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <a
                    href={`/?guide=${encodeURIComponent(article.slug)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onSelectGuide(article.slug);
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1B43B8] hover:text-[#0A1B4D] min-h-[40px]"
                  >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    Read guide
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  <a
                    href={article.relatedSectionHref}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 truncate"
                  >
                    {article.relatedSectionLabel.replace(/^View |^Open |^Read |^Explore |^Compare |^Check |^Meet /, '')}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Accessible Article Reader Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-modal-title"
          onClick={() => onSelectGuide(null)}
        >
          <article
            className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ignite-obsidian-band gold-rule-top text-white px-5 sm:px-7 py-5 border-b border-[#F2C144]/30 flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1">
                <p className="text-xs font-mono font-semibold uppercase tracking-[0.06em] text-[#FAE392]">
                  {activeArticle.category} · {activeArticle.readTime} · Ignite Driving Academy Coventry
                </p>
                <h2 id="guide-modal-title" className="text-xl sm:text-2xl font-extrabold leading-tight">
                  {activeArticle.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectGuide(null)}
                aria-label="Close driving guide"
                className="w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 rounded-lg shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 space-y-6 text-base text-slate-700 leading-[1.65]">
              <p className="text-base font-medium text-slate-800 bg-[#EEF2FC]/60 border border-[#1B43B8]/20 rounded-xl p-4">
                {activeArticle.summary}
              </p>

              {activeArticle.sections.map((section) => (
                <section key={section.heading} className="space-y-2.5">
                  <h3 className="text-lg font-bold text-[#061133]">{section.heading}</h3>
                  {(section.paragraphs ?? []).map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                  {section.bullets && section.bullets.length > 0 && (
                    <ul className="space-y-2 pt-1">
                      {section.bullets.map((bullet, bIdx) => (
                        <li key={bIdx} className="flex items-start gap-2.5">
                          <CheckCircle2
                            className="w-4 h-4 text-[#1B43B8] shrink-0 mt-1"
                            aria-hidden="true"
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              <div className="rounded-xl bg-[#0A1B4D] text-white p-5 space-y-3 border border-[#F2C144]/35">
                <p className="text-sm font-semibold text-[#FAE392]">
                  Ready to learn in Coventry (CV1–CV6 pick-up only)?
                </p>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Book calm, structured tuition with DVSA-approved instructor {settings.leadInstructorName}.
                  Back up your learning with a 14-day full refund guarantee on unused lessons.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectGuide(null);
                      onBookClick();
                    }}
                    className="min-h-[44px] px-4 py-2 text-sm font-bold text-[#050D26] bg-[#F2C144] hover:brightness-105 rounded-lg"
                  >
                    Book a Lesson
                  </button>
                  <a
                    href={phoneHref}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-lg"
                  >
                    <Phone className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                    Call {settings.phoneNumber}
                  </a>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    WhatsApp
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 text-sm">
                <a
                  href={activeArticle.relatedSectionHref}
                  onClick={() => onSelectGuide(null)}
                  className="font-semibold text-[#1B43B8] hover:underline inline-flex items-center gap-1"
                >
                  {activeArticle.relatedSectionLabel}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => onSelectGuide(null)}
                  className="min-h-[40px] px-4 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Back to all guides
                </button>
              </div>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
