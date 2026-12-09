import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { appRoutes } from '../../app/router';
import { testBrand, untouched, testQuestion, testSection } from '../../test/testCatalog';

function setup(
  mode: 'success' | 'loading' | 'error' = 'success',
  exportStrategy?: (request: Request) => Promise<Response>,
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const catalog = {
    sections: [
      { ...testSection('basics'), questions: [testQuestion('B1')] },
      ...Array.from({ length: 7 }, (_, i) => ({
        ...testSection('s3'),
        id: `s${String(i + 1)}`,
        title: `Section ${String(i + 1)}`,
        questions: [{ ...testQuestion('3.1'), id: `${String(i + 1)}.1` }],
      })),
    ],
  };
  let failing = mode === 'error';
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
    if (input.url.endsWith('/brands'))
      return Promise.resolve(Response.json({ brands: [testBrand] }));
    if (input.url.endsWith('/export.md') && exportStrategy) return exportStrategy(input);
    if (mode === 'loading') return new Promise<Response>(() => undefined);
    if (failing)
      return Promise.resolve(
        Response.json(
          { error: { message: 'Unavailable', code: 'INTERNAL_SERVER_ERROR', request_id: 'error' } },
          { status: 500 },
        ),
      );
    if (input.url.endsWith('/package'))
      return Promise.resolve(
        Response.json({
          sections: [],
          basics_complete: false,
          latest_version: null,
          draft_changed: true,
          can_publish: false,
          blockers: [],
        }),
      );
    if (input.url.endsWith('/versions')) return Promise.resolve(Response.json({ versions: [] }));
    return Promise.resolve(
      Response.json(
        input.url.endsWith('/questions')
          ? catalog
          : {
              answers: [
                { ...untouched('B1'), state: 'answered' },
                { ...untouched('1.1'), state: 'decide_later' },
                { ...untouched('2.1'), value: { 's3.segments': [{ id: 'a', name: 'Draft' }] } },
              ],
            },
      ),
    );
  });
  render(
    <ApiProvider client={client} queryClient={createQueryClient()}>
      <RouterProvider
        router={createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/brand-strategy'] })}
      />
    </ApiProvider>,
  );
  return () => {
    failing = false;
  };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('shows loading strategy', async () => {
  setup('loading');
  expect(await screen.findByText('Loading strategy…')).toBeInTheDocument();
});
it('shows an error and retries both queries', async () => {
  const recover = setup('error');
  expect(
    await screen.findByRole('heading', { name: 'Couldn’t load the strategy' }),
  ).toBeInTheDocument();
  recover();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Your seven sections' })).toBeInTheDocument();
});
it('shows totals, brand basics and seven cards with states and counts', async () => {
  setup();
  expect(await screen.findByText('1 of 8 questions answered')).toBeInTheDocument();
  expect(screen.getAllByText('1 left for later').length).toBeGreaterThan(0);
  expect(screen.getByRole('link', { name: 'Edit brand basics' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/basics',
  );
  const list = screen.getByRole('list');
  expect(within(list).getAllByRole('listitem')).toHaveLength(7);
  expect(within(list).getByText('Ready to review')).toBeInTheDocument();
  expect(within(list).getAllByText('Add details')).toHaveLength(5);
  expect(within(list).getByText('In progress')).toBeInTheDocument();
  expect(within(list).getByRole('link', { name: /Section 3/ })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/s3',
  );
});

const downloadName = 'Download brand-strategy.md';

async function openExportControls() {
  const home = await screen.findByRole('button', { name: downloadName });
  await userEvent.click(screen.getByText('Review & publish'));
  const card = screen.getByRole('link', { name: downloadName });
  return { home, card };
}

function exportFailure(status: number, code: string) {
  return Response.json(
    { error: { code, message: 'API detail', request_id: 'export' } },
    { status },
  );
}

function mockFileDownload() {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:test');
  const downloads: string[] = [];
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });
  return { createObjectURL, downloads };
}

it('downloads Markdown for the active brand and disables both controls while waiting', async () => {
  const file = mockFileDownload();
  let finishExport: (response: Response) => void = () => undefined;
  const pending = new Promise<Response>((resolve) => {
    finishExport = resolve;
  });
  const exportStrategy = vi.fn<(request: Request) => Promise<Response>>(() => pending);
  setup('success', exportStrategy);
  const { home, card } = await openExportControls();
  expect(home).toHaveAccessibleDescription('A readable export of your brand strategy.');
  await userEvent.click(home);
  expect(home).toHaveAttribute('aria-disabled', 'true');
  expect(home).toHaveTextContent('Downloading…');
  expect(card).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(home);
  await userEvent.click(card);
  expect(exportStrategy).toHaveBeenCalledTimes(1);
  const request = exportStrategy.mock.calls[0]?.[0];
  expect(request?.url).toBe(`http://api.test/brands/${testBrand.id}/strategy/export.md`);
  expect(request?.method).toBe('GET');
  finishExport(
    new Response('# Brand strategy\n', { headers: { 'content-type': 'text/markdown' } }),
  );
  await waitFor(() => expect(home).not.toHaveAttribute('aria-disabled'));
  expect(card).not.toHaveAttribute('aria-disabled', 'true');
  expect(file.downloads).toEqual(['brand-strategy.md']);
  const blob = file.createObjectURL.mock.calls[0]?.[0];
  expect(blob?.type).toBe('text/markdown;charset=utf-8');
  expect(blob?.size).toBe('# Brand strategy\n'.length);
  expect(document.querySelector('a[download="brand-strategy.md"][href="blob:test"]')).toBeNull();
});

it('explains an empty export and disables both controls after the API reports it', async () => {
  const exportStrategy = vi.fn(() => Promise.resolve(exportFailure(409, 'NOTHING_TO_EXPORT')));
  setup('success', exportStrategy);
  const { home, card } = await openExportControls();
  await userEvent.click(card);
  await waitFor(() => expect(home).toBeDisabled());
  expect(home).toHaveAccessibleDescription('Add a strategy answer before exporting.');
  expect(card).toHaveAccessibleDescription('Add a strategy answer before exporting.');
  expect(card).toHaveAttribute('aria-disabled', 'true');
  expect(card).not.toHaveAttribute('href');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await userEvent.click(home);
  await userEvent.click(card);
  expect(exportStrategy).toHaveBeenCalledTimes(1);
});

it('shows unexpected errors by the initiating control and lets the user retry', async () => {
  const file = mockFileDownload();
  const exportStrategy = vi
    .fn()
    .mockResolvedValueOnce(exportFailure(409, 'VERSION_CONFLICT'))
    .mockResolvedValueOnce(
      new Response('# Brand strategy', { headers: { 'content-type': 'text/markdown' } }),
    );
  setup('success', exportStrategy);
  const { home, card } = await openExportControls();
  await userEvent.click(card);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Couldn’t download the strategy. Try again.');
  expect(card.closest('details')).toContainElement(alert);
  expect(home).toBeEnabled();
  expect(card).not.toHaveAttribute('aria-disabled', 'true');
  expect(file.downloads).toEqual([]);
  await userEvent.click(card);
  await waitFor(() => {
    expect(file.downloads).toEqual(['brand-strategy.md']);
  });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
