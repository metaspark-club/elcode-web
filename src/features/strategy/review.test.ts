import { expect, it } from 'vitest';
import {
  cardState,
  firstUnfinishedQuestion,
  formatDateValue,
  formatTimestamp,
  gapLabel,
  sectionRevisions,
} from './review';
import { testSection, untouched } from '../../test/testCatalog';

const section = testSection('s3');
it('sectionRevisions sends every question, 0 when never saved', () => {
  expect(
    sectionRevisions(section, new Map([['3.1', { ...untouched('3.1'), revision: 4 }]])),
  ).toEqual({ '3.1': 4, '3.2': 0, '3.3': 0, X1: 0 });
});
it('firstUnfinishedQuestion skips answered and deferred, treats never saved and in-progress as unfinished', () => {
  const saved = new Map([
    ['3.1', { ...untouched('3.1'), state: 'answered' as const }],
    ['3.2', { ...untouched('3.2'), state: 'decide_later' as const }],
    ['3.3', { ...untouched('3.3'), state: 'answered' as const }],
  ]);
  expect(firstUnfinishedQuestion(section, saved)?.id).toBe('X1');
  expect(
    firstUnfinishedQuestion(
      section,
      new Map([
        ['3.1', { ...untouched('3.1'), value: { 's3.segments': [{ id: 'a', name: 'Partial' }] } }],
      ]),
    )?.id,
  ).toBe('3.1');
  expect(
    firstUnfinishedQuestion(
      section,
      new Map(
        section.questions.map((q) => [
          q.id,
          { ...untouched(q.id), state: 'decide_later' as const },
        ]),
      ),
    ),
  ).toBeUndefined();
});
it('cardState prefers reviewed states from the package and otherwise keeps progress', () => {
  expect(cardState('add_details', 'reviewed')).toBe('reviewed');
  expect(cardState('ready', 'reviewed_with_gaps')).toBe('reviewed_with_gaps');
  expect(cardState('in_progress', 'not_ready')).toBe('in_progress');
  expect(cardState('ready', undefined)).toBe('ready');
});
it('gapLabel and formatDateValue', () => {
  expect([0, 1, 3].map(gapLabel)).toEqual(['No gaps', '1 gap', '3 gaps']);
  expect(formatDateValue('2026-11-24')).toBe('24 Nov 2026');
  expect(formatDateValue('Later')).toBe('Later');
});

it('formats timestamps in the workspace timezone', () => {
  expect(formatTimestamp('2026-07-01T23:30:00Z', 'Europe/London')).toContain('2 Jul 2026');
  expect(formatTimestamp('2026-11-24T21:00:00Z', 'Asia/Riyadh')).toContain('25 Nov 2026');
});
