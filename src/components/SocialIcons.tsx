import type { SiteSettings, SocialPlatformId } from '../types';
import { getPlatformProfileUrl, SOCIAL_PLATFORMS } from '../lib/socialShare';

export function SocialIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: SocialPlatformId;
  className?: string;
}) {
  switch (platform) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M13.5 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V21h3.3z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M16.6 5.8c-.9-1-1.4-2.2-1.5-3.5h-3v13.2c0 1.4-1.1 2.5-2.5 2.5s-2.5-1.1-2.5-2.5 1.1-2.5 2.5-2.5c.3 0 .5 0 .8.1V10c-.3 0-.5-.1-.8-.1-3.1 0-5.6 2.5-5.6 5.6S6.5 21 9.6 21s5.6-2.5 5.6-5.6V8.9c1.2.9 2.6 1.4 4.2 1.4v-3c-1.1 0-2.1-.5-2.8-1.5z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C2 8.9 2 12 2 12s0 3.1.4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8zM10 15.2V8.8l5.3 3.2-5.3 3.2z" />
        </svg>
      );
    case 'google':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.35 11.1H12v2.9h5.35c-.25 1.5-1.7 4.2-5.35 4.2a5.7 5.7 0 0 1 0-11.4c2.1 0 3.45.9 4.25 1.65l2.2-2.1A8.8 8.8 0 0 0 12 3.6a8.8 8.8 0 1 0 0 17.6c5.1 0 8.5-3.6 8.5-8.65 0-.6-.05-1-.15-1.45z" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12.04 2a9.9 9.9 0 0 0-8.57 14.85L2 22l5.3-1.39A9.92 9.92 0 1 0 12.04 2zm0 18.1a8.2 8.2 0 0 1-4.18-1.14l-.3-.18-3.14.82.84-3.06-.2-.31a8.2 8.2 0 1 1 7.02 3.87zm4.5-6.15c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.63.8-.78.97-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.34.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.42-.55-.42h-.47c-.16 0-.43.06-.65.3-.23.25-.86.84-.86 2.05s.88 2.38 1 2.54c.13.17 1.73 2.65 4.2 3.71.59.25 1.05.4 1.4.52.59.19 1.13.16 1.55.1.48-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.47-.29z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
  }
}

export function SocialLinksRow({
  settings,
  tone = 'light',
  showLabels = true,
}: {
  settings: SiteSettings;
  tone?: 'light' | 'dark';
  showLabels?: boolean;
}) {
  const baseClass =
    tone === 'dark'
      ? 'bg-white/10 hover:bg-white/20 text-white border-white/15'
      : 'bg-white hover:bg-[#EEF2FC] text-slate-800 hover:text-[#0F276F] border-slate-200 hover:border-[#1B43B8]/40';

  return (
    <div className="flex flex-wrap items-center gap-2">
      {SOCIAL_PLATFORMS.map((platform) => (
        <a
          key={platform.id}
          href={getPlatformProfileUrl(platform.id, settings)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Follow Ignite Driving Academy on ${platform.label}`}
          className={`inline-flex items-center justify-center gap-2 border rounded-lg transition-colors text-base font-medium whitespace-nowrap min-h-[44px] ${
            showLabels ? 'px-3.5 py-2' : 'w-11 h-11 min-w-[44px]'
          } ${baseClass}`}
        >
          <SocialIcon platform={platform.id} className="w-4 h-4 shrink-0" />
          {showLabels && <span>{platform.shortLabel}</span>}
        </a>
      ))}
    </div>
  );
}
