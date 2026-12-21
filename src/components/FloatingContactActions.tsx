import { Phone } from 'lucide-react';

interface FloatingContactActionsProps {
  phoneNumber: string;
}

function toUkWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) return `44${digits.slice(1)}`;
  if (digits.startsWith('44')) return digits;
  return `44${digits}`;
}

export function FloatingContactActions({ phoneNumber }: FloatingContactActionsProps) {
  const phoneHref = `tel:${phoneNumber.replace(/\s+/g, '')}`;
  const waHref = `https://wa.me/${toUkWhatsAppDigits(phoneNumber)}?text=${encodeURIComponent(
    'Hi Ignite Driving Academy, I would like to ask about driving lessons in Coventry.'
  )}`;

  return (
    <div
      className="fixed left-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center gap-2"
      aria-label="Quick contact options"
    >
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Message Ignite Driving Academy on WhatsApp (${phoneNumber})`}
        className="min-h-[44px] h-11 inline-flex items-center gap-2 pl-3.5 pr-4 rounded-full bg-[#1FAF38] hover:bg-[#18912C] text-white font-bold text-sm shadow-[0_12px_28px_-8px_rgba(31,175,56,0.6)] border border-white/25 transition-all hover:scale-[1.03] active:scale-[0.98]"
      >
        <svg
          className="w-5 h-5 shrink-0 fill-current"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm5.82 14.08c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.14.11-1.84-.12-.42-.14-.97-.32-1.67-.62-2.94-1.27-4.86-4.24-5.01-4.44-.15-.2-1.2-1.59-1.2-3.04 0-1.45.76-2.16 1.03-2.46.27-.29.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.35 1.45.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.15.27.1 1.72.81 2.01.96.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
        </svg>
        <span className="sm:hidden">Chat</span>
        <span className="hidden sm:inline">WhatsApp</span>
      </a>

      <a
        href={phoneHref}
        aria-label={`Call Ignite Driving Academy on ${phoneNumber}`}
        title={`Call ${phoneNumber}`}
        className="w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full bg-[#061133] hover:bg-[#1B43B8] text-[#FAE392] border border-[#F2C144]/55 shadow-[0_12px_28px_-8px_rgba(6,17,51,0.7)] transition-all hover:scale-[1.05] active:scale-[0.98]"
      >
        <Phone className="w-4 h-4" aria-hidden="true" />
      </a>
    </div>
  );
}
