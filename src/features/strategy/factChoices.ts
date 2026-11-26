import type { Fact } from '../../api/facts';
import type { StrategyField } from '../../api/strategy';
import { dateStatus, factStatuses, hasRestrictedSource, publicUses } from '../facts/facts';

export interface FactChoice {
  id: string;
  label: string;
}

/**
 * The facts a proof can link to: confirmed facts only. A linked fact that is no longer
 * confirmed, or no longer listed, stays first as the current choice so it isn't lost.
 */
export function factChoices(facts: readonly Fact[], selectedId: string): FactChoice[] {
  const confirmed = facts
    .filter((fact) => fact.status === 'confirmed')
    .map((fact) => ({ id: fact.id, label: `${fact.statement} · ${publicUses[fact.public_use]}` }));
  if (!selectedId || confirmed.some(({ id }) => id === selectedId)) return confirmed;
  const linked = facts.find(({ id }) => id === selectedId);
  return [
    {
      id: selectedId,
      label: linked ? `${linked.statement} · ${factStatuses[linked.status]}` : 'Unknown fact',
    },
    ...confirmed,
  ];
}

/** What the user should know about the linked fact, or null when it can appear in posts. */
export function factNote(fact: Fact | undefined, today: string): string | null {
  if (!fact)
    return 'This fact is no longer in this brand’s facts. Pick another fact before publishing.';
  if (fact.status === 'retired')
    return 'This fact is retired, so publishing is blocked. Restore and confirm it in Evidence & facts, or pick another fact.';
  if (fact.status === 'unconfirmed')
    return 'This fact is not confirmed, so publishing is blocked. Confirm it in Evidence & facts, or pick another fact.';
  if (fact.eligible_now) return null;
  const posts = 'The proof stays in the strategy, but it can’t appear in posts';
  if (fact.public_use === 'internal') return `Internal only. ${posts}.`;
  if (fact.needs_recheck) return `This fact is waiting for a re-check. ${posts} until then.`;
  if (hasRestrictedSource(fact)) return `This fact’s source file is restricted. ${posts}.`;
  const dates = dateStatus(fact, today);
  if (dates === 'Expired') return `This fact has expired. ${posts}.`;
  if (dates === 'Not yet valid') return `This fact is not valid yet. ${posts} until then.`;
  return `${posts} today.`;
}

/**
 * After a fact is picked, fill the row's first text field (the proof's statement) with the
 * fact's statement when the statement fits and the field is empty or still holds the previously
 * linked fact's statement (so it was filled, not typed). Typed text is kept.
 */
export function fillFromFact<T extends Record<string, unknown>>(
  fields: readonly StrategyField[],
  row: T,
  statement: string,
  previousStatement?: string,
): T {
  const target = fields.find((field) => field.kind === 'text');
  if (target?.kind !== 'text') return row;
  const current = row[target.key];
  const filled = previousStatement !== undefined && current === previousStatement;
  if (typeof current === 'string' && current.trim() !== '' && !filled) return row;
  // A statement that doesn't fit is left to the user; a filled one from the old fact is cleared.
  if (statement.length > target.max_length) return filled ? { ...row, [target.key]: '' } : row;
  return { ...row, [target.key]: statement };
}
