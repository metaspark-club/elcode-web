import type {
  StrategyAnswer,
  StrategyCatalog,
  StrategyQuestion,
  StrategySection,
} from '../api/strategy';
import catalog from '../../e2e/strategy-catalog.json' with { type: 'json' };

/**
 * A question that exists only in tests: one field of every kind the catalogue can send, so the
 * controls can be tested without depending on which real question uses which kind.
 */
const controls: StrategyQuestion = {
  id: 'X1',
  prompt: 'Other controls',
  help: null,
  per_group: false,
  fields: [
    {
      key: 'colour',
      label: 'Colour',
      required: false,
      kind: 'text',
      max_length: 7,
      multiline: false,
      format: 'hex_colour',
    },
    {
      key: 'choice',
      label: 'Policy',
      required: false,
      kind: 'choice',
      options: [
        {
          value: 'no',
          label: 'No',
        },
        {
          value: 'yes',
          label: 'Yes',
        },
      ],
      default: 'no',
    },
    {
      key: 'multi',
      label: 'Styles',
      required: false,
      kind: 'multi_choice',
      options: [
        {
          value: 'a',
          label: 'Alpha',
        },
        {
          value: 'b',
          label: 'Beta',
        },
      ],
    },
    {
      key: 'tone',
      label: 'Tone',
      required: false,
      kind: 'group',
      fields: [
        {
          key: 'humor',
          label: 'Serious to funny',
          required: false,
          kind: 'number',
          min: 0,
          max: 100,
          integer: true,
        },
      ],
    },
    {
      key: 'number',
      label: 'Target',
      required: false,
      kind: 'number',
      min: null,
      max: null,
      integer: false,
    },
    {
      key: 'date',
      label: 'By',
      required: false,
      kind: 'date',
    },
    {
      key: 'words',
      label: 'Mood words',
      required: false,
      kind: 'text_list',
      min_items: 3,
      max_items: 3,
      item_max_length: 200,
    },
    {
      key: 'single',
      label: 'Audience',
      required: false,
      kind: 'reference',
      target: {
        question_id: '3.1',
        field_key: 's3.segments',
      },
      multiple: false,
    },
    {
      key: 'multiple',
      label: 'Audiences',
      required: false,
      kind: 'reference',
      target: {
        question_id: '3.1',
        field_key: 's3.segments',
      },
      multiple: true,
    },
    {
      key: 'fact',
      label: 'Proof',
      required: false,
      kind: 'fact',
    },
    {
      key: 'asset',
      label: 'Logo',
      required: false,
      kind: 'asset',
      accepts: 'image',
    },
  ],
};

/**
 * The strategy catalogue the unit tests use: the same JSON the end-to-end mock API serves (one
 * copy), plus the test-only `X1` controls question at the end of section 3.
 */
// A JSON import widens string literals such as field kinds to `string`, hence the assertion.
const served = catalog as StrategyCatalog;
export const testCatalog: StrategyCatalog = {
  sections: served.sections.map((section) =>
    section.id === 's3' ? { ...section, questions: [...section.questions, controls] } : section,
  ),
};
export function untouched(questionId: string): StrategyAnswer {
  return { question_id: questionId, state: 'empty', revision: 0, value: {}, updated_at: null };
}
export const testBrand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-23T00:00:00Z',
};

export function testQuestion(id: string): StrategyQuestion {
  const found = testCatalog.sections
    .flatMap((section) => section.questions)
    .find((question) => question.id === id);
  if (!found) throw new Error(id);
  return found;
}
export function testSection(id: string): StrategySection {
  const found = testCatalog.sections.find((section) => section.id === id);
  if (!found) throw new Error(id);
  return found;
}
