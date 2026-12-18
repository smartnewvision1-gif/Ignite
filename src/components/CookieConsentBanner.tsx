import { Cookie } from 'lucide-react';
import type { LegalDocId } from '../types';

interface CookieConsentBannerProps {
  visible: boolean;
  onAcceptAll: () => void;
  onEssentialOnly: () => void;
  onOpenPolicy: (doc: LegalDocId) => void;
}

export function CookieConsentBanner({
  visible,
  onAcceptAll,
  onEssentialOnly,
  onOpenPolicy,
}: CookieConsentBannerProps) {
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Cookie preferences"
      className="fixed bottom-20 sm:bottom-4 left-3 right-3 sm:left-6 sm:right-auto sm:max-w-lg z-40 bg-[#0A1B4D] text-slate-100 border border-white/20 rounded-xl shadow-2xl p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <Cookie className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-3 text-sm leading-[1.5]">
          <p className="text-slate-200">
            We use essential cookies and browser storage to run lesson bookings, save preferences, and protect
            our site. By continuing, you agree to our{' '}
            <button
              type="button"
              onClick={() => onOpenPolicy('terms')}
              className="min-h-[44px] inline-flex items-center text-[#FAE392] underline hover:text-amber-200 font-semibold"
            >
              Terms
            </button>
            ,{' '}
            <button
              type="button"
              onClick={() => onOpenPolicy('privacy')}
              className="min-h-[44px] inline-flex items-center text-[#FAE392] underline hover:text-amber-200 font-semibold"
            >
              Privacy
            </button>{' '}
            &amp;{' '}
            <button
              type="button"
              onClick={() => onOpenPolicy('cookies')}
              className="min-h-[44px] inline-flex items-center text-[#FAE392] underline hover:text-amber-200 font-semibold"
            >
              Cookie Policy
            </button>
            .
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onAcceptAll}
              className="min-h-[44px] px-4 py-2 text-base font-bold text-[#0A1B4D] bg-[#F59E0B] hover:bg-amber-400 rounded-lg transition-colors"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={onEssentialOnly}
              className="min-h-[44px] px-4 py-2 text-base font-medium text-white border border-white/30 hover:bg-white/10 rounded-lg transition-colors"
            >
              Essential Only
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
