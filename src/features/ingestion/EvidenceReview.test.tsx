import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { EvidenceItem } from '../../api/ingestion';
import {
  brandId,
  evidenceFact,
  evidenceItem,
  sourceFile,
  sourceRevision,
} from '../../test/ingestionFixtures';
import { EvidenceReview } from './EvidenceReview';

const path = `/brands/${brandId}`;
const library = '/b/el-os/asset-library';

function renderReview(
  handle: (request: Request) => Response | Promise<Response>,
  fileId = '',
  version: string | null = null,
) {
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    expect(new URL(input.url).pathname).toMatch(path);
    return handle(input);
  });
  const user = userEvent.setup();
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <MemoryRouter>
        <EvidenceReview
          brandId={brandId}
          library={library}
          fileId={fileId}
          version={version}
          files={[sourceFile]}
        />
      </MemoryRouter>
    </ApiProvider>,
  );
  return { user, fetcher };
}

function list(...items: EvidenceItem[]) {
  return Response.json({ items, next_cursor: null });
}

function failure(status: number, code = 'EVIDENCE_ERROR') {
  return Response.json(
    { error: { code, message: 'Review unavailable.', request_id: 'request-1' } },
    { status },
  );
}

function dialog(name: string) {
  return within(screen.getByRole('dialog', { name }));
}

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

it('scopes the list by file, shows the exact quote and fetches the matching passage on request', async () => {
  const text = `Membership details. ${evidenceItem.quote}`;
  const { user, fetcher } = renderReview((request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/passages')) {
      expect(url.pathname).toBe(`${path}/files/${sourceFile.id}/revisions/2/passages`);
      return Response.json({ passages: [{ id: evidenceItem.passage_id, text }] });
    }
    expect(url.pathname).toBe(`${path}/evidence`);
    expect(url.searchParams.get('file')).toBe(sourceFile.id);
    expect(url.searchParams.get('status')).toBe('proposed');
    return list(evidenceItem);
  }, sourceFile.id);
  expect(await screen.findByText(evidenceItem.statement)).toBeInTheDocument();
  expect(screen.getByText(evidenceItem.quote, { exact: true })).toBeInTheDocument();
  expect(
    screen.getByText(/Membership handbook.pdf.*Version 2.*Page 3.*Membership \/ Guest visits.*P2/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Offer.*Documented support.*Sensitivity: Public.*AI confidence: 94%/),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open file in library' })).toHaveAttribute(
    'href',
    `${library}?asset=${sourceFile.id}`,
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText('View source passage'));
  expect(await screen.findByText(text)).toBeInTheDocument();
});

it.each(['internal', 'yes', 'conditional'] as const)(
  'requires and records an explicit %s decision',
  async (choice) => {
    let confirmed = false;
    const useCondition = choice === 'conditional' ? 'Only on weekdays.' : null;
    const { user, fetcher } = renderReview(async (request) => {
      if (request.method === 'GET') return confirmed ? list() : list(evidenceItem);
      expect(new URL(request.url).pathname).toBe(`${path}/evidence/${evidenceItem.id}/confirm`);
      expect(await request.json()).toEqual({
        expected_revision: 1,
        statement: evidenceItem.statement,
        type: evidenceItem.type,
        support_level: evidenceItem.support_level,
        public_use: choice,
        condition: useCondition,
        valid_from: null,
        valid_to: null,
      });
      confirmed = true;
      return Response.json({
        evidence: { ...evidenceItem, status: 'confirmed', revision: 2 },
        fact: { ...evidenceFact, public_use: choice, condition: useCondition },
      });
    });
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));
    const review = dialog('Confirm evidence');
    const use = review.getByLabelText('Public use');
    expect(use).toHaveValue('');
    await user.click(review.getByRole('button', { name: 'Confirm fact' }));
    expect(use).toHaveFocus();
    expect(review.getByRole('alert')).toHaveTextContent(
      'Choose how this fact may be used publicly.',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    await user.selectOptions(use, choice);
    if (useCondition) {
      await user.click(review.getByRole('button', { name: 'Confirm fact' }));
      const condition = review.getByLabelText('Condition for public use');
      expect(condition).toHaveAccessibleDescription('Enter a condition for public use.');
      await user.type(condition, useCondition);
    }
    await user.click(review.getByRole('button', { name: 'Confirm fact' }));
    expect(
      await screen.findByText('Evidence confirmed and added to Facts & permissions.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No proposed evidence' })).toBeInTheDocument();
  },
);

