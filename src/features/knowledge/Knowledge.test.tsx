import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { NextAction } from '../../api/knowledge';
import { queryKeys } from '../../api/queryKeys';
import { CurrentBrandProvider } from '../../app/CurrentBrand';
import {
  brandNameFollowUp,
  knowledgeBase,
  knowledgeBrand,
  openingHoursConflict,
} from '../../test/knowledgeFixtures';
import { testCatalog } from '../../test/testCatalog';
import { ConflictsPanel } from './ConflictsPanel';
import { Dashboard } from './Dashboard';
import { KnowledgeCheck } from './KnowledgeCheck';

function apiError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, request_id: 'knowledge-test' } }, { status });
}

function setup(
  screenName: 'conflicts' | 'dashboard',
  handle: (path: string, request: Request) => Response | Promise<Response>,
) {
  const fetcher = vi.fn<typeof fetch>(async (request) => {
    if (!(request instanceof Request)) throw new Error('Expected Request');
    const { pathname } = new URL(request.url);
    if (pathname === '/strategy/questions') return Response.json(testCatalog);
    expect(pathname).toMatch(new RegExp(`^${knowledgeBase}/`));
    return handle(pathname.slice(knowledgeBase.length), request);
  });
  const user = userEvent.setup();
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <MemoryRouter>
        <CurrentBrandProvider brand={knowledgeBrand}>
          {screenName === 'conflicts' ? (
            <ConflictsPanel brandId={knowledgeBrand.id} />
          ) : (
            <Dashboard />
          )}
        </CurrentBrandProvider>
      </MemoryRouter>
    </ApiProvider>,
  );
  return user;
}

beforeAll(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
});

