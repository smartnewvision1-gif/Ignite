import type { PassMediaPost } from '../types';

export function extractPassNumber(
  post: Pick<PassMediaPost, 'passNumber' | 'resultBadge' | 'learnerName' | 'caption' | 'fileName'>
): number | null {
  if (typeof post.passNumber === 'number' && Number.isFinite(post.passNumber) && post.passNumber > 0) {
    return Math.floor(post.passNumber);
  }
  const fields = [post.resultBadge, post.learnerName, post.fileName, post.caption];
  for (const field of fields) {
    if (!field) continue;
    const match = /(?:pass\s*#?\s*|#)(\d{1,5})\b/i.exec(field);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

export function sortPassPostsInSequence(posts: PassMediaPost[]): PassMediaPost[] {
  return [...posts]
    .map((post, index) => ({
      post,
      index,
      num: extractPassNumber(post),
    }))
    .sort((a, b) => {
      if (a.num !== null && b.num !== null) {
        if (a.num !== b.num) return a.num - b.num;
        if (a.post.id !== b.post.id) return a.post.id.localeCompare(b.post.id);
        return a.index - b.index;
      }
      if (a.num !== null) return -1;
      if (b.num !== null) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.post);
}

export function getNextPassSequenceNumber(posts: PassMediaPost[]): number {
  let maxNum = 0;
  for (const post of posts) {
    const n = extractPassNumber(post);
    if (n !== null && n > maxNum) maxNum = n;
  }
  return maxNum > 0 ? maxNum + 1 : 1;
}

export function mergeSeededPassPosts(
  existing: PassMediaPost[],
  seeded: PassMediaPost[],
  deletedIds: string[] = []
): PassMediaPost[] {
  const deletedSet = new Set(deletedIds);
  const existingIds = new Set(existing.map((p) => p.id));
  const existingImages = new Set(existing.map((p) => p.imageUrl).filter(Boolean));
  const combined = [...existing];

  for (const seed of seeded) {
    if (deletedSet.has(seed.id)) continue;
    if (existingIds.has(seed.id)) continue;
    if (seed.imageUrl && existingImages.has(seed.imageUrl)) continue;
    combined.push(seed);
  }

  return sortPassPostsInSequence(combined);
}
