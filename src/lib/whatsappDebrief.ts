import type { DvsaSkillLevel } from '../types';
import { DVSA_27_SKILLS } from '../data/dvsaSkillsData';

/**
 * Formats a UK phone number for WhatsApp `wa.me` links:
 * strips all spaces/non-digits and replaces a leading 0 with 44.
 * Example: "07700 900123" -> "447700900123"
 * Example: "447700900123" -> "447700900123"
 * Returns empty string if no usable number is saved.
 */
export function formatUkWhatsAppNumber(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0044')) return `44${digits.slice(4)}`;
  if (digits.startsWith('0')) return `44${digits.slice(1)}`;
  return digits;
}

export interface PupilDebriefWhatsAppInput {
  pupilName: string;
  instructorName?: string;
  whatWentWell: string;
  focusNextLesson: string;
  testReadyScore: number;
  progressLink?: string;
  academyPhone?: string;
}

/**
 * Builds strictly pupil-friendly WhatsApp debrief copy.
 * NEVER includes private instructor notes or "Instructor Prep Briefing".
 */
export function buildPupilDebriefWhatsAppMessage(input: PupilDebriefWhatsAppInput): string {
  const firstName = (input.pupilName || 'there').trim().split(/\s+/)[0] || 'there';
  const score = Math.max(0, Math.min(100, Math.round(input.testReadyScore)));
  const lines = [
    `Hi ${firstName}! Here is your Ignite Driving Academy lesson summary${input.instructorName ? ` with ${input.instructorName}` : ''}:`,
    '',
    `✅ What Went Well:`,
    input.whatWentWell.trim() || 'Great focus and steady progress throughout today’s lesson.',
    '',
    `🎯 Focus for Next Lesson:`,
    input.focusNextLesson.trim() || 'Continue building smooth, independent routines across local Coventry routes.',
    '',
    `📊 Updated Test Ready Score: ${score}%`,
  ];

  if (input.progressLink && /^https?:\/\//i.test(input.progressLink.trim())) {
    lines.push('', `View your My Progress page anytime:`, input.progressLink.trim());
  }

  if (input.academyPhone) {
    lines.push('', `Questions or next slot? Call/WhatsApp ${input.academyPhone}`);
  }

  return lines.join('\n');
}

/**
 * Opens `https://wa.me/<44...>?text=<encoded>` when a pupil WhatsApp number is saved,
 * or `https://wa.me/?text=<encoded>` so the instructor can pick a contact in WhatsApp.
 */
export function buildWhatsAppDirectUrl(rawPhone: string | undefined | null, message: string): string {
  const formatted = formatUkWhatsAppNumber(rawPhone);
  const encoded = encodeURIComponent(message);
  if (formatted && formatted.length >= 10) {
    return `https://wa.me/${formatted}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function buildProgressShareUrl(token: string): string {
  const safeToken = token.trim();
  if (!safeToken) return '';
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/progress/${encodeURIComponent(safeToken)}`;
  }
  return `https://www.ignitedrivingacademy.com/progress/${encodeURIComponent(safeToken)}`;
}

export interface PupilCompetencyGroup {
  id: string;
  label: string;
  level: number;
  rawAverage: number;
  skillCount: number;
  skills: Array<{ id: string; number: number; title: string; level: DvsaSkillLevel }>;
}

const COMPETENCY_GROUPS: Array<{ id: string; label: string; skillNumbers: number[] }> = [
  { id: 'control', label: 'Control', skillNumbers: [1, 2, 3] },
  { id: 'junctions_roundabouts', label: 'Junctions & Roundabouts', skillNumbers: [10, 11, 12, 13] },
  { id: 'positioning_mirrors', label: 'Positioning & Mirrors', skillNumbers: [4, 5, 6, 7, 8, 9, 15, 18, 19] },
  { id: 'manoeuvres', label: 'Manoeuvres', skillNumbers: [20, 21, 22, 23, 24] },
  { id: 'independent_driving', label: 'Independent Driving', skillNumbers: [14, 16, 17, 25, 26] },
  { id: 'show_me_tell_me', label: 'Show Me/Tell Me', skillNumbers: [27] },
];

export function mapSkillsToSixCompetencies(
  skillsMap?: Record<string, DvsaSkillLevel>
): PupilCompetencyGroup[] {
  return COMPETENCY_GROUPS.map((group) => {
    const matched = DVSA_27_SKILLS.filter((s) => group.skillNumbers.includes(s.number)).map((s) => ({
      id: s.id,
      number: s.number,
      title: s.title,
      level: (skillsMap?.[s.id] ?? 0) as DvsaSkillLevel,
    }));
    const sum = matched.reduce((acc, s) => acc + s.level, 0);
    const avg = matched.length > 0 ? sum / matched.length : 0;
    return {
      id: group.id,
      label: group.label,
      level: avg > 0 ? Math.max(1, Math.min(5, Math.round(avg))) : 0,
      rawAverage: Number(avg.toFixed(1)),
      skillCount: matched.length,
      skills: matched,
    };
  });
}

export function getCompetencyLevelLabel(level: number): string {
  switch (level) {
    case 5:
      return 'Independent';
    case 4:
      return 'Seldom prompted';
    case 3:
      return 'Prompted';
    case 2:
      return 'Helped';
    case 1:
      return 'Introduced';
    default:
      return 'Not started';
  }
}
