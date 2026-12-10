import type { StrategyAnswer } from '../../api/strategy';
import { expect, it } from 'vitest';
import { displayState, sectionProgress } from './progress';
import { untouched, testQuestion, testSection } from '../../test/testCatalog';

const section = testSection('s3');
it('displays a partial empty answer as in progress and preserves saved states', () => {
  const question = testQuestion('3.1');
  expect(displayState(question, untouched(question.id))).toBe('empty');
  expect(
    displayState(question, {
      ...untouched(question.id),
      value: { 's3.segments': [{ id: 'a', name: 'Owners' }] },
    }),
  ).toBe('in_progress');
  for (const state of ['answered', 'decide_later', 'suggested', 'conflict'] as const)
    expect(displayState(question, { ...untouched(question.id), state })).toBe(state);
});
it('counts untouched, partial and ready sections with answered and deferred questions', () => {
  expect(sectionProgress(section, new Map())).toEqual({
    answered: 0,
    deferred: 0,
    total: 4,
    state: 'add_details',
  });
  const answers = new Map<string, StrategyAnswer>([
    [testQuestion('3.1').id, { ...untouched(testQuestion('3.1').id), state: 'answered' as const }],
  ]);
  expect(sectionProgress(section, answers).state).toBe('in_progress');
  for (const question of section.questions.slice(1))
    answers.set(question.id, { ...untouched(question.id), state: 'decide_later' });
  expect(sectionProgress(section, answers)).toEqual({
    answered: 1,
    deferred: 3,
    total: 4,
    state: 'ready',
  });
});