it('shows open conflicts first, requires a note for both statements and sends the revision', async () => {
  let item = openingHoursConflict;
  const history = { ...item, id: 'closed', topic: 'Old conflict', status: 'dismissed' as const };
  const user = setup('conflicts', async (path, request) => {
    if (path === '/conflicts') return Response.json({ conflicts: [history, item] });
    expect(path).toBe(`/conflicts/${item.id}/resolve`);
    const kept = item.statements.map(({ id }) => id);
    expect(await request.json()).toEqual({
      expected_revision: 2,
      kept_statement_ids: kept,
      note: 'Different timetables.',
    });
    item = {
      ...item,
      status: 'resolved',
      revision: 3,
      resolution: { kept_statement_ids: kept, note: 'Different timetables.' },
    };
    return Response.json(item);
  });
  expect(screen.getByText('Loading conflicts…')).toHaveAttribute('role', 'status');
  expect(await screen.findByRole('heading', { level: 3, name: item.topic })).toBeVisible();
  expect(screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual([
    item.topic,
    history.topic,
  ]);
  expect(
    within(
      screen.getByRole('button', { name: 'Keep one' }).closest('li') ?? document.body,
    ).getByText(/Membership brochure/),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Keep both with a note' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(dialog.getByRole('button', { name: 'Save resolution' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('Enter a note');
  expect(dialog.getByLabelText('Resolution note')).toHaveFocus();
  await user.type(dialog.getByLabelText('Resolution note'), 'Different timetables.');
  await user.click(dialog.getByRole('button', { name: 'Save resolution' }));
  expect(await screen.findByText('Conflict resolved.')).toHaveAttribute('role', 'status');
  expect(screen.getByText('Different timetables.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Keep one' })).toBeNull();
});

it('requires a statement for Keep one and reloads a 409 before dismissing the latest conflict', async () => {
  let item = openingHoursConflict;
  const user = setup('conflicts', async (path, request) => {
    if (path === '/conflicts') return Response.json({ conflicts: [item] });
    if (path.endsWith('/resolve')) {
      expect(await request.json()).toEqual({
        expected_revision: 2,
        kept_statement_ids: [openingHoursConflict.statements[0]?.id],
      });
      item = { ...item, revision: 4 };
      return apiError(409, 'REVISION_CONFLICT', 'Conflict changed.');
    }
    expect(path).toBe(`/conflicts/${item.id}/dismiss`);
    expect(await request.json()).toEqual({ expected_revision: 4 });
    item = { ...item, status: 'dismissed', revision: 5 };
    return Response.json(item);
  });
  await user.click(await screen.findByRole('button', { name: 'Keep one' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(dialog.getByRole('button', { name: 'Save resolution' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('Choose the statement');
  await user.click(dialog.getByRole('radio', { name: /opens at 06:00/ }));
  await user.click(dialog.getByRole('button', { name: 'Save resolution' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('This conflict changed');
  expect(dialog.getByRole('button', { name: 'Save resolution' })).toBeDisabled();
  await user.click(dialog.getByRole('button', { name: 'Reload conflicts' }));
  await screen.findByText('Conflicts refreshed. Review the latest version.');
  await user.click(screen.getByRole('button', { name: 'Dismiss' }));
  await user.click(screen.getByRole('button', { name: 'Dismiss conflict' }));
  expect(await screen.findByText('Conflict dismissed.')).toBeVisible();
});

it('retries a failed conflict list and handles a check without related statements', async () => {
  let attempts = 0;
  const user = setup('conflicts', (path, request) => {
    if (path === '/conflicts') {
      return ++attempts === 1
        ? apiError(500, 'FAILED', 'Temporarily unavailable.')
        : Response.json({ conflicts: [] });
    }
    expect(path).toBe('/conflicts/detect');
    expect(request.method).toBe('POST');
    return Response.json({ operation_id: null }, { status: 202 });
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load conflicts');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/^No open conflicts/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Check for conflicts' }));
  expect(await screen.findByText(/aren’t enough related statements/)).toHaveAttribute(
    'role',
    'status',
  );
});

it('validates the target strategy field and explains ANSWER_EXISTS with the editor link', async () => {
  let item = brandNameFollowUp;
  const user = setup('dashboard', async (path, request) => {
    if (path === '/dashboard/next-action') return Response.json(null);
    if (path === '/follow-up-questions') return Response.json({ questions: [item] });
    if (path.endsWith('/answer')) {
      expect(await request.json()).toEqual({
        expected_revision: 3,
        value: { 'p.name.display': 'EL-OS Sport' },
      });
      return apiError(409, 'ANSWER_EXISTS', 'Answer exists.');
    }
    expect(path).toBe(`/follow-up-questions/${item.id}/dismiss`);
    expect(await request.json()).toEqual({ expected_revision: 3 });
    item = { ...item, status: 'dismissed', revision: 4 };
    return Response.json(item);
  });
  const panel = within(screen.getByRole('region', { name: 'Follow-up questions' }));
  expect(panel.getByText('Loading follow-up questions…')).toHaveAttribute('role', 'status');
  expect(await panel.findByText('Strategy field · Brand basics / Brand name')).toBeVisible();
  await user.click(panel.getByRole('button', { name: 'Answer' }));
  await user.click(panel.getByRole('button', { name: 'Save answer' }));
  expect(panel.getByRole('alert')).toHaveTextContent('Enter an answer for Brand name.');
  expect(panel.getByRole('textbox', { name: /Brand name/ })).toHaveFocus();
  await user.type(panel.getByRole('textbox', { name: /Brand name/ }), 'EL-OS Sport');
  await user.click(panel.getByRole('button', { name: 'Save answer' }));
  expect(await panel.findByRole('alert')).toHaveTextContent(
    'This strategy question already has an answer',
  );
  expect(panel.getByRole('link', { name: 'Open strategy editor' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/basics#question-B1',
  );
  expect(panel.getByRole('textbox')).toHaveValue('EL-OS Sport');
  expect(panel.getByRole('button', { name: 'Save answer' })).toBeDisabled();
  await user.click(panel.getByRole('button', { name: 'Dismiss' }));
  expect(await panel.findByText('No open follow-up questions.')).toBeVisible();
  expect(panel.getByText('Question dismissed.')).toHaveAttribute('role', 'status');
});

it('polls manual question generation, caps open questions and saves an answer', async () => {
  const operationId = openingHoursConflict.operation_id;
  let generated = false;
  const otherQuestions = [1, 2, 3].map((index) => ({
    ...brandNameFollowUp,
    id: `question-${String(index)}`,
    text: `Another question ${String(index)}`,
  }));
  let item = brandNameFollowUp;
  const user = setup('dashboard', async (path, request) => {
    if (path === '/dashboard/next-action') return Response.json(null);
    if (path === '/follow-up-questions')
      return Response.json({ questions: generated ? [item, ...otherQuestions] : [] });
    if (path === '/follow-up-questions/generate')
      return Response.json({ operation_id: operationId }, { status: 202 });
    if (path === `/operations/${operationId}`) {
      generated = true;
      return Response.json({
        id: operationId,
        state: 'succeeded',
        type: 'ingestion.generate_questions',
        proposal: null,
        failure: null,
      });
    }
    expect(path).toBe(`/follow-up-questions/${item.id}/answer`);
    expect(await request.json()).toEqual({
      expected_revision: 3,
      value: { 'p.name.display': 'EL-OS Sport' },
    });
    item = { ...item, revision: 4, answer_revision: 1, status: 'answered' };
    return Response.json(item);
  });
  expect(await screen.findByText('No open follow-up questions.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Suggest questions' }));
  const panel = within(screen.getByRole('region', { name: 'Follow-up questions' }));
  await panel.findByRole('heading', { name: item.text });
  expect(panel.getAllByRole('listitem')).toHaveLength(3);
  expect(panel.queryByText('Another question 3')).toBeNull();
  const answer = panel.getByRole('button', { name: 'Answer', description: item.text });
  await user.click(answer);
  await user.type(await panel.findByRole('textbox'), 'EL-OS Sport');
  await user.click(panel.getByRole('button', { name: 'Save answer' }));
  expect(await panel.findByText('Answer saved to Brand strategy.')).toBeVisible();
  expect(panel.queryByText(item.text)).toBeNull();
  expect(panel.getByText('Another question 3')).toBeVisible();
});

it('renders dashboard loading, error, retry and empty states', async () => {
  let calls = 0;
  const user = setup('dashboard', (path) => {
    if (path === '/follow-up-questions') return Response.json({ questions: [] });
    expect(path).toBe('/dashboard/next-action');
    calls++;
    if (calls === 1) return apiError(500, 'FAILED', 'Try again later.');
    return Response.json(null);
  });
  const card = within(screen.getByRole('region', { name: 'Next action' }));
  expect(card.getByRole('status')).toHaveTextContent('Loading the next action');
  expect(await card.findByRole('alert')).toHaveTextContent('Couldn’t load the next action.');
  await user.click(card.getByRole('button', { name: 'Try again' }));
  expect(await card.findByText('There’s no next action for this brand right now.')).toBeVisible();
  expect(card.queryByRole('link')).toBeNull();
});

it('refuses cross-brand next action links and retries a valid evidence destination', async () => {
  let calls = 0;
  const user = setup('dashboard', (path) => {
    if (path === '/follow-up-questions') return Response.json({ questions: [] });
    calls++;
    return Response.json({
      kind: 'review_evidence',
      message: 'Review the evidence.',
      href: `${calls === 1 ? '/brands/another-brand' : knowledgeBase}/intelligence?view=evidence&file=source&revision=3`,
    } satisfies NextAction);
  });
  const card = within(screen.getByRole('region', { name: 'Next action' }));
  expect(await card.findByRole('alert')).toHaveTextContent('Couldn’t load the next action.');
  expect(card.queryByRole('link')).toBeNull();
  await user.click(card.getByRole('button', { name: 'Try again' }));
  expect(await card.findByRole('link', { name: 'Review evidence' })).toHaveAttribute(
    'href',
    '/b/el-os/intelligence?tab=evidence&asset=source&version=3#evidence-review',
  );
  await waitFor(() => expect(card.getByText('Review the evidence.')).toBeVisible());
});

it('keeps a running question check going when status refreshes fail, with a notice', async () => {
  vi.useFakeTimers();
  const operationId = openingHoursConflict.operation_id;
  let reads = 0;
  setup('dashboard', (path) => {
    if (path === '/dashboard/next-action') return Response.json(null);
    if (path === '/follow-up-questions') return Response.json({ questions: [] });
    if (path === '/follow-up-questions/generate')
      return Response.json({ operation_id: operationId }, { status: 202 });
    reads += 1;
    if (reads > 1 && reads <= 4) return apiError(503, 'UNAVAILABLE', 'The API is restarting.');
    return Response.json({
      id: operationId,
      state: reads === 1 ? 'running' : 'succeeded',
      type: 'ingestion.generate_questions',
      proposal: null,
      failure: null,
    });
  });
  async function advance(ms: number) {
    await act(async () => vi.advanceTimersByTimeAsync(ms));
  }
  try {
    await advance(20);
    fireEvent.click(screen.getByRole('button', { name: 'Suggest questions' }));
    await advance(20);
    expect(screen.getByText('Suggesting questions…')).toBeInTheDocument();
    await advance(2000 + 4000 + 8000);
    expect(reads).toBe(4);
    expect(screen.getByText(/Couldn’t refresh the check status/)).toBeInTheDocument();
    expect(screen.getByText('Suggesting questions…')).toBeInTheDocument();
    expect(screen.queryByText(/Couldn’t load the check status/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Suggest questions' })).toBeDisabled();
    await advance(30_000);
    expect(screen.getByText('Question suggestions checked.')).toBeInTheDocument();
    expect(screen.queryByText(/Couldn’t refresh/)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('keeps a started check across leaving and returning to the screen', async () => {
  const operationId = openingHoursConflict.operation_id;
  let state: 'running' | 'succeeded' = 'running';
  const starts: string[] = [];
  const fetcher = vi.fn<typeof fetch>((request) => {
    if (!(request instanceof Request)) throw new Error('Expected Request');
    const path = new URL(request.url).pathname.slice(knowledgeBase.length);
    if (path === '/conflicts/detect') {
      starts.push(path);
      return Promise.resolve(Response.json({ operation_id: operationId }, { status: 202 }));
    }
    if (path === '/conflicts') return Promise.resolve(Response.json({ conflicts: [] }));
    if (path === '/facts') return Promise.resolve(Response.json({ facts: [] }));
    return Promise.resolve(
      Response.json({
        id: operationId,
        state,
        type: 'knowledge.detect_conflicts',
        proposal: null,
        failure: null,
      }),
    );
  });
  const client = createApiClient('http://api.test', fetcher);
  const queryClient = createQueryClient();
  const view = (shown: boolean) => (
    <ApiProvider client={client} queryClient={queryClient}>
      {shown ? <KnowledgeCheck brandId={knowledgeBrand.id} kind="conflicts" /> : null}
    </ApiProvider>
  );
  const { rerender } = render(view(true));
  await userEvent.click(screen.getByRole('button', { name: 'Check for conflicts' }));
  expect(await screen.findByText('Checking for conflicts…')).toBeInTheDocument();

  rerender(view(false));
  expect(screen.queryByText('Checking for conflicts…')).toBeNull();
  rerender(view(true));
  expect(screen.getByText('Checking for conflicts…')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Check for conflicts' })).toBeDisabled();

  state = 'succeeded';
  await queryClient.invalidateQueries({
    queryKey: queryKeys.operation(knowledgeBrand.id, operationId),
  });
  expect(await screen.findByText('Conflict check complete.')).toBeInTheDocument();
  expect(starts).toHaveLength(1);
});
