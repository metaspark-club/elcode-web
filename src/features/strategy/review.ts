import type {
  PackageSectionStatus,
  StrategyAnswer,
  StrategyPackage,
  StrategyQuestion,
  StrategySection,
} from '../../api/strategy';
import { displayState, type SectionState } from './progress';

export type CardState = SectionState | 'reviewed' | 'reviewed_with_gaps' | 'not_ready';
export const cardStateLabels: Record<CardState, string> = {
  add_details: 'Add details',
  in_progress: 'In progress',
  ready: 'Ready to review',
  reviewed: 'Reviewed',
  reviewed_with_gaps: 'Reviewed with gaps',
  not_ready: 'Not ready',
};
export function cardState(
  progress: SectionState,
  status: PackageSectionStatus | undefined,
): CardState {
  return status === 'reviewed' || status === 'reviewed_with_gaps' ? status : progress;
}
export function reviewListState(status: PackageSectionStatus): CardState {
  return status;
}
export function sectionRevisions(
  section: StrategySection,
  saved: ReadonlyMap<string, StrategyAnswer>,
): Record<string, number> {
  return Object.fromEntries(section.questions.map((q) => [q.id, saved.get(q.id)?.revision ?? 0]));
}
export function firstUnfinishedQuestion(
  section: StrategySection,
  saved: ReadonlyMap<string, StrategyAnswer>,
): StrategyQuestion | undefined {
  return section.questions.find((q) => {
    const answer = saved.get(q.id);
    const state = answer ? displayState(q, answer) : 'empty';
    return state !== 'answered' && state !== 'decide_later';
  });
}
export function reviewedCount(pkg: StrategyPackage): number {
  return pkg.sections.filter((s) => s.status === 'reviewed' || s.status === 'reviewed_with_gaps')
    .length;
}
export function gapLabel(count: number): string {
  return count === 0 ? 'No gaps' : count === 1 ? '1 gap' : `${String(count)} gaps`;
}
export function formatTimestamp(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}
export function formatDateValue(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(`${value}T00:00:00Z`),
      )
    : value;
}
export const versionNumberPattern = /^[1-9][0-9]{0,5}$/;
