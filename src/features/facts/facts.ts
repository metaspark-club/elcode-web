import type { Fact } from '../../api/facts';

export const factTypes = {
  offer: 'Offer',
  number: 'Number',
  proof: 'Proof',
  policy: 'Policy',
  credential: 'Credential',
  partnership: 'Partnership',
  testimonial: 'Testimonial',
  claim_of_belief: 'Belief',
  date: 'Date',
} satisfies Record<Fact['type'], string>;

export const factStatuses = {
  unconfirmed: 'Unconfirmed',
  confirmed: 'Confirmed',
  retired: 'Retired',
} satisfies Record<Fact['status'], string>;

export const supportLevels = {
  stated: 'Stated',
  documented: 'Documented',
  aspirational: 'Aspirational',
} satisfies Record<Fact['support_level'], string>;

export const publicUses = {
  yes: 'Yes, publicly',
  internal: 'Internal only',
  conditional: 'Only with a condition',
} satisfies Record<Fact['public_use'], string>;

export function optionValue<T extends string>(
  options: Record<T, string>,
  value: string,
): value is T {
  return Object.hasOwn(options, value);
}

export function supportFor(
  type: Fact['type'],
  support: Fact['support_level'],
): Fact['support_level'] {
  return type === 'claim_of_belief' ? 'aspirational' : support;
}

export function dateStatus(fact: Fact, today: string) {
  if (fact.valid_to && fact.valid_to < today) return 'Expired';
  if (fact.valid_from && fact.valid_from > today) return 'Not yet valid';
  return null;
}

/**
 * Public proof: a fact the API says can appear in posts today (`eligible_now`, which covers status,
 * re-checks, dates, prices and the source file's rules, D-31), used without a condition and with
 * factual support. Eligibility itself is never re-derived here (D-40).
 */
export function countsAsPublicProof(fact: Fact) {
  return (
    fact.eligible_now &&
    fact.public_use === 'yes' &&
    supportFor(fact.type, fact.support_level) !== 'aspirational'
  );
}

/** A confirmed fact the API says can't appear in posts today; other statuses say so themselves. */
export function blockedFromPosts(fact: Fact) {
  return fact.status === 'confirmed' && !fact.eligible_now;
}

export function factSourceLabel(source: Exclude<Fact['source'], 'user_statement'>) {
  return [
    source.passage_label,
    source.page === null ? null : `Page ${String(source.page)}`,
    source.heading,
  ]
    .filter(Boolean)
    .join(' · ');
}

const dateFormat = new Intl.DateTimeFormat('en', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export function formatDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function formatAddedDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(value));
}
