import { describe, expect, it } from 'vitest';
import { testPost, testVersion } from '../../test/contentFixtures';
import {
  briefOptions,
  draftFromBrief,
  emptyPrice,
  isDraftChanged,
  rowsMissingIn,
  saveBody,
  validatePrices,
} from './brief';

describe('briefOptions', () => {
  it('labels rows by their main text, with a detail line', () => {
    const options = briefOptions(testVersion(1));
    expect(options.objective_id).toEqual([
      {
        id: 'obj-1',
        label: 'Get trial bookings',
        detail: 'Metric: Trial bookings, from 10 to 40 by Mar 31, 2027.',
      },
    ]);
    expect(options.segment_id[0]).toMatchObject({
      label: 'Young professionals',
      detail: 'Individual customers. Office workers who train before work',
    });
    expect(options.pillar_id[0]).toMatchObject({
      label: 'Training tips',
      detail: 'Show expert coaching',
    });
    expect(options.campaign_id[0]).toMatchObject({
      label: 'New year, new routine',
      detail: 'Runs from Jan 1, 2027 to Jan 31, 2027.',
    });
    expect(options.cta_id[0]).toMatchObject({
      label: 'Book a free trial',
      detail: 'Primary. Leads to: Booking page',
    });
  });

  it('numbers rows without their main text and skips rows without an id', () => {
    const options = briefOptions(
      testVersion(1, {
        pillars: [{ id: 'a', name: '  ' }, { name: 'No id' }, { id: 'b', name: 'Tips' }],
        objectives: [{ id: 'o', metric: 'NPS' }],
        campaigns: [],
      }),
    );
    expect(options.pillar_id.map(({ label }) => label)).toEqual(['Pillar 1', 'Tips']);
    expect(options.pillar_id[0]?.detail).toBeNull();
    expect(options.objective_id[0]).toEqual({
      id: 'o',
      label: 'Objective 1',
      detail: 'Metric: NPS.',
    });
    expect(options.campaign_id).toEqual([]);
  });
});

describe('rowsMissingIn', () => {
  it('names the chosen rows that the other version lacks', () => {
    const current = briefOptions(testVersion(1));
    const target = briefOptions(testVersion(2, { pillars: [], ctas: [] }));
    const draft = {
      ...draftFromBrief(testPost().brief),
      objective_id: 'obj-1',
      pillar_id: 'pil-1',
      cta_id: 'cta-1',
    };
    expect(rowsMissingIn(draft, current, target)).toEqual([
      { field: 'pillar_id', fieldLabel: 'Pillar', rowLabel: 'Training tips' },
      { field: 'cta_id', fieldLabel: 'Call to action', rowLabel: 'Book a free trial' },
    ]);
  });
});

describe('prices', () => {
  it('accepts valid rows and reports the first problem in each bad row', () => {
    const rows = [
      { ...emptyPrice('EUR'), item: 'Trial class', amount: '12.50' },
      { ...emptyPrice('EUR'), item: ' ', amount: '5' },
      { ...emptyPrice('GBP'), item: 'Pack', amount: '0' },
      { ...emptyPrice('USD'), item: 'Pack', amount: '1.234' },
      { ...emptyPrice('USD'), item: 'x'.repeat(121), amount: '3' },
    ];
    expect(validatePrices(rows)).toEqual([
      null,
      { field: 'item', message: 'Enter what the price is for.' },
      { field: 'amount', message: 'Enter an amount above zero, with at most two decimals.' },
      { field: 'amount', message: 'Enter an amount above zero, with at most two decimals.' },
      { field: 'item', message: 'Keep the item to 120 characters or fewer.' },
    ]);
  });
});

describe('drafts', () => {
  it('shows saved amounts with cents as two digits and keeps others exact', () => {
    const brief = testPost({
      prices: [
        { item: 'A', amount: 12.5, currency: 'EUR' },
        { item: 'B', amount: 15, currency: 'EUR' },
        { item: 'C', amount: 1.234, currency: 'EUR' },
      ],
    }).brief;
    const draft = draftFromBrief(brief);
    expect(draft.prices.map(({ amount }) => amount)).toEqual(['12.50', '15', '1.234']);
    expect(isDraftChanged(draft, brief)).toBe(false);
  });

  it('detects a change and builds the full save body', () => {
    const brief = testPost({ prices: [{ item: 'Trial', amount: 12.5, currency: 'EUR' }] }).brief;
    const draft = draftFromBrief(brief);
    expect(isDraftChanged(draft, brief)).toBe(false);
    const edited = {
      ...draft,
      objective_id: 'obj-1',
      prices: draft.prices.map((price) => ({ ...price, amount: '12.50' })),
    };
    expect(isDraftChanged({ ...draft, prices: edited.prices }, brief)).toBe(false);
    expect(isDraftChanged(edited, brief)).toBe(true);
    expect(saveBody(edited, 1)).toEqual({
      expected_revision: 1,
      package_version: 1,
      objective_id: 'obj-1',
      segment_id: null,
      pillar_id: null,
      campaign_id: null,
      cta_id: null,
      customer_action: 'message',
      prices: [{ item: 'Trial', amount: 12.5, currency: 'EUR' }],
    });
  });
});
