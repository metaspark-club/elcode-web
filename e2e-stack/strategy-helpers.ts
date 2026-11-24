import { randomUUID } from 'node:crypto';
import { createApiClient, type ApiClient } from '../src/api/client';
import { createBrand } from '../src/api/brands';
import {
  getStrategyQuestions,
  saveStrategyAnswer,
  type AnswerValue,
  type StrategyField,
  type StrategyQuestion,
  type StrategySection,
} from '../src/api/strategy';

export type SampleVariant = 'initial' | 'edited';

export const apiBaseUrl = (process.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(
  /\/$/,
  '',
);

export function apiClient(): ApiClient {
  return createApiClient(apiBaseUrl, fetch);
}

export async function createTestBrand(
  client: ApiClient,
  prefix: string,
): Promise<{ id: string; slug: string }> {
  return createBrand(client, `${prefix} ${randomUUID()}`);
}

export async function deferEverything(
  client: ApiClient,
  brandId: string,
): Promise<StrategySection[]> {
  const { sections } = await getStrategyQuestions(client);
  for (const section of sections) {
    for (const question of section.questions) {
      await saveStrategyAnswer(client, brandId, {
        questionId: question.id,
        expected_revision: 0,
        decide_later: true,
        value: {},
      });
    }
  }
  return sections;
}

export async function fillSections(
  client: ApiClient,
  brandId: string,
  sectionIds: readonly string[],
  skip: readonly string[],
): Promise<void> {
  const { sections } = await getStrategyQuestions(client);
  for (const section of sections.filter((section) => sectionIds.includes(section.id))) {
    for (const question of section.questions.filter((question) => !skip.includes(question.id))) {
      const expected = answerable(question) ? 'answered' : 'decide_later';
      const saved = await saveStrategyAnswer(client, brandId, {
        questionId: question.id,
        expected_revision: 0,
        decide_later: expected === 'decide_later',
        value: sampleAnswer(question),
      });
      if (saved.state !== expected)
        throw new Error(`Question ${question.id} saved as ${saved.state}, expected ${expected}`);
    }
  }
}

export function rowId(key: string, index: number): string {
  return `${key.replace(/[^A-Za-z0-9_-]/g, '-')}-${String(index)}`.slice(0, 64);
}

function sampleField(field: StrategyField, questionId: string, variant: SampleVariant): unknown {
  const children = (fields: readonly StrategyField[]): AnswerValue =>
    Object.fromEntries<unknown>(
      fields
        .map((child) => [child.key, sampleField(child, questionId, variant)] as const)
        .filter(([, value]) => value !== undefined),
    );
  switch (field.kind) {
    case 'text':
      return (
        field.format === 'hex_colour'
          ? variant === 'edited'
            ? '#2B3C4D'
            : '#1A2B3C'
          : `${field.label} (${questionId}${variant === 'edited' ? ', edited' : ''})`
      ).slice(0, field.max_length);
    case 'choice':
      return (variant === 'edited' ? field.options.at(-1) : field.options[0])?.value;
    case 'multi_choice':
      return [field.options[0]?.value];
    case 'number':
      return field.integer && field.min === 0 && field.max === 100
        ? 70
        : Math.min(field.min ?? 1, field.max ?? Infinity);
    case 'date':
      return '2027-03-01';
    case 'text_list':
      return Array.from(
        { length: Math.min(Math.max(field.min_items, 1), field.max_items) },
        (_, i) => `${field.label} ${String(i + 1)}`.slice(0, field.item_max_length),
      );
    case 'list':
      return Array.from(
        { length: Math.min(Math.max(field.min_items, 1), field.max_items) },
        (_, i) => ({
          id: rowId(field.key, i + 1),
          ...children(field.fields),
        }),
      );
    case 'group':
      return children(field.fields);
    case 'reference':
      return field.multiple ? [rowId(field.target.field_key, 1)] : rowId(field.target.field_key, 1);
    case 'fact':
    case 'asset':
      return undefined;
  }
}

export function sampleAnswer(
  question: StrategyQuestion,
  variant: SampleVariant = 'initial',
): AnswerValue {
  return Object.fromEntries<unknown>(
    question.fields
      .map((field) => [field.key, sampleField(field, question.id, variant)] as const)
      .filter(([, value]) => value !== undefined),
  );
}

export function answerable(question: StrategyQuestion): boolean {
  const blocked = (field: StrategyField): boolean =>
    ((field.kind === 'fact' || field.kind === 'asset') && field.required) ||
    ((field.kind === 'list' || field.kind === 'group') && field.fields.some(blocked));
  return !question.fields.some(blocked);
}
