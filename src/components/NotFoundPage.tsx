import { useEffect } from 'react';
import { ArrowLeft, BookOpen, MapPin, Phone } from 'lucide-react';
import type { SiteSettings } from '../types';

interface NotFoundPageProps {
  settings: SiteSettings;
  onGoHome: () => void;
  onOpenBooking: () => void;
}

export function NotFoundPage({ settings, onGoHome, onOpenBooking }: NotFoundPageProps) {
  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;

  useEffect(() => {
    const prevTitle = document.title;
    const robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const prevRobots = robotsMeta?.content || 'index, follow, max-image-preview:large, max-snippet:-1';
    document.title = 'Page Not Found (404) | Ignite Driving Academy';
    if (robotsMeta) {
      robotsMeta.content = 'noindex, follow';
    }
    return () => {
      document.title = prevTitle;
      if (robotsMeta) robotsMeta.content = prevRobots;
    };
  }, []);

  return (
    <main className="min-h-screen ignite-obsidian-band text-white flex items-center justify-center px-4 py-16">
      <div className="max-w-xl w-full rounded-2xl bg-white/5 border border-[#F2C144]/40 p-8 text-center space-y-6 shadow-2xl">
        <p className="font-mono text-sm font-bold uppercase tracking-[0.12em] text-[#FAE392]">
          Error 404 · Page Not Found
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          That road doesn&apos;t exist.
        </h1>
        <p className="text-base text-slate-200 leading-relaxed">
          The page you tried to visit may have moved or the link may have a typo. Head back to Ignite Driving
          Academy to view Coventry driving lesson prices, local guides, or book online.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            onClick={onGoHome}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-bold text-[#050D26] bg-[#F2C144] hover:brightness-105 rounded-xl transition"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Homepage
          </button>
          <button
            type="button"
            onClick={onOpenBooking}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-bold text-white bg-[#1B43B8] hover:bg-[#2250E8] rounded-xl transition"
          >
            Book a Lesson
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-4 border-t border-white/15 text-sm text-slate-200">
          <a
            href="/#pricing"
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
              window.setTimeout(() => document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }), 80);
            }}
            className="inline-flex items-center gap-1.5 hover:text-[#FAE392]"
          >
            <BookOpen className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            Prices &amp; Packages
          </a>
          <a
            href="/#guides"
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
              window.setTimeout(() => document.getElementById('guides')?.scrollIntoView({ behavior: 'smooth' }), 80);
            }}
            className="inline-flex items-center gap-1.5 hover:text-[#FAE392]"
          >
            <MapPin className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            Coventry Areas &amp; Guides
          </a>
          <a href={phoneHref} className="inline-flex items-center gap-1.5 hover:text-[#FAE392] font-mono">
            <Phone className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            {settings.phoneNumber}
          </a>
        </div>
      </div>
    </main>
  );
}
