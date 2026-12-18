import type { GoogleReviewItem } from '../types';

const RATING_ONLY_FALLBACK = 'Verified 5-star Google Business Profile rating.';

function formatUkDateLabel(rawDate: string): string {
  const trimmed = rawDate.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(trimmed);
  if (!isoMatch) return trimmed || 'Google Review';
  const [, year, monthStr, dayStr] = isoMatch;
  const monthIdx = Number(monthStr) - 1;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = months[monthIdx] || monthStr;
  return `${Number(dayStr)} ${monthName} ${year}`;
}

function inferTestCentre(comment: string, defaultCentre = 'Coventry DTC (Bayton Road)'): string {
  const lower = comment.toLowerCase();
  if (lower.includes('@warwick') || lower.includes('warwick')) return 'Warwick (Wedgnock House) DTC';
  if (lower.includes('nuneaton')) return 'Nuneaton (Vernons Lane) DTC';
  return defaultCentre;
}

export function reviewDedupKey(review: Pick<GoogleReviewItem, 'reviewerName' | 'comment'>): string {
  const nameKey = review.reviewerName.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanedComment = review.comment.replace(/^[⭐★]+\s*/u, '').trim();
  const normalizedComment =
    cleanedComment === RATING_ONLY_FALLBACK || cleanedComment === ''
      ? 'verified5stargooglebusinessprofilerating'
      : cleanedComment.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
  return `${nameKey}::${normalizedComment}`;
}

export function mergeDeduplicatedReviews(
  existing: GoogleReviewItem[],
  incoming: GoogleReviewItem[]
): { merged: GoogleReviewItem[]; addedCount: number } {
  const seen = new Set(existing.map((r) => reviewDedupKey(r)));
  const uniqueNew: GoogleReviewItem[] = [];
  for (const item of incoming) {
    const key = reviewDedupKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueNew.push(item);
  }
  return {
    merged: [...uniqueNew, ...existing],
    addedCount: uniqueNew.length,
  };
}

/**
 * Parses multiple review formats cleanly:
 * 1) Markdown export (e.g. `## 1. Name — ★★★★★ (2025-08-08)` + comment + `**Instructor reply:** ...`)
 * 2) Pipe or tab lines (`Name | Date | Review text | Optional reply`)
 * 3) JSON array / Google Takeout `{ reviews: [...] }` format
 */
