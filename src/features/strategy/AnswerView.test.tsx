import { fireEvent, render, screen } from '@testing-library/react';
import { ApiProvider } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { expect, it } from 'vitest';
import type { StrategyQuestion } from '../../api/strategy';
import { AnswerView } from './AnswerView';
import { testQuestion } from '../../test/testCatalog';

const question: StrategyQuestion = {
  ...testQuestion('X1'),
  fields: [
    ...testQuestion('X1').fields,
    ...testQuestion('B1').fields,
    {
      key: 'writing.notes',
      label: 'Writing notes',
      required: false,
      kind: 'text',
      max_length: 2000,
      multiline: true,
      format: 'plain',
    },
  ],
};
it('renders every field kind read-only', () => {
  const { container } = render(
    <AnswerView
      question={question}
      value={{
        colour: '#123456',
        choice: 'yes',
        multi: ['a', 'b'],
        tone: { humor: 70 },
        number: 2.5,
        date: '2026-11-24',
        words: ['Calm', ' ', 'Clear'],
        single: 'a',
        multiple: ['a', 'b'],
        'p.name.display': 'EL-OS',
        'p.name.variants': [{ id: 'r', spelling: 'Elos', allowed: 'no' }],
        'writing.notes': 'First line\nSecond line',
        fact: 'secret-fact',
        asset: 'secret-asset',
      }}
      resolveReference={(_, id) => (id === 'a' ? 'Owners' : 'Teams')}
      resolveFact={(id) => (id === 'secret-fact' ? 'Trusted by 120 studios.' : 'Unknown')}
      resolveAsset={() => ({ name: 'Logo.png' })}
    />,
  );
  for (const text of [
    'Colour',
    'Policy',
    'Styles',
    'Tone',
    'Serious to funny',
    'Target',
    'By',
    'Mood words',
    'Audience',
    'Audiences',
    'Brand name',
    'Other spellings',
    'Spelling',
    'Allowed',
    'Writing notes',
    '#123456',
    'Yes',
    'No',
    'Alpha',
    'Beta',
    '70 / 100',
    '2.5',
    '24 Nov 2026',
    'Calm',
    'Clear',
    'EL-OS',
    'Elos',
    'Proof',
    'Trusted by 120 studios.',
  ])
    expect(screen.getByText(text)).toBeInTheDocument();
  expect(screen.getByText(/First line/).textContent).toBe('First line\nSecond line');
  expect(container.querySelector('input, textarea, select, button')).toBeNull();
  expect(container.textContent).not.toMatch(/p\.name\.|writing\.notes|secret-fact|secret-asset/);
  expect([...container.querySelectorAll('dt')].map((dt) => dt.textContent)).not.toContain('choice');
  expect(container.querySelector('ol')).toBeInTheDocument();
});
it('shows No answer saved for an empty value', () => {
  render(
    <AnswerView
      question={question}
      value={{}}
      resolveReference={() => 'Removed entry'}
      resolveFact={() => 'Unknown'}
      resolveAsset={() => ({ name: 'File not in the library' })}
    />,
  );
  expect(screen.getByText('No answer saved.')).toBeInTheDocument();
});
it('resolves references by row name and marks removed rows', () => {
  render(
    <AnswerView
      question={question}
      value={{ single: 'owner', multiple: ['owner', 'gone'] }}
      resolveReference={(_, id) => (id === 'owner' ? 'Business owners' : 'Removed entry')}
      resolveFact={() => 'Unknown'}
      resolveAsset={() => ({ name: 'File not in the library' })}
    />,
  );
  expect(screen.getAllByText('Business owners')).toHaveLength(2);
  expect(screen.getByText('Removed entry')).toBeInTheDocument();
});
it('shows a linked file with its name and thumbnail', async () => {
  const client = createApiClient('http://api.test', () =>
    Promise.resolve(
      Response.json({ download_url: 'https://storage.test/logo.png', expires_in: 300 }),
    ),
  );
  render(
    <ApiProvider client={client}>
      <AnswerView
        question={question}
        value={{ asset: 'logo' }}
        resolveReference={() => ''}
        resolveFact={() => ''}
        resolveAsset={() => ({
          name: 'Logo.png',
          kind: 'photo',
          preview: { brandId: 'brand', fileId: 'logo', revision: 3 },
        })}
      />
    </ApiProvider>,
  );
  expect(screen.getByText('Logo.png')).toBeVisible();
  fireEvent.load(await screen.findByAltText('Logo.png'));
  expect(screen.getByRole('img', { name: 'Logo.png' })).toBeVisible();
});
it('shows the resolver’s note after a linked file', () => {
  render(
    <AnswerView
      question={question}
      value={{ asset: 'font' }}
      resolveReference={() => ''}
      resolveFact={() => ''}
      resolveAsset={() => ({ name: 'Brand.ttf', kind: 'font', note: 'Archived' })}
    />,
  );
  expect(screen.getByText('Brand.ttf').nextSibling).toHaveTextContent('Archived');
  expect(screen.getByText('TTF')).toBeVisible();
});