it('corrects the statement and type, forces aspirational support for beliefs, and validates dates', async () => {
  const corrected = 'We believe every member should feel welcome.';
  let saved = false;
  const { user } = renderReview(async (request) => {
    if (request.method === 'GET') return saved ? list() : list(evidenceItem);
    expect(await request.json()).toEqual({
      expected_revision: 1,
      statement: corrected,
      type: 'claim_of_belief',
      support_level: 'aspirational',
      public_use: 'internal',
      condition: null,
      valid_from: '2026-12-01',
      valid_to: '2026-12-31',
    });
    saved = true;
    return Response.json({
      evidence: { ...evidenceItem, status: 'confirmed', revision: 2 },
      fact: { ...evidenceFact, statement: corrected },
    });
  });
  await user.click(await screen.findByRole('button', { name: 'Correct' }));
  const review = dialog('Correct evidence');
  const statement = review.getByLabelText('Statement');
  expect(statement).toHaveFocus();
  await user.clear(statement);
  await user.type(statement, corrected);
  await user.selectOptions(review.getByLabelText('Type'), 'claim_of_belief');
  expect(review.getByLabelText('Support level')).toBeDisabled();
  expect(review.getByLabelText('Support level')).toHaveValue('aspirational');
  await user.selectOptions(review.getByLabelText('Public use'), 'internal');
  fireEvent.change(review.getByLabelText('Valid from (optional)'), {
    target: { value: '2026-12-01' },
  });
  const end = review.getByLabelText('Valid until (optional)');
  fireEvent.change(end, { target: { value: '2026-11-30' } });
  await user.click(review.getByRole('button', { name: 'Confirm fact' }));
  expect(end).toHaveAccessibleDescription('Valid until must be on or after valid from.');
  fireEvent.change(end, { target: { value: '2026-12-31' } });
  await user.click(review.getByRole('button', { name: 'Confirm fact' }));
  expect(
    await screen.findByText('Evidence confirmed and added to Facts & permissions.'),
  ).toBeInTheDocument();
});

it.each(['keep', 'dismiss'] as const)(
  'shows the detected condition beside the quote and records an explicit %s decision',
  async (decision) => {
    const item = { ...evidenceItem, condition: 'For children under 12.' };
    const editedCondition = 'For children under 10.';
    const write = vi.fn<(body: unknown) => void>();
    const { user } = renderReview(async (request) => {
      if (request.method === 'GET') return write.mock.calls.length ? list() : list(item);
      write(await request.json());
      return Response.json({ evidence: { ...item, status: 'confirmed' }, fact: evidenceFact });
    });
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));
    const review = dialog('Confirm evidence');
    const quote = within(review.getByRole('figure'));
    expect(quote.getByText(item.quote)).toBeInTheDocument();
    expect(quote.getByText(item.condition)).toBeInTheDocument();
    const use = review.getByLabelText('Public use');
    const confirm = review.getByRole('button', { name: 'Confirm fact' });
    await user.selectOptions(use, 'yes');
    await user.click(confirm);
    expect(review.getByRole('alert')).toHaveTextContent(/keep or dismiss/i);
    expect(write).not.toHaveBeenCalled();
    if (decision === 'keep') {
      await user.click(review.getByRole('button', { name: 'Keep condition' }));
      expect(use).toHaveValue('conditional');
      const condition = review.getByLabelText('Condition for public use');
      expect(condition).toHaveValue(item.condition);
      await user.clear(condition);
      await user.type(condition, editedCondition);
    } else {
      await user.click(review.getByRole('button', { name: 'Dismiss as not applicable' }));
      expect(use).toHaveValue('yes');
    }
    await user.click(confirm);
    await screen.findByText('Evidence confirmed and added to Facts & permissions.');
    expect(write).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        public_use: decision === 'keep' ? 'conditional' : 'yes',
        condition: decision === 'keep' ? editedCondition : null,
        condition_decision: decision,
      }),
    );
  },
);

