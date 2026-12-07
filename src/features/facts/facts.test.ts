import { describe, expect, it } from 'vitest';
import type { Fact } from '../../api/facts';
import { evidenceFact } from '../../test/ingestionFixtures';
import { countsAsPublicProof } from './facts';

const fact = (patch: Partial<Fact>): Fact => ({ ...evidenceFact, ...patch });

describe('countsAsPublicProof', () => {
  it('counts a fact the API marks usable in posts, with public use and factual support', () => {
    expect(countsAsPublicProof(fact({}))).toBe(true);
  });

  it('follows the API when a fact looks public but is not usable in posts (D-31 source rules)', () => {
    // Confirmed, public, in date and not waiting for a re-check: only the API knows its
    // source file is archived, replaced or not marked use in posts.
    expect(countsAsPublicProof(fact({ eligible_now: false }))).toBe(false);
  });

  it('leaves out conditional facts and beliefs even when they are usable in posts', () => {
    expect(
      countsAsPublicProof(fact({ public_use: 'conditional', condition: 'Members only' })),
    ).toBe(false);
    expect(countsAsPublicProof(fact({ type: 'claim_of_belief', support_level: 'stated' }))).toBe(
      false,
    );
    expect(countsAsPublicProof(fact({ support_level: 'aspirational' }))).toBe(false);
  });
});
