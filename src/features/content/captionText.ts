import type { CaptionCandidate } from '../../api/captions';

export const captionLimit = 2200;
export const instructionsLimit = 1000;

export function formatHashtag(hashtag: string): string {
  const trimmed = hashtag.trim();
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

/** A candidate's caption with only the hashtags it doesn't already contain added at the end. */
export function candidateText(candidate: CaptionCandidate): string {
  const existingTags = new Set(
    (candidate.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? []).map((tag) => tag.toLowerCase()),
  );
  const additions = candidate.hashtags.map(formatHashtag).filter((tag) => {
    const key = tag.toLowerCase();
    if (tag === '#' || existingTags.has(key)) return false;
    existingTags.add(key);
    return true;
  });
  return [candidate.caption.trim(), additions.join(' ')].filter(Boolean).join('\n\n');
}
