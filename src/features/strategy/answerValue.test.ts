import { expect, it } from 'vitest';
import {
  cleanValue,
  hasFactField,
  hasContent,
  hexError,
  initialValue,
  isRow,
  newRow,
  rowLabel,
  valuesEqual,
} from './answerValue';
import { testQuestion } from '../../test/testCatalog';

const basics = testQuestion('B1');
const groups = testQuestion('3.1');
const perGroup = testQuestion('3.2');
const controls = testQuestion('X1');

it('adds the choice default and one empty top-level row without changing saved values', () => {
  const saved = { 'p.name.display': 'Brand' };
  const initial = initialValue(basics, saved);
  const rows = initial['p.name.variants'];
  if (!Array.isArray(rows) || !isRow(rows[0])) throw new Error('Expected an initial row');
  expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
  expect(rows).toHaveLength(1);
  expect(saved).toEqual({ 'p.name.display': 'Brand' });
  expect(initialValue(controls, {}).choice).toBe('no');
  expect(initialValue(controls, { choice: null }).choice).toBeNull();
  expect(newRow().id).not.toBe(newRow().id);
});

it('drops blank rows, nested blank rows and blank text-list items, preserving content and text', () => {
  expect(
    cleanValue(perGroup, {
      's3.segments': [
        { id: 'blank', 'jobs.functional': '  ' },
        {
          id: 'kept',
          segment: 'a',
          'jobs.functional': '',
          pains: [' ', 'Keep'],
          'voc.phrases': [{ id: 'blank' }, { id: 'phrase', text: 'Words' }],
        },
      ],
    }),
  ).toEqual({
    's3.segments': [
      {
        id: 'kept',
        segment: 'a',
        'jobs.functional': '',
        pains: ['Keep'],
        'voc.phrases': [{ id: 'phrase', text: 'Words' }],
      },
    ],
  });
  expect(hasContent(basics, { 'p.name.display': '  ' })).toBe(false);
  expect(hasContent(basics, { 'p.name.display': 'Name' })).toBe(true);
});

it('ignores object key order while preserving array order', () => {
  expect(valuesEqual({ a: 1, b: [2] }, { b: [2], a: 1 })).toBe(true);
  expect(valuesEqual([1, 2], [2, 1])).toBe(false);
});

it('validates nonblank hex colours at any depth', () => {
  expect(hexError(controls, { colour: '#1A2b3C' })).toBeNull();
  expect(hexError(controls, { colour: '' })).toBeNull();
  expect(hexError(controls, { colour: 'red' })).toBe('Use a hex colour like #1A2B3C.');
  const field =
    controls.fields[0] ??
    (() => {
      throw new Error('Missing colour');
    })();
  expect(
    hexError(
      {
        ...controls,
        fields: [
          {
            key: 'rows',
            label: 'Rows',
            required: false,
            kind: 'list',
            min_items: 0,
            max_items: 3,
            count: 'complete_rows',
            fields: [field],
          },
        ],
      },
      { rows: [{ id: 'a', colour: 'red' }] },
    ),
  ).not.toBeNull();
});

it('labels rows by the first text field or a numbered fallback', () => {
  const field =
    groups.fields[0] ??
    (() => {
      throw new Error('Missing list');
    })();
  if (field.kind !== 'list') throw new Error('Expected list');
  expect(rowLabel(field, { id: 'a', name: '  Owners  ' }, 0)).toBe('Owners');
  expect(rowLabel(field, { id: 'a' }, 1)).toBe('Audience groups 2');
});
it('counts a linked fact id as content, like the API', () => {
  expect(hasContent(controls, { fact: '019a8f00-0000-7000-8000-000000000002' })).toBe(true);
  expect(hasContent(controls, { fact: '' })).toBe(false);
  expect(hasContent(controls, { fact: null })).toBe(false);
});
it('finds fact fields at any depth', () => {
  expect(controls.fields.some(hasFactField)).toBe(true);
  expect(basics.fields.some(hasFactField)).toBe(false);
  expect(
    hasFactField({
      key: 'rows',
      label: 'Rows',
      required: false,
      kind: 'list',
      min_items: 0,
      max_items: 2,
      count: 'complete_rows',
      fields: [{ key: 'fact_id', label: 'Fact', required: true, kind: 'fact' }],
    }),
  ).toBe(true);
});
