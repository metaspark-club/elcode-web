import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { ProcessingFile } from '../../api/ingestion';
import { pollIntervalMs } from '../../api/polling';
import { brandId, processingFile } from '../../test/ingestionFixtures';
import { ProcessingScreen } from './ProcessingScreen';

const prefix = `/brands/${brandId}`;
const library = '/b/el-os/asset-library';

function renderProcessing(handle: (request: Request) => Response | Promise<Response>, fileId = '') {
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    return handle(input);
  });
  const user = userEvent.setup();
  const view = render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <MemoryRouter>
        <ProcessingScreen brandId={brandId} brandSlug="el-os" fileId={fileId} library={library} />
      </MemoryRouter>
    </ApiProvider>,
  );
  return { ...view, user, fetcher };
}

function response(...files: ProcessingFile[]) {
  return Response.json({ files });
}

function failure(status: number) {
  return Response.json(
    {
      error: { code: 'PROCESSING_ERROR', message: 'Processing changed.', request_id: 'request-1' },
    },
    { status },
  );
}

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

it('shows the current version, state, step and reason for every processing state', async () => {
  const rows = [
    ['stored', null, null, 'Stored', 'The original is saved.'],
    ['analysing', 'extract_evidence', null, 'Analysing', 'Analysis is in progress.'],
    [
      'ready_for_review',
      null,
      null,
      'Ready for review',
      'Analysis is complete. You can review the findings.',
    ],
    [
      'needs_english_text',
      'parse_document',
      'The document is in French.',
      'Needs English text',
      'The document is in French.',
    ],
    [
      'needs_replacement_text',
      'parse_document',
      'No readable text was found.',
      'Needs replacement text',
      'No readable text was found.',
    ],
    [
      'failed',
      'screen_passages',
      'The AI service did not finish in time.',
      'Failed',
      'The AI service did not finish in time.',
    ],
  ] as const;
  renderProcessing(() =>
    response(
      ...rows.map(([state, step, error_reason], index) => ({
        ...processingFile,
        file_id: String(index),
        file_name: `Source ${String(index)}`,
        state,
        step,
        error_reason,
      })),
    ),
  );
  const items = await screen.findAllByRole('listitem');
  expect(items).toHaveLength(6);
  rows.forEach(([, , , state, reason], index) => {
    expect(items[index]).toHaveTextContent(state);
    expect(items[index]).toHaveTextContent(reason);
    expect(items[index]).toHaveTextContent('Version 2');
  });
  expect(screen.getByText('Extract evidence')).toBeInTheDocument();
  expect(screen.getByText('Screen passages')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Review evidence' })).toHaveAttribute(
    'href',
    '/b/el-os/intelligence?tab=evidence&asset=2&version=2#evidence-review',
  );
  expect(screen.getAllByRole('button', { name: 'Paste text' })).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
});

