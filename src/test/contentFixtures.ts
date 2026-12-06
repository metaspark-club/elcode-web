import type { Fact } from '../api/facts';
import type { Post } from '../api/posts';
import type { StrategyVersion } from '../api/strategy';

export const objectiveRow = {
  id: 'obj-1',
  statement: 'Get trial bookings',
  metric: 'Trial bookings',
  baseline: 10,
  target: 40,
  by: '2027-03-31',
};
export const segmentRow = {
  id: 'seg-1',
  name: 'Young professionals',
  type: 'individual_customers',
  description: 'Office workers who train before work',
};
export const pillarRow = { id: 'pil-1', name: 'Training tips', purpose: 'Show expert coaching' };
export const campaignRow = {
  id: 'cam-1',
  name: 'New year, new routine',
  start_date: '2027-01-01',
  end_date: '2027-01-31',
};
export const ctaRow = {
  id: 'cta-1',
  wording: 'Book a free trial',
  priority: 'primary',
  destination: 'Booking page',
};

function question(id: string, key: string, rows: unknown[]) {
  return { question_id: id, revision: 1, state: 'answered' as const, value: { [key]: rows } };
}

export function testVersion(
  number: number,
  rows: {
    objectives?: unknown[];
    segments?: unknown[];
    pillars?: unknown[];
    campaigns?: unknown[];
    ctas?: unknown[];
  } = {},
): StrategyVersion {
  return {
    id: `version-${String(number)}`,
    number,
    published_at: '2026-12-01T10:00:00Z',
    sections: [
      {
        section_id: 's3',
        review: null,
        questions: [question('3.1', 's3.segments', rows.segments ?? [segmentRow])],
      },
      {
        section_id: 's4',
        review: null,
        questions: [
          question('4.1', 's4.objectives', rows.objectives ?? [objectiveRow]),
          question('4.5', 's4.ctas', rows.ctas ?? [ctaRow]),
        ],
      },
      {
        section_id: 's7',
        review: null,
        questions: [
          question('7.1', 's7.pillars', rows.pillars ?? [pillarRow]),
          question('7.2', 's7.campaigns', rows.campaigns ?? [campaignRow]),
        ],
      },
    ],
    facts: [],
    gaps: [],
    assets: [],
  };
}

export function testPost(overrides: Partial<Post['brief']> = {}, name = 'Spring trial'): Post {
  const brief: Post['brief'] = {
    revision: 1,
    package_version: { id: 'version-1', number: 1 },
    objective_id: null,
    segment_id: null,
    pillar_id: null,
    campaign_id: null,
    cta_id: null,
    customer_action: 'message',
    prices: [],
    platform: 'instagram',
    format: 'instagram_static_4_5',
    language: 'en',
    complete: false,
    missing: ['objective_id', 'segment_id', 'pillar_id'],
    created_at: '2026-12-02T10:00:00Z',
    ...overrides,
  };
  return {
    id: '019a9000-0000-7000-8000-000000000001',
    brand_id: '019a8f00-0000-7000-8000-000000000001',
    name,
    state: 'drafting',
    created_at: '2026-12-02T10:00:00Z',
    brief,
  };
}

/** A confirmed fact; `eligible` says whether it can be used in posts today. */
export function testFact(id: string, statement: string, eligible = true): Fact {
  return {
    id,
    brand_id: '019a8f00-0000-7000-8000-000000000001',
    statement,
    type: 'number',
    source: 'user_statement',
    evidence_id: null,
    needs_recheck: false,
    status: 'confirmed',
    public_use: eligible ? 'yes' : 'internal',
    condition: null,
    valid_from: null,
    valid_to: null,
    support_level: 'stated',
    linked_fields: [],
    revision: 1,
    created_at: '2026-11-24T00:00:00Z',
    updated_at: '2026-11-24T00:00:00Z',
    eligible_now: eligible,
    in_conflict: false,
  };
}
