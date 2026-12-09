import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { StrategyVersion } from '../../api/strategy';
import { appRoutes } from '../../app/router';
import { testBrand, testCatalog, testQuestion } from '../../test/testCatalog';

const frozen: StrategyVersion = {
  id: testBrand.id,
  number: 1,
  published_at: '2026-11-24T00:00:00Z',
  gaps: ['B1', '3.2'],
  facts: [],
  assets: [],
  sections: [
    {
      section_id: 'basics',
      review: null,
      questions: [{ question_id: 'B1', revision: 1, state: 'decide_later', value: {} }],
    },
    {
      section_id: 's3',
      review: { review_id: testBrand.id, reviewed_at: '2026-11-24T00:00:00Z', with_gaps: true },
      questions: [
        {
          question_id: '3.1',
          revision: 1,
          state: 'answered',
          value: { 's3.segments': [{ id: 'owner', name: 'Frozen owners' }] },
        },
        { question_id: '3.2', revision: 1, state: 'decide_later', value: {} },
        {
          question_id: 'X1',
          revision: 1,
          state: 'empty',
          value: { single: 'owner', multiple: ['missing'] },
        },
        { question_id: 'old', revision: 1, state: 'answered', value: {} },
      ],
    },
    {
      section_id: 's7',
      review: { review_id: testBrand.id, reviewed_at: '2026-11-24T00:00:00Z', with_gaps: false },
      questions: [],
    },
  ],
};
// Without section 7, which shows how a frozen section missing from today's list is named.
const catalog = {
  sections: testCatalog.sections.filter(({ id }) => id !== 's7'),
};
function setup(
  mode: 'success' | 'missing' | 'error' | 'loading' = 'success',
  number = '1',
  version: StrategyVersion = frozen,
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  let failing = mode === 'error';
  const calls: string[] = [];
  const client = createApiClient('http://api.test', (input) => {
    if (!(input instanceof Request)) throw new Error('Expected Request');
    if (input.url.endsWith('/settings'))
      return Promise.resolve(
        Response.json({
          timezone: 'Europe/London',
          default_customer_action: 'message',
          revision: 1,
          updated_at: '2026-11-24T10:00:00Z',
        }),
      );
    calls.push(input.url);
    if (input.url.endsWith('/brands'))
      return Promise.resolve(Response.json({ brands: [testBrand] }));
    if (input.url.endsWith('/questions')) return Promise.resolve(Response.json(catalog));
    if (input.url.endsWith('/download'))
      return Promise.resolve(
        Response.json({ download_url: 'https://storage.test/logo.png', expires_in: 300 }),
      );
    if (mode === 'loading') return new Promise<Response>(() => undefined);
    if (mode === 'missing' || failing)
      return Promise.resolve(
        Response.json(
          { error: { code: 'ERROR', message: 'Version unavailable', request_id: 'version' } },
          { status: mode === 'missing' ? 404 : 500 },
        ),
      );
    return Promise.resolve(Response.json(version));
  });
  render(
    <ApiProvider client={client} queryClient={createQueryClient()}>
      <RouterProvider
        router={createMemoryRouter(appRoutes, {
          initialEntries: [`/b/el-os/brand-strategy/versions/${number}`],
        })}
      />
    </ApiProvider>,
  );
  return {
    calls,
    recover: () => {
      failing = false;
    },
  };
}
afterEach(() => vi.unstubAllGlobals());
it('renders the frozen sections, review badges and gaps', async () => {
  setup();
  expect(await screen.findByRole('heading', { name: 'Strategy v1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Brand basics', level: 2 })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '3. Target audience' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 's7' })).toBeInTheDocument();
  expect(screen.getByText('Reviewed')).toBeInTheDocument();
  expect(screen.getByText('Reviewed with gaps')).toBeInTheDocument();
  expect(screen.getAllByText('Left for later')).toHaveLength(2);
  expect(screen.getAllByText('Frozen owners')).toHaveLength(2);
  expect(screen.getByText('Removed entry')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Question old' })).toBeInTheDocument();
  expect(screen.getByText('This question is no longer in the question list.')).toBeInTheDocument();
  const question = screen.getByRole('heading', { name: testQuestion('X1').prompt }).parentElement
    ?.parentElement;
  expect(question && within(question).getByText('Not started')).toBeInTheDocument();
  expect(screen.getByRole('main').querySelector('input, textarea, select')).toBeNull();
  expect(screen.getByRole('link', { name: 'Back to Brand strategy' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy',
  );
});
it('shows Page not found for an unknown version', async () => {
  setup('missing');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
});
it('shows Page not found for a malformed number without a request', async () => {
  const { calls } = setup('success', '01');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  expect(calls.some((url) => url.includes('/versions/'))).toBe(false);
});
it('shows an error with Try again', async () => {
  const { recover } = setup('error');
  expect(
    await screen.findByRole('heading', { name: 'Couldn’t load the version' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Version unavailable')).toBeInTheDocument();
  recover();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Strategy v1' })).toBeInTheDocument();
});
it('shows loading', async () => {
  setup('loading');
  expect(await screen.findByText('Loading version…')).toBeInTheDocument();
});
it('sets the document title', async () => {
  setup();
  await screen.findByRole('heading', { name: 'Strategy v1' });
  await waitFor(() => {
    expect(document.title).toBe('Strategy v1 · Brand strategy · Brandloom');
  });
});
it('uses the not-found title for a malformed version number', async () => {
  setup('success', 'abc');
  await screen.findByRole('heading', { name: 'Page not found' });
  await waitFor(() => {
    expect(document.title).toBe('Page not found · Brandloom');
  });
});

const frozenFact: StrategyVersion['facts'][number] = {
  fact_id: '019a8f00-0000-7000-8000-000000000071',
  revision: 3,
  statement: 'Trusted by 120 studios.',
  type: 'number',
  source: 'user_statement',
  public_use: 'conditional',
  condition: 'Only with the 2026 survey cited',
  valid_from: '2026-01-01',
  valid_to: '2026-12-31',
  support_level: 'stated',
  evidence_id: null,
  needs_recheck: true,
};
const withFacts: StrategyVersion = {
  ...frozen,
  facts: [
    frozenFact,
    {
      ...frozenFact,
      fact_id: '019a8f00-0000-7000-8000-000000000072',
      statement: 'Members train twice a week.',
      type: 'policy',
      public_use: 'internal',
      condition: null,
      valid_from: null,
      valid_to: null,
      needs_recheck: false,
    },
  ],
  sections: frozen.sections.map((section) =>
    section.section_id === 's3'
      ? {
          ...section,
          questions: section.questions.map((question) =>
            question.question_id === 'X1'
              ? { ...question, value: { fact: frozenFact.fact_id } }
              : question,
          ),
        }
      : section,
  ),
};
it('lists the facts frozen into the version', async () => {
  setup('success', '1', withFacts);
  const facts = await screen.findByRole('region', { name: 'Facts in this version' });
  const items = within(facts).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  const [first, second] = items;
  if (!first || !second) throw new Error('Expected two facts');
  expect(first).toHaveTextContent('Trusted by 120 studios.');
  expect(first).toHaveTextContent('Number');
  expect(first).toHaveTextContent('Only with a condition: Only with the 2026 survey cited');
  expect(first).toHaveTextContent('From 1 Jan 2026');
  expect(first).toHaveTextContent('Until 31 Dec 2026');
  expect(first).toHaveTextContent('Needed a re-check');
  expect(second).toHaveTextContent('Members train twice a week.');
  expect(second).toHaveTextContent('Internal only');
  expect(second).not.toHaveTextContent(/From|Until|re-check/);
});
it('shows a proof’s fact from the version’s own facts', async () => {
  setup('success', '1', withFacts);
  const question = (await screen.findByRole('heading', { name: testQuestion('X1').prompt }))
    .parentElement?.parentElement;
  if (!question) throw new Error('Missing X1');
  expect(within(question).getByText('Proof')).toBeInTheDocument();
  expect(within(question).getByText('Trusted by 120 studios.')).toBeInTheDocument();
  expect(question.textContent).not.toContain(frozenFact.fact_id);
});
it('says when a linked fact is not in the version', async () => {
  setup('success', '1', { ...withFacts, facts: [] });
  expect(await screen.findByText('Fact not in this version')).toBeInTheDocument();
});
it('says when no facts were frozen into the version', async () => {
  setup();
  const facts = await screen.findByRole('region', { name: 'Facts in this version' });
  expect(facts).toHaveTextContent('No confirmed facts were frozen into this version.');
});
const frozenLogo: StrategyVersion['assets'][number] = {
  file_id: 'logo',
  revision: 3,
  kind: 'photo',
  name: 'Frozen.png',
  mime_type: 'image/png',
  sha256: '0'.repeat(64),
};
const withFiles: StrategyVersion = {
  ...frozen,
  assets: [
    frozenLogo,
    { ...frozenLogo, file_id: 'font', kind: 'font', name: 'Brand.ttf', mime_type: 'font/ttf' },
  ],
  sections: frozen.sections.map((section) => ({
    ...section,
    questions: section.questions.map((question) =>
      question.question_id === 'X1' ? { ...question, value: { asset: 'logo' } } : question,
    ),
  })),
};
it('lists the files frozen into the version', async () => {
  setup('success', '1', withFiles);
  const files = within(await screen.findByRole('region', { name: 'Files in this version' }));
  expect(files.getByText('2 files')).toBeVisible();
  const items = files.getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('Frozen.png');
  expect(items[0]).toHaveTextContent('Image · PNG · Version 3');
  expect(items[1]).toHaveTextContent('Brand.ttf');
  expect(items[1]).toHaveTextContent('Font · TTF · Version 3');
});
it('previews a logo at the version’s frozen revision', async () => {
  const { calls } = setup('success', '1', withFiles);
  await screen.findByRole('region', { name: 'Files in this version' });
  await waitFor(() => {
    expect(calls).toContain(
      `http://api.test/brands/${testBrand.id}/files/logo/revisions/3/download`,
    );
  });
  expect(calls.every((url) => !url.endsWith('/files') && !url.endsWith('/files/logo'))).toBe(true);
  expect(
    calls
      .filter((url) => url.includes('/files/'))
      .every((url) => url.endsWith('/revisions/3/download')),
  ).toBe(true);
});
it('says when a linked file is not in the version', async () => {
  setup('success', '1', { ...withFiles, assets: [] });
  expect(await screen.findByText('File not in this version')).toBeVisible();
});
it('says when no files were frozen into the version', async () => {
  setup();
  const files = await screen.findByRole('region', { name: 'Files in this version' });
  expect(files).toHaveTextContent('No files were linked in this version.');
});
