import type { Brief, BriefField, Price, SaveBriefInput } from '../../api/posts';
import type { CustomerAction } from '../../api/settings';
import type { StrategyVersion } from '../../api/strategy';
import { formatDate } from '../facts/facts';
import { isRecord, isRow, type Row } from '../strategy/answerValue';

export type RowField = 'objective_id' | 'segment_id' | 'pillar_id' | 'campaign_id' | 'cta_id';
export interface RowOption {
  id: string;
  label: string;
  detail: string | null;
}
export type BriefOptions = Record<RowField, RowOption[]>;

interface RowSource {
  field: RowField;
  label: string;
  /** The list field in the package version that holds the rows. */
  key: string;
  /** The row's text field used as its label. */
  text: string;
  detail: (row: Row) => string | null;
}

function text(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
function number(row: Row, key: string): number | null {
  const value = row[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function date(row: Row, key: string): string | null {
  const value = text(row, key);
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : null;
}

const segmentTypes: Record<string, string> = {
  business_customers: 'Business customers',
  individual_customers: 'Individual customers',
  talent_or_collaborators: 'Talent or collaborators',
  partners: 'Partners',
  other: 'Other',
};
const ctaPriorities: Record<string, string> = { primary: 'Primary', secondary: 'Secondary' };

function sentences(...parts: (string | null)[]): string | null {
  const present = parts.filter((part): part is string => part !== null);
  return present.length ? present.join(' ') : null;
}

export const rowSources: readonly RowSource[] = [
  {
    field: 'objective_id',
    label: 'Objective',
    key: 's4.objectives',
    text: 'statement',
    detail: (row) => {
      const metric = text(row, 'metric');
      if (!metric) return null;
      const baseline = number(row, 'baseline');
      const target = number(row, 'target');
      const by = date(row, 'by');
      const range =
        target === null
          ? ''
          : baseline === null
            ? `, target ${String(target)}`
            : `, from ${String(baseline)} to ${String(target)}`;
      return `Metric: ${metric}${range}${by ? ` by ${by}` : ''}.`;
    },
  },
  {
    field: 'segment_id',
    label: 'Audience group',
    key: 's3.segments',
    text: 'name',
    detail: (row) => {
      const type = text(row, 'type');
      return sentences(
        type && segmentTypes[type] ? `${segmentTypes[type]}.` : null,
        text(row, 'description'),
      );
    },
  },
  {
    field: 'pillar_id',
    label: 'Pillar',
    key: 's7.pillars',
    text: 'name',
    detail: (row) => text(row, 'purpose'),
  },
  {
    field: 'campaign_id',
    label: 'Campaign',
    key: 's7.campaigns',
    text: 'name',
    detail: (row) => {
      const start = date(row, 'start_date');
      const end = date(row, 'end_date');
      if (start && end) return `Runs from ${start} to ${end}.`;
      if (start) return `Starts ${start}.`;
      if (end) return `Ends ${end}.`;
      return null;
    },
  },
  {
    field: 'cta_id',
    label: 'Call to action',
    key: 's4.ctas',
    text: 'wording',
    detail: (row) => {
      const priority = text(row, 'priority');
      const destination = text(row, 'destination');
      return sentences(
        priority && ctaPriorities[priority] ? `${ctaPriorities[priority]}.` : null,
        destination ? `Leads to: ${destination}` : null,
      );
    },
  },
];

function listRows(version: StrategyVersion, key: string): Row[] {
  for (const section of version.sections)
    for (const question of section.questions) {
      const value = isRecord(question.value) ? question.value[key] : undefined;
      if (Array.isArray(value)) return value.filter(isRow);
    }
  return [];
}

/** The rows a brief can choose from in a published package version (D-33, D-34). */
export function briefOptions(version: StrategyVersion): BriefOptions {
  const options = {} as BriefOptions;
  for (const source of rowSources)
    options[source.field] = listRows(version, source.key).map((row, index) => ({
      id: row.id,
      label: text(row, source.text) ?? `${source.label} ${String(index + 1)}`,
      detail: source.detail(row),
    }));
  return options;
}

export const currencies = ['EUR', 'GBP', 'USD', 'EGP', 'SAR', 'AED'] as const;
export const maxPrices = 20;
const maxItemLength = 120;

export interface PriceDraft {
  /** Stable key for React; not sent. */
  key: string;
  item: string;
  amount: string;
  currency: string;
}
export function emptyPrice(currency: string): PriceDraft {
  return { key: crypto.randomUUID(), item: '', amount: '', currency };
}

export interface BriefDraft {
  package_version: number;
  objective_id: string | null;
  segment_id: string | null;
  pillar_id: string | null;
  campaign_id: string | null;
  cta_id: string | null;
  customer_action: CustomerAction;
  prices: PriceDraft[];
}

/** Shows cents as two digits (12.50), leaving whole and other amounts as they are. */
function amountText(amount: number): string {
  const cents = amount.toFixed(2);
  return !Number.isInteger(amount) && Number(cents) === amount ? cents : String(amount);
}

export function draftFromBrief(brief: Brief): BriefDraft {
  return {
    package_version: brief.package_version.number,
    objective_id: brief.objective_id,
    segment_id: brief.segment_id,
    pillar_id: brief.pillar_id,
    campaign_id: brief.campaign_id,
    cta_id: brief.cta_id,
    customer_action: brief.customer_action,
    prices: brief.prices.map((price) => ({
      key: crypto.randomUUID(),
      item: price.item,
      amount: amountText(price.amount),
      currency: price.currency,
    })),
  };
}

export interface MissingRow {
  field: RowField;
  fieldLabel: string;
  rowLabel: string;
}
/** The draft's chosen rows that don't exist in another version's options. */
export function rowsMissingIn(
  draft: BriefDraft,
  current: BriefOptions,
  target: BriefOptions,
): MissingRow[] {
  return rowSources.flatMap(({ field, label }) => {
    const id = draft[field];
    if (id === null || target[field].some((option) => option.id === id)) return [];
    const row = current[field].find((option) => option.id === id);
    return [{ field, fieldLabel: label, rowLabel: row?.label ?? 'Removed entry' }];
  });
}

export interface PriceProblem {
  field: 'item' | 'amount' | 'currency';
  message: string;
}
const amountPattern = /^\d+(\.\d{1,2})?$/;
export function validatePrices(prices: PriceDraft[]): (PriceProblem | null)[] {
  return prices.map(({ item, amount, currency }) => {
    const trimmed = item.trim();
    if (!trimmed) return { field: 'item', message: 'Enter what the price is for.' };
    if (trimmed.length > maxItemLength)
      return { field: 'item', message: 'Keep the item to 120 characters or fewer.' };
    if (!amountPattern.test(amount.trim()) || Number(amount) <= 0)
      return {
        field: 'amount',
        message: 'Enter an amount above zero, with at most two decimals.',
      };
    if (!/^[A-Z]{3}$/.test(currency)) return { field: 'currency', message: 'Choose a currency.' };
    return null;
  });
}

function toPrice({ item, amount, currency }: PriceDraft): Price {
  return { item: item.trim(), amount: Number(amount.trim()), currency };
}

export function saveBody(draft: BriefDraft, expectedRevision: number): SaveBriefInput {
  return {
    expected_revision: expectedRevision,
    package_version: draft.package_version,
    objective_id: draft.objective_id,
    segment_id: draft.segment_id,
    pillar_id: draft.pillar_id,
    campaign_id: draft.campaign_id,
    cta_id: draft.cta_id,
    customer_action: draft.customer_action,
    prices: draft.prices.map(toPrice),
  };
}

function samePrice(a: PriceDraft, b: Price): boolean {
  return a.item.trim() === b.item && a.currency === b.currency && Number(a.amount) === b.amount;
}
export function isDraftChanged(draft: BriefDraft, brief: Brief): boolean {
  const saved = draftFromBrief(brief);
  return (
    rowSources.some(({ field }) => draft[field] !== saved[field]) ||
    draft.package_version !== saved.package_version ||
    draft.customer_action !== saved.customer_action ||
    draft.prices.length !== brief.prices.length ||
    draft.prices.some((price, index) => {
      const other = brief.prices[index];
      return !other || !samePrice(price, other);
    })
  );
}

export const missingLabels: Record<BriefField, string> = {
  objective_id: 'Objective',
  segment_id: 'Audience group',
  pillar_id: 'Pillar',
};
