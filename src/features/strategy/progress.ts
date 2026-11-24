import type { StrategyAnswer, StrategyQuestion, StrategySection } from '../../api/strategy';
import { hasContent } from './answerValue';
export type DisplayState =
  'empty' | 'in_progress' | 'answered' | 'decide_later' | 'suggested' | 'conflict';
export const displayStateLabels: Record<DisplayState, string> = {
  empty: 'Not started',
  in_progress: 'In progress',
  answered: 'Answered',
  decide_later: 'Left for later',
  suggested: 'Needs your review',
  conflict: 'Needs a correction',
};
export function displayState(question: StrategyQuestion, answer: StrategyAnswer): DisplayState {
  return answer.state === 'empty' && hasContent(question, answer.value)
    ? 'in_progress'
    : answer.state;
}
export type SectionState = 'add_details' | 'in_progress' | 'ready';
export const sectionStateLabels: Record<SectionState, string> = {
  add_details: 'Add details',
  in_progress: 'In progress',
  ready: 'Ready to review',
};
export function sectionProgress(
  section: StrategySection,
  answers: ReadonlyMap<string, StrategyAnswer>,
): { answered: number; deferred: number; total: number; state: SectionState } {
  const states = section.questions.map((question) => {
    const answer = answers.get(question.id);
    return answer ? displayState(question, answer) : 'empty';
  });
  const answered = states.filter((state) => state === 'answered').length;
  const deferred = states.filter((state) => state === 'decide_later').length;
  return {
    answered,
    deferred,
    total: states.length,
    state:
      answered + deferred === states.length
        ? 'ready'
        : states.every((state) => state === 'empty')
          ? 'add_details'
          : 'in_progress',
  };
}