export function parseGoogleReviewsImport(
  rawInput: string,
  defaultCentre = 'Coventry DTC (Bayton Road)'
): GoogleReviewItem[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // 1) JSON Array or Google Takeout { reviews: [...] } format
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsedJson = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsedJson)
        ? parsedJson
        : parsedJson && typeof parsedJson === 'object' && Array.isArray((parsedJson as { reviews?: unknown[] }).reviews)
          ? (parsedJson as { reviews: unknown[] }).reviews
          : [];
      const out: GoogleReviewItem[] = [];
      list.forEach((raw, idx) => {
        if (!raw || typeof raw !== 'object') return;
        const obj = raw as Record<string, unknown>;
        const reviewerObj =
          obj.reviewer && typeof obj.reviewer === 'object'
            ? (obj.reviewer as Record<string, unknown>)
            : undefined;
        const replyObj =
          obj.reviewReply && typeof obj.reviewReply === 'object'
            ? (obj.reviewReply as Record<string, unknown>)
            : undefined;
        const fallbackName =
          typeof obj.name === 'string' && !obj.name.startsWith('accounts/') ? obj.name : '';
        const reviewerName = String(
          obj.reviewerName || reviewerObj?.displayName || obj.author || fallbackName || ''
        ).trim();

        const rawComment = String(obj.comment || obj.text || obj.review || '')
          .replace(/^[⭐★]+\s*/u, '')
          .replace(/Lucky\s*Driving\s*School(?:\s+Coventry)?/gi, 'Ignite Driving Academy')
          .replace(/\s+/g, ' ')
          .trim();
        const reply = String(obj.instructorReply || obj.reply || replyObj?.comment || '')
          .replace(/Lucky\s*Driving\s*School(?:\s+Coventry)?/gi, 'Ignite Driving Academy')
          .replace(/\s+/g, ' ')
          .trim();
        const starStr = String(obj.starRating || '').toUpperCase();
        const rating: 5 | 4 =
          Number(obj.rating) === 4 || starStr === 'FOUR' ? 4 : 5;
        const comment = rawComment || (reviewerName && (starStr || reply) ? RATING_ONLY_FALLBACK : '');
        if (!reviewerName || !comment) return;

        const rawDate = String(
          obj.dateLabel || obj.date || obj.createTime || obj.publishTime || obj.updateTime || 'Google Review'
        ).slice(0, 32);
        const testCentre = String(obj.testCentre || '').trim() || inferTestCentre(comment, defaultCentre);

        out.push({
          id: `rev-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          reviewerName: reviewerName.slice(0, 80),
          rating,
          dateLabel: formatUkDateLabel(rawDate),
          testCentre,
          comment: comment.slice(0, 1200),
          instructorReply: reply ? reply.slice(0, 400) : undefined,
          sourceLabel: 'Google Business Profile · Ignite Driving Academy',
        });
      });
      if (out.length > 0) return out;
    } catch {
      // Fall through to markdown / pipe parser
    }
  }

  // 2) Markdown blocks (matching google_reviews_clean.md format)
  if (/^##\s+/m.test(trimmed)) {
    const blocks = trimmed.split(/^##\s+/m).slice(1);
    const parsedMd: GoogleReviewItem[] = [];
    blocks.forEach((block, idx) => {
      const lines = block
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l !== '---');
      if (lines.length === 0) return;

      const headerLine = lines[0];
      // e.g. "1. Vishwak Senan Ganesan — ★★★★★ (2025-08-08)"
      const headerMatch = /^(?:\d+\.\s*)?(.+?)(?:\s+[—–-]\s+([★⭐]+|\d\/5)\s*(?:\(([^)]+)\))?)?$/.exec(
        headerLine
      );
      const reviewerName = (headerMatch?.[1] || headerLine).trim().slice(0, 80);
      const starsStr = headerMatch?.[2] || '';
      const rawDate = (headerMatch?.[3] || 'Google Review').trim();
      const rating: 5 | 4 = starsStr.length === 4 ? 4 : 5;

      const bodyLines: string[] = [];
      let instructorReply = '';
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const replyMatch = /^\*{0,2}Instructor reply:\*{0,2}\s*(.+)$/i.exec(line);
        if (replyMatch) {
          instructorReply = replyMatch[1].trim();
        } else {
          bodyLines.push(line);
        }
      }
      const comment = bodyLines.join(' ').replace(/^[⭐★]+\s*/, '').trim();
      if (!reviewerName || !comment) return;

      parsedMd.push({
        id: `rev-md-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        reviewerName,
        rating,
        dateLabel: formatUkDateLabel(rawDate),
        testCentre: inferTestCentre(comment, defaultCentre),
        comment: comment.replace(/Lucky\s*Driving\s*School(?:\s+Coventry)?/gi, 'Ignite Driving Academy').slice(0, 1200),
        instructorReply: instructorReply ? instructorReply.slice(0, 400) : undefined,
        sourceLabel: 'Google Business Profile · Ignite Driving Academy',
      });
    });
    if (parsedMd.length > 0) return parsedMd;
  }

  // 3) Pipe or tab separated lines: Name | Date | Comment | Optional Reply
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parsedLines: GoogleReviewItem[] = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const parts = line.includes('|') ? line.split('|') : line.split('\t');
    if (parts.length < 2) continue;
    const reviewerName = parts[0].trim().slice(0, 80);
    if (parts.length === 2) {
      const comment = parts[1].trim().slice(0, 1200);
      if (reviewerName && comment) {
        parsedLines.push({
          id: `rev-line-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          reviewerName,
          rating: 5,
          dateLabel: 'Google Review',
          testCentre: inferTestCentre(comment, defaultCentre),
          comment,
          sourceLabel: 'Google Business Profile',
        });
      }
    } else {
      const dateLabel = formatUkDateLabel(parts[1].trim().slice(0, 32) || 'Google Review');
      const comment = parts[2].trim().slice(0, 1200);
      const reply = parts.slice(3).join(' ').trim().slice(0, 400);
      if (reviewerName && comment) {
        parsedLines.push({
          id: `rev-line-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          reviewerName,
          rating: 5,
          dateLabel,
          testCentre: inferTestCentre(comment, defaultCentre),
          comment,
          instructorReply: reply || undefined,
          sourceLabel: 'Google Business Profile',
        });
      }
    }
  }
  return parsedLines;
}
