import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type {
  PublishBlocker,
  StrategyCatalog,
  StrategyPackage,
  StrategyVersionSummary,
} from '../../api/strategy';
import { appRoutes } from '../../app/router';
import { testBrand, testQuestion, testSection } from '../../test/testCatalog';
import { formatTimestamp } from './review';

const published = '2026-11-24T00:00:00Z';
const v1: StrategyVersionSummary = {
  id: testBrand.id,
  number: 1,
  published_at: published,
  gap_count: 0,
};
function setup(
  options: { blockers?: PublishBlocker[]; code?: string; versions?: StrategyVersionSummary[] } = {},
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const catalog: StrategyCatalog = {
    sections: [
      testSection('basics'),
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `s${String(i + 1)}`,
        title: `Section ${String(i + 1)}`,
        questions: i === 2 ? testSection('s3').questions : [],
      })),
    ],
  };
  const pkg: StrategyPackage = {
    sections: [
      { section_id: 's1', status: 'reviewed', review_id: testBrand.id, reviewed_at: published },
      {
        section_id: 's2',
        status: 'reviewed_with_gaps',
        review_id: testBrand.id,
        reviewed_at: published,
      },
      ...(['s3', 's4', 's5', 's6', 's7'] as const).map((section_id) => ({
        section_id,
        status: 'ready' as const,
      })),
    ],
    basics_complete: true,
    latest_version: v1,
    draft_changed: true,
    can_publish: !options.blockers?.length,
    blockers: options.blockers ?? [],
  };
  let versions = options.versions ?? [v1];
  const calls = { package: 0, versions: 0, sent: [] as unknown[] };
  const client = createApiClient('http://api.test', async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected Request');
    if (input.url.endsWith('/settings'))
      return Response.json({
        timezone: 'Europe/London',
        default_customer_action: 'message',
        revision: 1,
        updated_at: '2026-11-24T10:00:00Z',
      });
    if (input.url.endsWith('/brands')) return Response.json({ brands: [testBrand] });
    if (input.url.endsWith('/questions')) return Response.json(catalog);
    if (input.url.endsWith('/package')) {
      calls.package++;
      return Response.json(pkg);
    }
    if (input.url.endsWith('/versions')) {
      if (input.method === 'POST') {
        calls.sent.push(await input.json());
        if (options.code)
          return Response.json(
            { error: { code: options.code, message: 'Cannot publish', request_id: 'publish' } },
            { status: 409 },
          );
        const next = { ...v1, number: 2 };
        versions = [next, ...versions];
        pkg.latest_version = next;
        return Response.json({ ...next, sections: [], gaps: [], facts: [] }, { status: 201 });
      }
      calls.versions++;
      return Response.json({ versions });
    }
    return Response.json({ answers: [] });
  });
  render(
    <ApiProvider client={client} queryClient={createQueryClient()}>
      <RouterProvider
        router={createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/brand-strategy'] })}
      />
    </ApiProvider>,
  );
  return calls;
}
beforeAll(() =>
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  }),
);
afterEach(() => vi.unstubAllGlobals());
async function openCard() {
  const summary = await screen.findByText('Review & publish');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  await userEvent.click(summary);
  return within(summary.closest('details') ?? document.body);
}
it('shows reviewed states on the cards and the latest version line', async () => {
  setup();
  const list = await screen.findByRole('list');
  expect(within(list).getByText('Reviewed')).toBeInTheDocument();
  expect(within(list).getByText('Reviewed with gaps')).toBeInTheDocument();
  expect(
    await screen.findByText(`Latest: v1, published ${formatTimestamp(published, 'Europe/London')}`),
  ).toBeInTheDocument();
  expect(screen.getByText('Changes since v1')).toBeInTheDocument();
});
it('lists every blocker kind in plain words with links', async () => {
  setup({
    blockers: [
      { code: 'BASICS_INCOMPLETE', question_id: 'B1' },
      { code: 'SECTION_NOT_REVIEWED', section_id: 's3' },
      { code: 'UNSUPPORTED_CLAIM', question_id: '3.1', fact_id: testBrand.id },
      { code: 'UNSUPPORTED_CLAIM', question_id: 'missing', fact_id: testBrand.id },
      { code: 'ASSET_ARCHIVED', question_id: '3.1', file_id: testBrand.id },
      { code: 'ASSET_ARCHIVED', question_id: 'missing', file_id: testBrand.id },
      { code: 'NO_CHANGES' },
    ],
  });
  const card = await openCard();
  const basics = card.getByRole('link', {
    name: `Brand basics: answer or defer “${testQuestion('B1').prompt}”.`,
  });
  expect(basics).toHaveAttribute('href', '/b/el-os/brand-strategy/basics');
  expect(card.getByRole('link', { name: '3. Section 3 isn’t reviewed yet.' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/s3',
  );
  expect(card.getByText('Nothing has changed since v1.')).toBeInTheDocument();
  expect(
    card.getByRole('link', {
      name: `3. Section 3: “${testQuestion('3.1').prompt}” uses a fact that isn’t confirmed.`,
    }),
  ).toHaveAttribute('href', '/b/el-os/brand-strategy/s3');
  expect(card.getByText('Question missing uses a fact that isn’t confirmed.')).toBeInTheDocument();
  expect(
    card.getByRole('link', {
      name: `3. Section 3: “${testQuestion('3.1').prompt}” uses a file that is archived.`,
    }),
  ).toHaveAttribute('href', '/b/el-os/brand-strategy/s3');
  expect(card.getByText('Question missing uses a file that is archived.')).toBeInTheDocument();
  expect(card.getByRole('button', { name: 'Publish v2' })).toBeDisabled();
  expect(card.getByRole('button', { name: 'Publish v2' })).toHaveAttribute(
    'aria-describedby',
    'publish-blockers',
  );
});
it('asks before publishing, sends expected_version and announces the new version', async () => {
  const calls = setup();
  const card = await openCard();
  const publish = await card.findByRole('button', { name: 'Publish v2' });
  await waitFor(() => expect(publish).toBeEnabled());
  await userEvent.click(publish);
  let dialog = within(screen.getByRole('dialog', { name: 'Publish v2?' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(calls.sent).toEqual([]);
  await userEvent.click(publish);
  dialog = within(screen.getByRole('dialog', { name: 'Publish v2?' }));
  expect(dialog.getByText(/A published version never changes/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Publish v2' }));
  expect(await card.findByRole('status')).toHaveTextContent('Published v2.');
  expect(calls.sent).toEqual([{ expected_version: 1 }]);
  expect(await card.findByRole('link', { name: 'v2' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/versions/2',
  );
  expect(calls.versions).toBeGreaterThan(1);
});
it.each([
  ['PUBLISH_BLOCKED', 'Something still blocks publishing. The list above is up to date.'],
  ['NOTHING_TO_PUBLISH', 'Nothing has changed since the latest version.'],
  [
    'VERSION_CONFLICT',
    'Someone published a new version in the meantime. Check the latest version before publishing again.',
  ],
])('explains each publish conflict and reloads the status: %s', async (code, message) => {
  const calls = setup({ code });
  const card = await openCard();
  await userEvent.click(await card.findByRole('button', { name: 'Publish v2' }));
  await userEvent.click(
    within(screen.getByRole('dialog', { name: 'Publish v2?' })).getByRole('button', {
      name: 'Publish v2',
    }),
  );
  expect(await card.findByRole('alert')).toHaveTextContent(message);
  await waitFor(() => {
    expect(calls.package).toBeGreaterThan(1);
    expect(calls.versions).toBeGreaterThan(1);
  });
});
it('shows the empty version list', async () => {
  setup({ versions: [] });
  const card = await openCard();
  expect(
    await card.findByText('No published versions yet. Your first publish creates v1.'),
  ).toBeInTheDocument();
});
it('lists versions newest first with gap counts linking to their pages', async () => {
  setup({ versions: [{ ...v1, number: 3, gap_count: 2 }, { ...v1, number: 2, gap_count: 1 }, v1] });
  const card = await openCard();
  const list = await card.findByRole('list', { name: 'Published versions' });
  expect(
    within(list)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['v3', 'v2', 'v1']);
  expect(within(list).getByRole('link', { name: 'v3' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/versions/3',
  );
  for (const label of ['2 gaps', '1 gap', 'No gaps'])
    expect(within(list).getByText(label)).toBeInTheDocument();
});
