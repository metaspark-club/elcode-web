export type FieldRole = 'hook' | 'cta';

const hashtagsOnly = /^(?:#[\p{L}\p{M}\p{N}_]+\s*)+$/u;

// Split after end punctuation, so each sentence stays an exact piece of the caption.
const sentences = (line: string) => line.split(/(?<=[.!?\u061F])\s+/u);

/**
 * The text to suggest for a role: the first sentence for the hook; for the CTA, the last sentence
 * of the last line that isn't only hashtags. Generated captions are often one long line.
 */
export function defaultTarget(caption: string, role: FieldRole): string {
  const lines = caption
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (role === 'hook') return sentences(lines[0] ?? '')[0] ?? '';
  const last = lines.filter((line) => !hashtagsOnly.test(line)).at(-1) ?? '';
  return (
    sentences(last)
      .filter((sentence) => !hashtagsOnly.test(sentence))
      .at(-1) ?? ''
  );
}

export type TargetProblem = 'empty' | 'missing' | 'repeated';

/** Why the API would refuse this text as a rewrite target: it must appear exactly once (D-37). */
export function targetProblem(caption: string, target: string): TargetProblem | null {
  if (!target.trim()) return 'empty';
  const first = caption.indexOf(target);
  if (first < 0) return 'missing';
  if (caption.indexOf(target, first + target.length) >= 0) return 'repeated';
  return null;
}

export const targetProblemMessage: Record<TargetProblem, string> = {
  empty: 'Enter the text to rewrite.',
  missing: 'This text isn’t in the saved caption. Copy it exactly.',
  repeated: 'This text appears more than once in the caption. Add more words so it’s unique.',
};
