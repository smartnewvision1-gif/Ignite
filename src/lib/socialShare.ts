import type { PassMediaPost, SiteSettings, SocialPlatformId, TransmissionType } from '../types';
import { sanitizeUrl } from './sanitize';

export interface SocialPlatformMeta {
  id: SocialPlatformId;
  label: string;
  shortLabel: string;
  postActionLabel: string;
  accentClass: string;
  placeholderUrl: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: 'facebook',
    label: 'Facebook',
    shortLabel: 'Facebook',
    postActionLabel: 'Open Facebook',
    accentClass: 'bg-[#1877F2] hover:bg-[#1464CC] text-white',
    placeholderUrl: 'https://www.facebook.com/yourpage',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    shortLabel: 'Instagram',
    postActionLabel: 'Open Instagram',
    accentClass: 'bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] hover:opacity-95 text-white',
    placeholderUrl: 'https://www.instagram.com/yourhandle/',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    postActionLabel: 'Upload to TikTok',
    accentClass: 'bg-slate-950 hover:bg-slate-800 text-white',
    placeholderUrl: 'https://www.tiktok.com/@yourhandle',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    postActionLabel: 'YouTube Studio',
    accentClass: 'bg-[#FF0000] hover:bg-[#CC0000] text-white',
    placeholderUrl: 'https://www.youtube.com/@yourchannel',
  },
  {
    id: 'google',
    label: 'Google Business',
    shortLabel: 'Google',
    postActionLabel: 'Google Profile',
    accentClass: 'bg-[#1B43B8] hover:bg-[#153594] text-white',
    placeholderUrl: 'https://share.google/tyJpkHLOGfBT5P8X0',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    shortLabel: 'WhatsApp',
    postActionLabel: 'Share WhatsApp',
    accentClass: 'bg-[#1FAF38] hover:bg-[#19912E] text-white',
    placeholderUrl: 'https://wa.me/447866677667',
  },
  {
    id: 'x',
    label: 'X',
    shortLabel: 'X',
    postActionLabel: 'Post on X',
    accentClass: 'bg-slate-900 hover:bg-slate-700 text-white',
    placeholderUrl: 'https://x.com/yourhandle',
  },
];

export const DEFAULT_PASS_HASHTAGS =
  '#IgniteDrivingAcademy #CoventryDrivingLessons #WarwickDrivingLessons #NuneatonDrivingLessons #Bedworth #PassedDrivingTest #DVSAApproved #FirstTimePass #Coventry #07866677667';

export function generatePassCaption(params: {
  learnerName: string;
  testCentre: string;
  transmission: TransmissionType;
  resultBadge: string;
  phoneNumber: string;
  leadInstructorName: string;
  canonicalUrl: string;
}): string {
  const name = params.learnerName.trim() || 'our brilliant learner';
  const result = params.resultBadge.trim() || 'passed their UK practical driving test';
  return `Huge congratulations to ${name} who ${result.toLowerCase().startsWith('pass') ? result : `passed (${result})`} at ${params.testCentre} in ${params.transmission.toLowerCase()} tuition with ${params.leadInstructorName} at IGNITE DRIVING ACADEMY! Drive safe and enjoy your new independence. Ready to book your DVSA Approved Driving Instructor (ADI) lessons in Coventry, Warwick or Nuneaton? Call or WhatsApp ${params.phoneNumber} or visit ${params.canonicalUrl}`;
}

export function buildFullPostCaption(
  post: Pick<PassMediaPost, 'caption' | 'hashtags'>
): string {
  const cleanCaption = post.caption.trim();
  const cleanTags = post.hashtags.trim();
  return cleanTags ? `${cleanCaption}\n\n${cleanTags}` : cleanCaption;
}

export function getPlatformProfileUrl(
  platform: SocialPlatformId,
  settings: SiteSettings
): string {
  const raw =
    platform === 'google'
      ? settings.socialLinks.google || settings.googleReviewsUrl
      : settings.socialLinks[platform];
  const fallback =
    SOCIAL_PLATFORMS.find((p) => p.id === platform)?.placeholderUrl ||
    settings.canonicalUrl;
  return sanitizeUrl(raw, fallback);
}

export function getPlatformPostUrl(
  platform: SocialPlatformId,
  settings: SiteSettings,
  fullCaption: string
): string {
  const encodedText = encodeURIComponent(fullCaption);
  const encodedUrl = encodeURIComponent(settings.canonicalUrl);
  switch (platform) {
    case 'whatsapp':
      return `https://api.whatsapp.com/send?text=${encodedText}`;
    case 'x':
      return `https://x.com/intent/tweet?text=${encodeURIComponent(fullCaption.slice(0, 265))}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`;
    case 'tiktok':
      return 'https://www.tiktok.com/upload';
    case 'youtube':
      return 'https://studio.youtube.com/';
    case 'instagram':
      return getPlatformProfileUrl('instagram', settings);
    case 'google':
      return getPlatformProfileUrl('google', settings);
  }
}

export async function triggerNativeShare(opts: {
  title: string;
  text: string;
  url: string;
  file?: File | null;
}): Promise<'shared-with-file' | 'shared-text' | 'copied' | 'cancelled'> {
  try {
    await navigator.clipboard.writeText(opts.text);
  } catch {
    // Clipboard access may be denied in some frames
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (
        opts.file &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [opts.file] })
      ) {
        await navigator.share({
          title: opts.title,
          text: opts.text,
          files: [opts.file],
        });
        return 'shared-with-file';
      }
      await navigator.share({
        title: opts.title,
        text: opts.text,
        url: opts.url,
      });
      return 'shared-text';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  return 'copied';
}
