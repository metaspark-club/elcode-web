import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { type SectionReview, type StrategyAnswer, type StrategyPackage } from '../../api/strategy';
import { appRoutes } from '../../app/router';
import {
  testBrand,
  testCatalog,
  testQuestion,
  testSection,
  untouched,
} from '../../test/testCatalog';
import { queryKeys } from '../../api/queryKeys';

function setup(
  options: { gaps?: boolean; code?: string; packageFails?: boolean; unfinished?: boolean } = {},
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const scroll = vi.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  let reviewed = false;
  let packageFails = options.packageFails;
  const calls = { answers: 0, package: 0, sent: [] as unknown[] };
  const answers: StrategyAnswer[] = testSection('s3').questions.map((q, i) => ({
    ...untouched(q.id),
    revision: i + 1,
    state: options.gaps ? 'decide_later' : 'answered',
  }));
  if (options.unfinished) answers.splice(1);
  const client = createApiClient('http://api.test', async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected Request');
    if (input.url.endsWith('/settings'))
      return Response.json({
        timezone: 'Europe/London',
        default_customer_action: 'message',
        revision: 1,
        updated_at: '2026-11-24T10:00:00Z',
      });
    if (input.method === 'POST') {
      calls.sent.push(await input.json());
      if (options.code)
        return Response.json(
          { error: { code: options.code, message: 'Review unavailable', request_id: 'review' } },
          { status: 409 },
        );
      reviewed = true;
      const review: SectionReview = {
        section_id: 's3',
        review_id: '019a8f00-0000-7000-8000-000000000003',
        reviewed_at: '2026-11-24T00:00:00Z',
        status: options.gaps ? 'reviewed_with_gaps' : 'reviewed',
        answer_revisions: { '3.1': 1, '3.2': 2, '3.3': 3, X1: 4 },
      };
      return Response.json(review);
    }
    if (input.url.endsWith('/brands')) return Response.json({ brands: [testBrand] });
    if (input.url.endsWith('/questions')) return Response.json(testCatalog);
    if (input.url.endsWith('/package')) {
      calls.package++;
      if (packageFails)
        return Response.json(
          { error: { code: 'UNAVAILABLE', message: 'Unavailable', request_id: 'package' } },
          { status: 500 },
        );
      const pkg: StrategyPackage = {
        basics_complete: true,
        latest_version: null,
        draft_changed: true,
        can_publish: false,
        blockers: [],
        sections: [
          reviewed
            ? {
                section_id: 's3',
                status: options.gaps ? 'reviewed_with_gaps' : 'reviewed',
                review_id: '019a8f00-0000-7000-8000-000000000003',
                reviewed_at: '2026-11-24T00:00:00Z',
              }
            : { section_id: 's3', status: 'ready' },
        ],
      };
      return Response.json(pkg);
    }
    if (input.url.endsWith('/versions')) return Response.json({ versions: [] });
    if (input.url.endsWith('/suggestions')) return Response.json({ suggestions: [] });
    if (input.url.endsWith('/facts')) return Response.json({ facts: [] });
    if (new URL(input.url).pathname.endsWith('/files')) return Response.json({ files: [] });
    if (input.url.endsWith('/analysis')) {
      const questionId = input.url.split('/').at(-2);
      return Response.json({
        question_id: questionId,
        answer_revision: answers.find((answer) => answer.question_id === questionId)?.revision ?? 0,
        analysis: null,
      });
    }
    calls.answers++;
    return Response.json({ answers });
  });
  const queryClient = createQueryClient();
  render(
    <ApiProvider client={client} queryClient={queryClient}>
      <RouterProvider
        router={createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/brand-strategy/s3'] })}
      />
    </ApiProvider>,
  );
  return {
    calls,
    scroll,
    unreview: async () => {
      reviewed = false;
      await queryClient.invalidateQueries({ queryKey: queryKeys.strategyPackage(testBrand.id) });
    },
    recover: () => {
      packageFails = false;
    },
  };
}
afterEach(() => vi.unstubAllGlobals());
async function markReviewed() {
  const button = await screen.findByRole('button', { name: 'Mark section reviewed' });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}
it('sends the saved revision of every question and shows the reviewed state', async () => {
  const { calls } = setup();
  await markReviewed();
  expect(await screen.findByRole('button', { name: 'Section reviewed' })).toBeDisabled();
  expect(await screen.findByText('Section reviewed.')).toHaveAttribute('role', 'status');
  expect(calls.sent).toEqual([{ answer_revisions: { '3.1': 1, '3.2': 2, '3.3': 3, X1: 4 } }]);
});
it('drops the reviewed message once a later save un-reviews the section', async () => {
  const { unreview } = setup();
  await markReviewed();
  expect(await screen.findByText('Section reviewed.')).toBeInTheDocument();
  await unreview();
  expect(await screen.findByRole('button', { name: 'Mark section reviewed' })).toBeEnabled();
  expect(screen.queryByText('Section reviewed.')).not.toBeInTheDocument();
});
it('shows Reviewed with gaps for a review with gaps', async () => {
  setup({ gaps: true });
  await markReviewed();
  expect(await screen.findByRole('button', { name: 'Reviewed with gaps' })).toBeDisabled();
  expect(await screen.findByText('Section reviewed with gaps.')).toHaveAttribute('role', 'status');
});
it('is disabled with a note while the section has unsaved changes', async () => {
  setup();
  const button = await screen.findByRole('button', { name: 'Mark section reviewed' });
  await userEvent.type(screen.getByLabelText('Colour'), '#123456');
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription(
    'Save your changes before marking the section reviewed.',
  );
});
it('points to and focuses the first unfinished question on SECTION_NOT_READY', async () => {
  const { scroll } = setup({ code: 'SECTION_NOT_READY', unfinished: true });
  await markReviewed();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(
    `Answer or defer “${testQuestion('3.2').prompt}” before marking the section reviewed.`,
  );
  expect(within(alert).getByRole('link')).toHaveAttribute('href', '#question-3.2');
  const block = document.getElementById('question-3.2');
  await waitFor(() =>
    expect(
      block?.querySelector(
        'input:not(:disabled), textarea:not(:disabled), select:not(:disabled)',
      ) ?? block?.querySelector('button:not(:disabled)'),
    ).toHaveFocus(),
  );
  expect(scroll).toHaveBeenCalledWith({ block: 'center' });
});
it('focuses the question section when it has no enabled control', async () => {
  setup({ code: 'SECTION_NOT_READY', unfinished: true });
  const region = await screen.findByRole('region', { name: testQuestion('3.2').prompt });
  region.querySelectorAll('button').forEach((button) => {
    button.disabled = true;
  });
  await markReviewed();
  await screen.findByRole('alert');
  await waitFor(() => expect(region).toHaveFocus());
  expect(region).toHaveAttribute('tabindex', '-1');
});
it('reloads and explains a REVISION_CONFLICT', async () => {
  const { calls } = setup({ code: 'REVISION_CONFLICT' });
  await markReviewed();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This section changed since you opened it. Check the answers and review again.',
  );
  await waitFor(() => {
    expect(calls.answers).toBeGreaterThan(1);
    expect(calls.package).toBeGreaterThan(1);
  });
});
it('shows the API message for another error', async () => {
  setup({ code: 'OTHER' });
  await markReviewed();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t mark the section reviewed: Review unavailable',
  );
});
it('offers Try again when the package status fails', async () => {
  const { recover } = setup({ packageFails: true });
  expect(await screen.findByText('Couldn’t load the review status.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mark section reviewed' })).not.toBeInTheDocument();
  recover();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: 'Mark section reviewed' })).toBeEnabled();
});
