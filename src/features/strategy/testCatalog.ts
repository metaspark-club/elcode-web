import type {
  StrategyCatalog,
  StrategyAnswer,
  StrategyQuestion,
  StrategySection,
} from '../../api/strategy';
export const testCatalog: StrategyCatalog = {
  sections: [
    {
      id: 'basics',
      title: 'Brand basics',
      questions: [
        {
          id: 'B1',
          prompt: 'What is your brand called, and how is it written?',
          help: 'Add other spellings people use, and say whether each is correct. Add named products, programmes or terms we should write a certain way.',
          per_group: false,
          fields: [
            {
              key: 'p.name.display',
              label: 'Brand name',
              required: true,
              kind: 'text',
              max_length: 200,
              multiline: false,
              format: 'plain',
            },
            {
              key: 'p.name.variants',
              label: 'Other spellings',
              required: false,
              kind: 'list',
              min_items: 0,
              max_items: 10,
              count: 'complete_rows',
              fields: [
                {
                  key: 'spelling',
                  label: 'Spelling',
                  required: false,
                  kind: 'text',
                  max_length: 200,
                  multiline: false,
                  format: 'plain',
                },
                {
                  key: 'allowed',
                  label: 'Allowed',
                  required: false,
                  kind: 'choice',
                  options: [
                    {
                      value: 'yes',
                      label: 'Yes',
                    },
                    {
                      value: 'no',
                      label: 'No',
                    },
                  ],
                  default: null,
                },
              ],
            },
            {
              key: 'p.name.glossary',
              label: 'Named products, programmes or terms',
              required: false,
              kind: 'list',
              min_items: 0,
              max_items: 20,
              count: 'complete_rows',
              fields: [
                {
                  key: 'name',
                  label: 'Name',
                  required: false,
                  kind: 'text',
                  max_length: 200,
                  multiline: false,
                  format: 'plain',
                },
                {
                  key: 'definition',
                  label: 'What it is',
                  required: false,
                  kind: 'text',
                  max_length: 200,
                  multiline: false,
                  format: 'plain',
                },
                {
                  key: 'write_as',
                  label: 'How to write it',
                  required: false,
                  kind: 'text',
                  max_length: 200,
                  multiline: false,
                  format: 'plain',
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 's3',
      title: 'Target audience',
      questions: [
        {
          id: '3.1',
          prompt: 'Who are the customers you most want to win right now?',
          help: 'Start with the most important group.',
          per_group: false,
          fields: [
            {
              key: 's3.segments',
              label: 'Audience groups',
              required: true,
              kind: 'list',
              min_items: 0,
              max_items: 3,
              count: 'complete_rows',
              fields: [
                {
                  key: 'name',
                  label: 'Name',
                  required: true,
                  kind: 'text',
                  max_length: 200,
                  multiline: false,
                  format: 'plain',
                },
                {
                  key: 'type',
                  label: 'Type',
                  required: false,
                  kind: 'choice',
                  options: [
                    {
                      value: 'business_customers',
                      label: 'Business customers',
                    },
                    {
                      value: 'individual_customers',
                      label: 'Individual customers',
                    },
                    {
                      value: 'talent_or_collaborators',
                      label: 'Talent or collaborators',
                    },
                    {
                      value: 'partners',
                      label: 'Partners',
                    },
                    {
                      value: 'other',
                      label: 'Other',
                    },
                  ],
                  default: null,
                },
                {
                  key: 'description',
                  label: 'Description',
                  required: true,
                  kind: 'text',
                  max_length: 2000,
                  multiline: true,
                  format: 'plain',
                },
              ],
            },
          ],
        },
        {
          id: '3.2',
          prompt: 'For each group: what problem makes them look for a business like yours?',
          help: "In their words, if you can: paste phrases you've heard from customers and where you heard them.",
          per_group: true,
          fields: [
            {
              key: 's3.segments',
              label: 'Audience groups',
              required: true,
              kind: 'list',
              min_items: 0,
              max_items: 3,
              count: 'first_row',
              fields: [
                {
                  key: 'segment',
                  label: 'Audience group',
                  required: true,
                  kind: 'reference',
                  target: {
                    question_id: '3.1',
                    field_key: 's3.segments',
                  },
                  multiple: false,
                },
                {
                  key: 'jobs.functional',
                  label: 'Problem',
                  required: true,
                  kind: 'text',
                  max_length: 2000,
                  multiline: true,
                  format: 'plain',
                },
                {
                  key: 'pains',
                  label: 'Pains',
                  required: false,
                  kind: 'text_list',
                  min_items: 0,
                  max_items: 5,
                  item_max_length: 200,
                },
                {
                  key: 'voc.phrases',
                  label: 'Customer phrases',
                  required: false,
                  kind: 'list',
                  min_items: 0,
                  max_items: 10,
                  count: 'complete_rows',
                  fields: [
                    {
                      key: 'text',
                      label: 'Phrase',
                      required: false,
                      kind: 'text',
                      max_length: 200,
                      multiline: false,
                      format: 'plain',
                    },
                    {
                      key: 'where_heard',
                      label: 'Where heard',
                      required: false,
                      kind: 'text',
                      max_length: 200,
                      multiline: false,
                      format: 'plain',
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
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
        },
      ],
    },
  ],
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
