import { describe, expect, it } from 'vitest';
import { defaultTarget, targetProblem } from './rewriteTarget';

const caption =
  'Mornings feel better.\n\nTrain with us at 7 am.\nBook your free trial.\n\n#Training #Gym';

describe('defaultTarget', () => {
  it('suggests the first line as the hook', () => {
    expect(defaultTarget(caption, 'hook')).toBe('Mornings feel better.');
  });

  it('suggests the last line that is not only hashtags as the CTA', () => {
    expect(defaultTarget(caption, 'cta')).toBe('Book your free trial.');
    expect(defaultTarget('Join us #today', 'cta')).toBe('Join us #today');
  });

  it('suggests nothing for an empty caption or one with only hashtags', () => {
    expect(defaultTarget('  \n ', 'hook')).toBe('');
    expect(defaultTarget('#Gym #Training', 'cta')).toBe('');
  });
});

describe('targetProblem', () => {
  it('accepts text that appears exactly once', () => {
    expect(targetProblem(caption, 'Book your free trial.')).toBeNull();
  });

  it('refuses empty, missing and repeated text', () => {
    expect(targetProblem(caption, '  ')).toBe('empty');
    expect(targetProblem(caption, 'Book a class')).toBe('missing');
    expect(targetProblem(caption, 'Train')).toBe('repeated');
  });
});