it('offers the condition decision inline when the API requires one', async () => {
  const write = vi.fn<(body: unknown) => void>();
  const { user } = renderReview(async (request) => {
    if (request.method === 'GET') return list(evidenceItem);
    write(await request.json());
    if (write.mock.calls.length === 1) return failure(400, 'CONDITION_DECISION_REQUIRED');
    return Response.json({ evidence: evidenceItem, fact: evidenceFact });
  });
  await user.click(await screen.findByRole('button', { name: 'Correct' }));
  const review = dialog('Correct evidence');
  await user.selectOptions(review.getByLabelText('Public use'), 'yes');
  await user.click(review.getByRole('button', { name: 'Confirm fact' }));
  expect(await review.findByRole('alert')).toHaveTextContent(/keep or dismiss/i);
  await user.click(review.getByRole('button', { name: 'Dismiss as not applicable' }));
  await user.click(review.getByRole('button', { name: 'Confirm fact' }));
  await screen.findByText('Evidence confirmed and added to Facts & permissions.');
  expect(write).toHaveBeenLastCalledWith(
    expect.objectContaining({ condition_decision: 'dismiss' }),
  );
});

it('leaves archived sources out of Proposed even when returned by the API', async () => {
  const archived = { ...evidenceItem, archived: true };
  renderReview((request) => {
    expect(new URL(request.url).searchParams.get('status')).toBe('proposed');
    return list(archived);
  });
  await screen.findByRole('heading', { name: 'No proposed evidence' });
  expect(screen.queryByText(archived.statement)).not.toBeInTheDocument();
});

it('shows archived findings and disabled decisions in the source version history', async () => {
  renderReview(
    (request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/revisions/2/evidence')) {
        return list({ ...evidenceItem, archived: true });
      }
      expect(url.pathname).toBe(`${path}/files/${sourceFile.id}`);
      return Response.json({
        file: { ...sourceFile, archived: true },
        revisions: [sourceRevision],
      });
    },
    sourceFile.id,
    '2',
  );
  const row = within(await screen.findByRole('listitem'));
  expect(row.getByText('Archived source', { exact: true })).toBeVisible();
  expect(row.getByText(evidenceItem.quote)).toBeVisible();
  expect(row.getByText(/Version 2/)).toBeVisible();
  expect(row.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  expect(row.getByRole('button', { name: 'Correct' })).toBeDisabled();
  expect(row.getByText(/read-only/i)).toBeVisible();
  expect(row.getByRole('link', { name: 'Open file in library' })).toHaveAttribute(
    'href',
    `${library}?asset=${sourceFile.id}&collection=archived`,
  );
});

it('blocks further saves if the source was archived while the review was open', async () => {
  const { user } = renderReview((request) =>
    request.method === 'GET' ? list(evidenceItem) : failure(409, 'SOURCE_ARCHIVED'),
  );
  await user.click(await screen.findByRole('button', { name: 'Correct' }));
  const review = dialog('Correct evidence');
  await user.selectOptions(review.getByLabelText('Public use'), 'yes');
  await user.click(review.getByRole('button', { name: 'Confirm fact' }));
  expect(await review.findByRole('alert')).toHaveTextContent(/source file was archived/i);
  expect(review.getByRole('button', { name: 'Confirm fact' })).toBeDisabled();
  await user.click(review.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByRole('heading', { name: 'No proposed evidence' })).toBeInTheDocument();
});

