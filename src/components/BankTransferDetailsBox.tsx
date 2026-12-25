import { useState } from 'react';
import { Check, Copy, Landmark, MessageCircle, ShieldCheck } from 'lucide-react';
import type { SiteSettings } from '../types';

export const DEFAULT_BANK_REFERENCE_INSTRUCTIONS =
  'Please use your full name as the payment reference so we can match your payment to your booking.';

export const LEGAL_TRADING_NAME =
  'Mohammed Farukh Khan trading as Ignite Driving Academy';

export const PRIVATE_BANK_TRANSFER_NOTICE =
  'Bank transfer details are sent securely on WhatsApp or email once your lesson slot is confirmed.';

export function formatUkSortCode(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 6);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
}

function buildWhatsappBankRequestUrl(
  settings: SiteSettings,
  amountGbp?: number,
  referenceId?: string
): string {
  const baseUrl = settings.socialLinks?.whatsapp?.trim() || 'https://wa.me/447866677667';
  const cleanPhone = baseUrl.includes('wa.me/')
    ? baseUrl.split('?')[0]
    : 'https://wa.me/447866677667';
  const parts = ['Hi Ignite Driving Academy,'];
  if (referenceId) {
    parts.push(`I have submitted booking request ${referenceId}.`);
  } else {
    parts.push('I would like to book a driving lesson.');
  }
  if (typeof amountGbp === 'number') {
    parts.push(`Amount: £${amountGbp.toFixed(2)}.`);
  }
  parts.push('Please confirm my slot and send your bank transfer details securely.');
  return `${cleanPhone}?text=${encodeURIComponent(parts.join(' '))}`;
}

interface BankTransferDetailsBoxProps {
  settings: SiteSettings;
  amountGbp?: number;
  referenceId?: string;
  compact?: boolean;
}

export function BankTransferDetailsBox({
  settings,
  amountGbp,
  referenceId,
  compact = false,
}: BankTransferDetailsBoxProps) {
  const [copiedRef, setCopiedRef] = useState(false);

  if (settings.bankTransferEnabled === false) {
    return null;
  }

  const accountName = settings.bankAccountName?.trim() || LEGAL_TRADING_NAME;
  const referenceInstructions =
    settings.bankReferenceHint?.trim() || DEFAULT_BANK_REFERENCE_INSTRUCTIONS;
  const whatsappUrl = buildWhatsappBankRequestUrl(settings, amountGbp, referenceId);

  const copyRef = (value: string) => {
    if (!value) return;
    try {
      void navigator.clipboard?.writeText(value);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
    setCopiedRef(true);
    window.setTimeout(() => setCopiedRef(false), 1800);
  };

  return (
    <div
      className={`rounded-xl border border-sky-200 bg-sky-50/90 text-slate-900 ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-3'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-100 border border-sky-200 flex items-center justify-center shrink-0 mt-0.5">
            <Landmark className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-bold text-[#061133] leading-snug">
              Pay by Bank Transfer (No Fee)
            </h4>
            {typeof amountGbp === 'number' && (
              <p className="text-xs sm:text-[13px] text-sky-900 mt-0.5">
                Amount to pay upfront:{' '}
                <strong className="font-mono tabular-nums text-[#061133]">
                  £{amountGbp.toFixed(2)}
                </strong>
              </p>
            )}
          </div>
        </div>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[#1B43B8] bg-white border border-sky-200 rounded-md px-2 py-0.5">
          £0 fee
        </span>
      </div>

      {/* Safe private delivery notice — raw sort code and account number are never published publicly */}
      <div className="rounded-lg border border-sky-200 bg-white px-3.5 py-3 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 text-xs sm:text-[13px] leading-relaxed">
          <p className="font-semibold text-[#061133]">{PRIVATE_BANK_TRANSFER_NOTICE}</p>
          <p className="text-slate-600">
            For your security against scams and scraping, we do not publish our sort code or account
            number publicly on the website.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 text-xs">
        <div className="bg-white border border-sky-200 rounded-lg px-3 py-2.5">
          <span className="block text-[11px] font-medium text-slate-500">Trading Name</span>
          <span className="block text-sm font-semibold text-[#061133] mt-0.5 break-words">
            {accountName}
          </span>
        </div>

        <div className="bg-white border border-sky-200 rounded-lg px-3 py-2.5 space-y-1">
          <span className="block text-[11px] font-medium text-slate-500">
            Payment Reference Instructions
          </span>
          <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            {referenceInstructions}
          </p>
          {referenceId && (
            <div className="pt-1.5 mt-1.5 border-t border-sky-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[11px] text-slate-500">Booking Reference</span>
                <span className="font-mono text-xs font-bold text-[#061133]">{referenceId}</span>
              </div>
              <button
                type="button"
                onClick={() => copyRef(referenceId)}
                aria-label="Copy Booking Reference"
                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#1B43B8] bg-sky-100 hover:bg-sky-200 border border-sky-200 rounded-md shrink-0 transition-colors"
              >
                {copiedRef ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span className="text-emerald-800">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
        <p className="text-xs sm:text-[13px] font-medium text-sky-950 leading-snug">
          Your booking will be confirmed once your transfer is received.
        </p>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg shrink-0 transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Book / Message on WhatsApp</span>
        </a>
      </div>
    </div>
  );
}
