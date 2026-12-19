import { Clock, MessageCircle, Phone, ShieldCheck, Wrench } from 'lucide-react';
import type { SiteSettings } from '../types';

interface MaintenanceScreenProps {
  settings: SiteSettings;
}

export function MaintenanceScreen({ settings }: MaintenanceScreenProps) {
  const phoneDigits = settings.phoneNumber.replace(/\s+/g, '');
  const waDigits = phoneDigits.startsWith('0')
    ? `44${phoneDigits.slice(1)}`
    : phoneDigits.replace(/^\+/, '');
  const message =
    settings.maintenanceMessage?.trim() ||
    "We're currently updating our website and booking subdomains to bring you an even smoother experience. Driving lessons in Coventry, Warwick, Nuneaton & Bedworth continue as normal.";

  return (
    <main className="min-h-screen bg-[#061133] text-white flex flex-col items-center justify-center px-4 py-12 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(242,193,68,0.18),transparent_48%),radial-gradient(circle_at_bottom_left,rgba(27,67,184,0.35),transparent_52%)]"
      />

      <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-[#F2C144]/30 bg-[#0A1B4D]/80 backdrop-blur-md shadow-2xl p-7 sm:p-10 text-center space-y-6">
        <div className="mx-auto flex items-center justify-center">
          <img
            src="/assets/aistudio/image_ac18af03.png"
            alt="Ignite Driving Academy"
            className="h-14 sm:h-16 w-auto object-contain rounded-xl bg-white/95 px-3 py-1.5 shadow-md"
          />
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F2C144]/15 border border-[#F2C144]/40 text-[#FAE392] text-xs font-semibold uppercase tracking-[0.12em]">
          <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
          Coming Soon · Updating Website
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
            We&apos;ll be back online shortly.
          </h1>
          <p className="text-base sm:text-lg text-slate-200/90 leading-relaxed max-w-xl mx-auto">
            {message}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-w-md mx-auto">
          <a
            href={`tel:${phoneDigits}`}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F2C144] hover:bg-[#e5b537] text-[#061133] font-bold text-base shadow-lg transition-colors"
          >
            <Phone className="w-4 h-4" aria-hidden="true" />
            Call {settings.phoneNumber}
          </a>
          <a
            href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
              'Hi Ignite Driving Academy, I saw your website is being updated and would like to enquire about driving lessons.'
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-base shadow-lg transition-colors"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            WhatsApp Us
          </a>
        </div>

        <div className="pt-5 border-t border-white/10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            DVSA Approved Driving Instructor (ADI)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            Coventry CV1–CV6 · Warwick · Nuneaton
          </span>
        </div>
      </div>

      <p className="relative z-10 mt-6 text-xs text-slate-400">
        © {new Date().getFullYear()} Ignite Driving Academy · Coventry
      </p>
    </main>
  );
}