it('rejects evidence and reopens it from the Rejected filter', async () => {
  let item = evidenceItem;
  const { user } = renderReview(async (request) => {
    const url = new URL(request.url);
    if (request.method === 'GET')
      return url.searchParams.get('status') === item.status ? list(item) : list();
    const action = item.status === 'proposed' ? 'reject' : 'reopen';
    expect(url.pathname).toBe(`${path}/evidence/${item.id}/${action}`);
    expect(await request.json()).toEqual({ expected_revision: item.revision });
    item = {
      ...item,
      status: action === 'reject' ? 'rejected' : 'proposed',
      revision: item.revision + 1,
    };
    return Response.json(item);
  });
  await user.click(await screen.findByRole('button', { name: 'Reject' }));
  await user.click(dialog('Reject evidence').getByRole('button', { name: 'Reject' }));
  expect(await screen.findByText('Evidence rejected.')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Evidence status'), 'rejected');
  await user.click(await screen.findByRole('button', { name: 'Reopen' }));
  await user.click(dialog('Reopen evidence').getByRole('button', { name: 'Reopen' }));
  expect(await screen.findByText('Evidence reopened for review.')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Evidence status'), 'proposed');
  expect(await screen.findByText(item.statement)).toBeInTheDocument();
});

it('offers to reload a 409 and resets the draft and permission choice to review the new revision', async () => {
  let item = evidenceItem;
  let saved = false;
  const revisedText = 'Membership renewals include a guest pass.';
  const { user } = renderReview(async (request) => {
    if (request.method === 'GET') return saved ? list() : list(item);
    if (item.revision === 1) {
      item = { ...item, revision: 3, statement: revisedText };
      return failure(409);
    }
    expect(await request.json()).toMatchObject({
      expected_revision: 3,
      statement: revisedText,
      public_use: 'internal',
    });
    saved = true;
    return Response.json({ evidence: { ...item, status: 'confirmed' }, fact: evidenceFact });
  });
  await user.click(await screen.findByRole('button', { name: 'Correct' }));
  const review = dialog('Correct evidence');
  await user.selectOptions(review.getByLabelText('Public use'), 'yes');
  await user.click(review.getByRole('button', { name: 'Confirm fact' }));
  expect(await review.findByRole('alert')).toHaveTextContent('This evidence changed.');
  expect(review.getByRole('button', { name: 'Confirm fact' })).toBeDisabled();
  await user.click(review.getByRole('button', { name: 'Reload evidence' }));
  expect(await screen.findByDisplayValue(revisedText)).toBeInTheDocument();
  const latest = dialog('Correct evidence');
  expect(latest.getByLabelText('Public use')).toHaveValue('');
  await user.selectOptions(latest.getByLabelText('Public use'), 'internal');
  await user.click(latest.getByRole('button', { name: 'Confirm fact' }));
  expect(
    await screen.findByText('Evidence confirmed and added to Facts & permissions.'),
  ).toBeInTheDocument();
});

it('shows historical decisions from the pinned version as read-only', async () => {
  const { user } = renderReview(
    (request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/revisions/1/evidence')) {
        return list({ ...evidenceItem, status: 'rejected', source_revision: 1 });
      }
      expect(url.pathname).toBe(`${path}/files/${sourceFile.id}`);
      return Response.json({ file: sourceFile, revisions: [sourceRevision] });
    },
    sourceFile.id,
    '1',
  );
  expect(
    await screen.findByText('Decisions from this earlier version are read-only.'),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Evidence status'), 'rejected');
  expect(await screen.findByText(evidenceItem.statement)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
});

it('recovers a failed list and loads the next page using its cursor', async () => {
  let reads = 0;
  const second = { ...evidenceItem, id: `${evidenceItem.id}-2`, statement: 'A second finding.' };
  const { user } = renderReview((request) => {
    const url = new URL(request.url);
    if (++reads === 1) return failure(500);
    if (url.searchParams.get('after') === evidenceItem.id) return list(second);
    return Response.json({ items: [evidenceItem], next_cursor: evidenceItem.id });
  });
  expect(screen.getByText('Loading evidence…')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load evidence.');
  await user.click(screen.getByRole('button', { name: 'Retry evidence' }));
  await user.click(await screen.findByRole('button', { name: 'Load more evidence' }));
  expect(await screen.findByText(second.statement)).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
});
