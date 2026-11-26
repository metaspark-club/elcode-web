import { describe, expect, it } from 'vitest';
import type { Fact } from '../../api/facts';
import { factChoices, factNote, fillFromFact } from './factChoices';
import type { StrategyField } from '../../api/strategy';

// 4.3's proof row, as in the catalog.
const proofFields: StrategyField[] = [
  {
    key: 'statement',
    label: 'Statement',
    required: true,
    kind: 'text',
    max_length: 200,
    multiline: false,
    format: 'plain',
  },
  { key: 'fact_id', label: 'Fact', required: true, kind: 'fact' },
];

const base: Fact = {
  id: 'f-confirmed',
  brand_id: 'brand',
  statement: 'Trusted by 120 studios.',
  type: 'number',
  source: 'user_statement',
  evidence_id: null,
  needs_recheck: false,
  status: 'confirmed',
  public_use: 'yes',
  condition: null,
  valid_from: null,
  valid_to: null,
  support_level: 'stated',
  linked_fields: [],
  revision: 2,
  created_at: '2026-11-24T00:00:00Z',
  updated_at: '2026-11-24T00:00:00Z',
  eligible_now: true,
  in_conflict: false,
};
const fact = (patch: Partial<Fact>): Fact => ({ ...base, ...patch });
const internal = fact({ id: 'f-internal', public_use: 'internal', eligible_now: false });
const unconfirmed = fact({ id: 'f-unconfirmed', status: 'unconfirmed', eligible_now: false });
const retired = fact({ id: 'f-retired', status: 'retired', eligible_now: false });
const today = '2026-11-26';

describe('factChoices', () => {
  it('offers only confirmed facts, labelled with their public use', () => {
    expect(factChoices([base, unconfirmed, internal, retired], '')).toEqual([
      { id: 'f-confirmed', label: 'Trusted by 120 studios. · Yes, publicly' },
      { id: 'f-internal', label: 'Trusted by 120 studios. · Internal only' },
    ]);
  });
  it('keeps a linked fact that is no longer confirmed as the current choice, with its status', () => {
    expect(factChoices([base, retired], 'f-retired')).toEqual([
      { id: 'f-retired', label: 'Trusted by 120 studios. · Retired' },
      { id: 'f-confirmed', label: 'Trusted by 120 studios. · Yes, publicly' },
    ]);
    expect(factChoices([unconfirmed], 'f-unconfirmed')[0]?.label).toBe(
      'Trusted by 120 studios. · Unconfirmed',
    );
  });
  it('keeps a linked fact missing from the list as an unknown choice', () => {
    expect(factChoices([base], 'gone')[0]).toEqual({ id: 'gone', label: 'Unknown fact' });
  });
});

describe('factNote', () => {
  it('says nothing for a fact that can appear in posts', () => {
    expect(factNote(base, today)).toBeNull();
  });
  it('explains a link to a retired or unconfirmed fact', () => {
    expect(factNote(retired, today)).toMatch(/retired.*blocked.*Restore and confirm/i);
    expect(factNote(unconfirmed, today)).toMatch(/not confirmed.*blocked.*Confirm it/i);
  });
  it('explains a link to a fact missing from the list', () => {
    expect(factNote(undefined, today)).toMatch(/no longer in this brand’s facts/);
  });
  it('explains why a confirmed fact can’t appear in posts today', () => {
    expect(factNote(internal, today)).toMatch(/Internal only.*can’t appear in posts/);
    expect(factNote(fact({ needs_recheck: true, eligible_now: false }), today)).toMatch(/re-check/);
    expect(factNote(fact({ valid_to: '2026-11-01', eligible_now: false }), today)).toMatch(
      /expired/i,
    );
    expect(factNote(fact({ valid_from: '2027-01-01', eligible_now: false }), today)).toMatch(
      /not valid yet/i,
    );
    expect(factNote(fact({ eligible_now: false }), today)).toMatch(/can’t appear in posts today/);
  });
});

describe('fillFromFact', () => {
  const rtb = { fields: proofFields };
  it('fills an empty statement with the fact’s statement', () => {
    expect(fillFromFact(rtb.fields, { id: 'r1', fact_id: 'f' }, 'Trusted by 120 studios.')).toEqual(
      { id: 'r1', fact_id: 'f', statement: 'Trusted by 120 studios.' },
    );
    expect(fillFromFact(rtb.fields, { id: 'r1', statement: '  ' }, 'Short')).toMatchObject({
      statement: 'Short',
    });
  });
  it('never overwrites a typed statement', () => {
    const row = { id: 'r1', statement: 'My words' };
    expect(fillFromFact(rtb.fields, row, 'Trusted by 120 studios.')).toBe(row);
  });
  it('replaces a statement filled from the previously linked fact', () => {
    const row = { id: 'r1', statement: 'Open since 2019.' };
    expect(fillFromFact(rtb.fields, row, 'Trusted by 120 studios.', 'Open since 2019.')).toEqual({
      id: 'r1',
      statement: 'Trusted by 120 studios.',
    });
    expect(fillFromFact(rtb.fields, { id: 'r1', statement: 'Mine' }, 'New', 'Old')).toEqual({
      id: 'r1',
      statement: 'Mine',
    });
  });
  it('clears a filled statement when the new fact is longer than the limit', () => {
    expect(
      fillFromFact(rtb.fields, { id: 'r1', statement: 'Old' }, 'x'.repeat(201), 'Old'),
    ).toEqual({ id: 'r1', statement: '' });
  });
  it('leaves the statement empty when the fact is longer than the limit', () => {
    const row = { id: 'r1' };
    expect(fillFromFact(rtb.fields, row, 'x'.repeat(201))).toBe(row);
  });
});