it.each([
  ['needs_english_text', 'Paste English text', 'English text'],
  ['needs_replacement_text', 'Paste replacement text', 'Replacement text'],
] as const)('validates and saves text for %s', async (state, name, label) => {
  let file: ProcessingFile = { ...processingFile, state, step: 'parse_document' };
  const { user } = renderProcessing(async (request) => {
    if (request.method === 'GET') return response(file);
    expect(new URL(request.url).pathname).toBe(
      `${prefix}/files/${file.file_id}/revisions/2/replacement-text`,
    );
    expect(await request.json()).toEqual({ text: 'New English source text.' });
    file = { ...file, state: 'stored' };
    return Response.json(file, { status: 202 });
  });
  await user.click(await screen.findByRole('button', { name: 'Paste text' }));
  const dialog = within(screen.getByRole('dialog', { name }));
  const input = dialog.getByRole('textbox', { name: label });
  const submit = dialog.getByRole('button', { name: 'Save and analyse' });
  await user.click(submit);
  expect(input).toHaveFocus();
  expect(input).toHaveAccessibleDescription('Enter readable text, up to 100,000 characters.');
  await user.type(input, ' New English source text. ');
  await user.click(submit);
  expect(await screen.findByText('Text saved for processing.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('Waiting to start analysis.')).toBeInTheDocument();
});

it('retries the failed version and reloads instead of retrying again after a conflict', async () => {
  let file: ProcessingFile = { ...processingFile, state: 'failed' };
  let attempts = 0;
  const { user } = renderProcessing((request) => {
    if (request.method === 'GET') return response(file);
    expect(new URL(request.url).pathname).toBe(`${prefix}/files/${file.file_id}/revisions/2/retry`);
    attempts += 1;
    if (attempts === 1) {
      file = { ...file, state: 'analysing' };
      return failure(409);
    }
    file = { ...file, state: 'stored', step: 'parse_document' };
    return Response.json(file, { status: 202 });
  });
  const retry = await screen.findByRole('button', { name: 'Retry' });
  await user.click(retry);
  expect(await screen.findByRole('alert')).toHaveTextContent('processing state changed');
  expect(retry).toBeDisabled();
  file = { ...file, state: 'failed' };
  await user.click(screen.getByRole('button', { name: 'Reload processing' }));
  await user.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Processing restarted.')).toBeInTheDocument();
  expect(attempts).toBe(2);
});

it('shows loading, a list failure and an empty scoped state after reload', async () => {
  let load = 0;
  const { user } = renderProcessing(
    () => (++load === 1 ? failure(500) : response(processingFile)),
    'other-file',
  );
  expect(screen.getByText('Loading processing…')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load processing.');
  await user.click(screen.getByRole('button', { name: 'Reload processing' }));
  expect(
    await screen.findByRole('heading', { name: 'No processing for this file' }),
  ).toBeInTheDocument();
  expect(screen.queryByText(processingFile.file_name)).not.toBeInTheDocument();
});

it('polls queued and analysing jobs, then stops when the list settles', async () => {
  vi.useFakeTimers();
  let reads = 0;
  const { unmount } = renderProcessing(() => {
    reads += 1;
    const state = reads === 1 ? 'stored' : reads === 2 ? 'analysing' : 'ready_for_review';
    return response({ ...processingFile, state });
  });
  async function advance(ms: number) {
    await act(async () => vi.advanceTimersByTimeAsync(ms));
  }
  try {
    await advance(20);
    expect(screen.getByText('Stored')).toBeInTheDocument();
    await advance(pollIntervalMs);
    expect(screen.getByText('Analysing', { exact: true })).toBeInTheDocument();
    await advance(pollIntervalMs);
    expect(screen.getByText('Ready for review')).toBeInTheDocument();
    await advance(3 * pollIntervalMs);
    expect(reads).toBe(3);
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it('keeps the list and keeps polling when refreshes fail, with a notice after three failures', async () => {
  vi.useFakeTimers();
  let reads = 0;
  const { unmount } = renderProcessing(() => {
    reads += 1;
    if (reads === 1) return response({ ...processingFile, state: 'analysing' });
    if (reads <= 4) return failure(503);
    return response({ ...processingFile, state: 'ready_for_review' });
  });
  async function advance(ms: number) {
    await act(async () => vi.advanceTimersByTimeAsync(ms));
  }
  try {
    await advance(20);
    expect(screen.getByText('Analysing', { exact: true })).toBeInTheDocument();
    await advance(pollIntervalMs + 4000);
    expect(reads).toBe(3);
    expect(screen.queryByText(/Couldn’t refresh/)).not.toBeInTheDocument();
    await advance(8000);
    expect(reads).toBe(4);
    expect(screen.getByText(/Couldn’t refresh the processing status/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Analysing', { exact: true })).toBeInTheDocument();
    await advance(30_000);
    expect(screen.getByText('Ready for review')).toBeInTheDocument();
    expect(screen.queryByText(/Couldn’t refresh/)).not.toBeInTheDocument();
  } finally {
    unmount();
    vi.useRealTimers();
  }
});
