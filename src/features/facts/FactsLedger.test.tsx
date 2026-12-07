import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { Fact } from '../../api/facts';
import { evidenceFact } from '../../test/ingestionFixtures';
import { FactsLedger } from './FactsLedger';
import { WorkspaceTimeZone } from '../../test/workspaceTimeZone';

const brandId = '019a8f00-0000-7000-8000-000000000001';
const listPath = `/brands/${brandId}/facts`;
const draft: Fact = {
  id: '019a8f00-0000-7000-8000-000000000002',
  brand_id: brandId,
  statement: 'The front desk opens at 6 am.',
  type: 'policy',
  source: 'user_statement',
  evidence_id: null,
  needs_recheck: false,
  status: 'unconfirmed',
  public_use: 'internal',
  condition: null,
  valid_from: null,
  valid_to: null,
  support_level: 'stated',
  linked_fields: [],
  revision: 1,
  created_at: '2026-11-24T00:00:00Z',
  updated_at: '2026-11-24T00:00:00Z',
  eligible_now: false,
  in_conflict: false,
};

function list(...facts: Fact[]) {
  return Response.json({ facts });
}

function apiError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, request_id: 'request-1' } }, { status });
}

function renderLedger(handle: (request: Request) => Response | Promise<Response>) {
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    expect(new URL(input.url).pathname).toMatch(new RegExp(`^${listPath}(/|$)`));
    return handle(input);
  });
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <main>
          <h1 tabIndex={-1}>Intelligence</h1>
          <FactsLedger brandId={brandId} />
        </main>
      ),
    },
    { path: '/elsewhere', element: <h1>Other screen</h1> },
  ]);
  const user = userEvent.setup();
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <RouterProvider router={router} />
    </ApiProvider>,
    { wrapper: WorkspaceTimeZone },
  );
  return { user, router };
}

function dialog(title: string) {
  return within(screen.getByRole('dialog', { name: title }));
}

it('shows why an evidence-backed fact needs re-checking and excludes it until re-confirmed', async () => {
  let fact: Fact = { ...evidenceFact, revision: 4, needs_recheck: true, eligible_now: false };
  const { user } = renderLedger(async (request) => {
    if (request.method === 'GET') return list(fact);
    expect(request.url).toMatch(/\/confirm$/);
    // The public use is unchanged, so only the confirmation is sent.
    expect(await request.json()).toEqual({ expected_revision: 4 });
    fact = { ...fact, revision: 5, needs_recheck: false, eligible_now: true };
    return Response.json(fact);
  });
  const row = within(await screen.findByRole('row', { name: new RegExp(fact.statement) }));
  expect(row.getByText('Needs re-check')).toBeInTheDocument();
  expect(row.getByText('Extracted evidence')).toBeInTheDocument();
  expect(row.getByText('P2 · Page 3 · Membership / Guest visits')).toBeInTheDocument();
  expect(screen.getByText('publicly usable facts')).toHaveTextContent('0 publicly usable facts');
  await user.click(row.getByRole('button', { name: 'Re-confirm' }));
  const review = dialog('Re-confirm fact');
  expect(review.getByLabelText('Public use')).toHaveValue('');
  await user.selectOptions(review.getByLabelText('Public use'), 'yes');
  await user.click(review.getByRole('button', { name: 'Re-confirm' }));
  expect(await screen.findByText('Fact re-confirmed.')).toBeInTheDocument();
  expect(row.queryByText('Needs re-check')).not.toBeInTheDocument();
  expect(screen.getByText('publicly usable fact')).toHaveTextContent('1 publicly usable fact');
});

it('flags an open conflict while preserving public-use eligibility', async () => {
  renderLedger(() => list({ ...evidenceFact, in_conflict: true }));
  const row = within(await screen.findByRole('row', { name: new RegExp(evidenceFact.statement) }));
  expect(row.getByText('In conflict')).toBeVisible();
  expect(screen.getByText('publicly usable fact')).toHaveTextContent('1 publicly usable fact');
});

it('counts and labels facts by the API’s eligible_now, not by re-deriving it (D-31)', async () => {
  // Looks public, confirmed and in date, but its source file isn't usable in posts: only the API
  // knows, through eligible_now.
  const sourceBlocked: Fact = {
    ...evidenceFact,
    id: '019a8f00-0000-7000-8000-000000000003',
    statement: 'Guests can visit twice a month.',
    eligible_now: false,
  };
  const manual: Fact = {
    ...draft,
    id: '019a8f00-0000-7000-8000-000000000004',
    statement: 'Day passes are sold at the desk.',
    status: 'confirmed',
    public_use: 'yes',
    eligible_now: true,
  };
  renderLedger(() => list(sourceBlocked, manual, draft));
  const blockedRow = within(
    await screen.findByRole('row', { name: new RegExp(sourceBlocked.statement) }),
  );
  expect(blockedRow.getByText('Not usable in posts')).toBeVisible();
  const manualRow = within(screen.getByRole('row', { name: new RegExp(manual.statement) }));
  expect(manualRow.queryByText('Not usable in posts')).not.toBeInTheDocument();
  // An unconfirmed fact's status already says it can't be used.
  const draftRow = within(screen.getByRole('row', { name: new RegExp(draft.statement) }));
  expect(draftRow.queryByText('Not usable in posts')).not.toBeInTheDocument();
  expect(screen.queryByText('Source restricted')).not.toBeInTheDocument();
  expect(screen.getByText('publicly usable fact')).toHaveTextContent('1 publicly usable fact');
});

// Chromium covers real Escape, modal focus and the top layer in e2e/facts.spec.ts.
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
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

it('shows loading then the empty ledger and its Add fact action', async () => {
  let finish: (response: Response) => void = () => {
    throw new Error('The facts request did not start');
  };
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  renderLedger(() => pending);
  expect(screen.getByText('Loading facts…')).toHaveAttribute('role', 'status');
  finish(list());
  expect(await screen.findByRole('heading', { name: 'No facts yet' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add fact' })).toBeEnabled();
  expect(screen.getByText('publicly usable facts')).toHaveTextContent('0 publicly usable facts');
});

it('shows a load error and recovers on retry', async () => {
  let calls = 0;
  const { user } = renderLedger(() =>
    ++calls === 1 ? apiError(500, 'SERVER_ERROR', 'Try again later.') : list(draft),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load facts.');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(draft.statement)).toBeInTheDocument();
});

it('shows provenance and inclusive UTC validity, and keeps the public count brand-wide when filtering', async () => {
  const today = new Date().toISOString().slice(0, 10);
  // eligible_now as the API sends it: false for expired, not-yet-valid and internal facts.
  const publicFact = {
    ...draft,
    status: 'confirmed',
    public_use: 'yes',
    eligible_now: true,
  } satisfies Fact;
  const { user } = renderLedger(() =>
    list(
      draft,
      { ...publicFact, id: '2', statement: 'Current fact', valid_from: today, valid_to: today },
      {
        ...publicFact,
        id: '3',
        statement: 'Expired fact',
        valid_to: '2000-01-01',
        eligible_now: false,
      },
      {
        ...publicFact,
        id: '4',
        statement: 'Future fact',
        valid_from: '9999-01-01',
        eligible_now: false,
      },
      {
        ...publicFact,
        id: '5',
        statement: 'Belief',
        type: 'claim_of_belief',
        support_level: 'documented',
      },
      {
        ...publicFact,
        id: '6',
        statement: 'Conditional fact',
        public_use: 'conditional',
        condition: 'During open days',
      },
      {
        ...publicFact,
        id: '7',
        statement: 'Private fact',
        public_use: 'internal',
        eligible_now: false,
      },
      { ...publicFact, id: '8', statement: 'Aspirational fact', support_level: 'aspirational' },
    ),
  );
  const region = await screen.findByRole('region', { name: 'Facts ledger' });
  expect(region).toHaveAttribute('tabindex', '0');
  expect(within(region).getAllByRole('columnheader')).toHaveLength(5);
  expect(screen.getByRole('row', { name: /expired fact/i })).toHaveTextContent('Expired');
  expect(screen.getByRole('row', { name: /future fact/i })).toHaveTextContent('Not yet valid');
  const belief = screen.getByRole('row', { name: /belief/i });
  expect(belief).toHaveTextContent('Aspirational');
  expect(belief).not.toHaveTextContent('Documented');
  expect(screen.getByRole('row', { name: /conditional fact/i })).toHaveTextContent(
    'During open days',
  );
  expect(screen.getByRole('row', { name: /current fact/i })).toHaveTextContent('User statement');
  const count = screen.getByText('publicly usable fact');
  expect(count).toHaveTextContent('1 publicly usable fact');
  await user.selectOptions(screen.getByLabelText('Filter by status'), 'unconfirmed');
  expect(screen.queryByText('Current fact')).not.toBeInTheDocument();
  expect(screen.getByText(draft.statement)).toBeInTheDocument();
  expect(count).toHaveTextContent('1 publicly usable fact');
});

it('clears a status filter with no matches', async () => {
  const { user } = renderLedger(() => list(draft));
  await screen.findByText(draft.statement);
  await user.selectOptions(screen.getByLabelText('Filter by status'), 'confirmed');
  expect(screen.getByRole('heading', { name: 'No matching facts' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Clear filter' }));
  expect(screen.getByText(draft.statement)).toBeInTheDocument();
});

it('adds an internal draft, validates dates and uses aspirational support for a belief', async () => {
  const write = vi.fn<(body: unknown) => void>();
  let exists = false;
  const created = {
    ...draft,
    type: 'claim_of_belief',
    support_level: 'aspirational',
    valid_from: '2026-11-24',
    valid_to: '2026-11-24',
  } satisfies Fact;
  const { user } = renderLedger(async (request) => {
    if (request.method === 'GET') return exists ? list(created) : list();
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe(listPath);
    write(await request.json());
    exists = true;
    return Response.json(created, { status: 201 });
  });
  await screen.findByText('No facts yet');
  await user.click(screen.getByRole('button', { name: 'Add fact' }));
  const form = dialog('Add fact');
  expect(form.getByText('New facts start unconfirmed and internal only.')).toBeInTheDocument();
  expect(form.queryByLabelText('Public use')).not.toBeInTheDocument();
  expect(form.queryByRole('option', { name: 'Price' })).not.toBeInTheDocument();
  await user.click(form.getByRole('button', { name: 'Add fact' }));
  expect(form.getByRole('alert')).toHaveTextContent('Enter a fact statement.');
  await user.type(form.getByLabelText('Statement'), draft.statement);
  await user.selectOptions(form.getByLabelText('Support level'), 'documented');
  await user.selectOptions(form.getByLabelText('Type'), 'claim_of_belief');
  expect(form.getByLabelText('Support level')).toBeDisabled();
  expect(form.getByLabelText('Support level')).toHaveValue('aspirational');
  fireEvent.change(form.getByLabelText('Valid from (optional)'), {
    target: { value: '2026-11-24' },
  });
  const until = form.getByLabelText('Valid until (optional)');
  fireEvent.change(until, { target: { value: '2026-11-23' } });
  await user.click(form.getByRole('button', { name: 'Add fact' }));
  expect(form.getByRole('alert')).toHaveTextContent('Valid until must be on or after valid from.');
  expect(until).toHaveFocus();
  expect(write).not.toHaveBeenCalled();
  fireEvent.change(until, { target: { value: '2026-11-24' } });
  await user.click(form.getByRole('button', { name: 'Add fact' }));
  const row = await screen.findByRole('row', { name: /front desk/ });
  expect(row).toHaveTextContent('Unconfirmed');
  expect(row).toHaveTextContent('Internal only');
  expect(write).toHaveBeenCalledExactlyOnceWith({
    statement: draft.statement,
    type: 'claim_of_belief',
    support_level: 'aspirational',
    valid_from: '2026-11-24',
    valid_to: '2026-11-24',
  });
  await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
});

it.each([
  ['yes', 'Yes, publicly'],
  ['internal', 'Internal only'],
  ['conditional', 'Only with a condition'],
] as const)('confirms using the explicitly selected public-use value %s', async (choice, label) => {
  const write = vi.fn<(method: string, body: unknown) => void>();
  let fact: Fact = draft;
  const condition = choice === 'conditional' ? 'Use only for open-day posts.' : null;
  const { user } = renderLedger(async (request) => {
    if (request.method === 'GET') return list(fact);
    write(request.method, await request.json());
    if (request.method === 'PUT') {
      expect(new URL(request.url).pathname).toBe(`${listPath}/${draft.id}`);
      fact = { ...fact, public_use: choice, condition, revision: fact.revision + 1 };
      return Response.json(fact);
    }
    expect(new URL(request.url).pathname).toBe(`${listPath}/${draft.id}/confirm`);
    fact = { ...fact, status: 'confirmed', revision: fact.revision + 1 };
    return Response.json(fact);
  });
  await user.click(await screen.findByRole('button', { name: 'Confirm' }));
  const form = dialog('Confirm fact');
  const use = form.getByLabelText('Public use');
  expect(use).toHaveValue('');
  await user.click(form.getByRole('button', { name: 'Confirm' }));
  expect(form.getByRole('alert')).toHaveTextContent('Choose how this fact may be used publicly.');
  expect(write).not.toHaveBeenCalled();
  await user.selectOptions(use, choice);
  if (condition) {
    const conditionInput = form.getByLabelText('Condition for public use');
    await user.type(conditionInput, '   ');
    await user.click(form.getByRole('button', { name: 'Confirm' }));
    expect(form.getByRole('alert')).toHaveTextContent('Enter a condition for public use.');
    expect(conditionInput).toHaveFocus();
    expect(write).not.toHaveBeenCalled();
    await user.clear(conditionInput);
    await user.type(conditionInput, condition);
  } else expect(form.queryByLabelText('Condition for public use')).not.toBeInTheDocument();
  await user.click(form.getByRole('button', { name: 'Confirm' }));
  await screen.findByText('Fact confirmed.');
  const row = screen.getByRole('row', { name: /front desk/ });
  expect(row).toHaveTextContent(label);
  expect(row).toHaveTextContent('Confirmed');
  expect(within(row).queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
  // A changed public use is saved first, then that revision is confirmed.
  if (choice === draft.public_use)
    expect(write.mock.calls).toEqual([['POST', { expected_revision: 1 }]]);
  else
    expect(write.mock.calls).toEqual([
      [
        'PUT',
        {
          expected_revision: 1,
          statement: draft.statement,
          type: draft.type,
          valid_from: null,
          valid_to: null,
          public_use: choice,
          condition,
        },
      ],
      ['POST', { expected_revision: 2 }],
    ]);
});

it('keeps edits on a revision conflict and reloads before saving with the latest revision', async () => {
  const write = vi.fn<(body: unknown) => void>();
  const latest = { ...draft, statement: 'The front desk opens at 7 am.', revision: 2 };
  let fact = draft;
  const { user } = renderLedger(async (request) => {
    if (request.method === 'GET') return list(fact);
    expect(request.method).toBe('PUT');
    expect(new URL(request.url).pathname).toBe(`${listPath}/${draft.id}`);
    write(await request.json());
    if (write.mock.calls.length === 1) {
      fact = latest;
      return apiError(409, 'REVISION_CONFLICT', 'The fact has changed.');
    }
    fact = { ...latest, public_use: 'yes', revision: 3 };
    return Response.json(fact);
  });
  await user.click(await screen.findByRole('button', { name: 'Edit' }));
  const form = dialog('Edit fact');
  await user.type(form.getByLabelText('Statement'), ' Check holidays.');
  await user.selectOptions(form.getByLabelText('Public use'), 'conditional');
  await user.click(form.getByRole('button', { name: 'Save changes' }));
  expect(form.getByRole('alert')).toHaveTextContent('Enter a condition for public use.');
  const condition = form.getByLabelText('Condition for public use');
  await user.type(condition, 'Except on holidays');
  await user.click(form.getByRole('button', { name: 'Save changes' }));
  expect(await form.findByRole('alert')).toHaveTextContent(
    'This fact changed since you opened it.',
  );
  expect(form.getByRole('button', { name: 'Reload fact' })).toHaveFocus();
  expect(form.getByLabelText('Statement')).toHaveValue(`${draft.statement} Check holidays.`);
  expect(form.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  expect(write).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      expected_revision: 1,
      public_use: 'conditional',
      condition: 'Except on holidays',
    }),
  );
  await user.click(form.getByRole('button', { name: 'Reload fact' }));
  await waitFor(() => expect(form.getByLabelText('Statement')).toHaveValue(latest.statement));
  await user.selectOptions(form.getByLabelText('Public use'), 'yes');
  await user.click(form.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Fact saved.');
  expect(screen.getByRole('row', { name: /7 am/ })).toHaveTextContent('Yes, publicly');
  expect(write).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      expected_revision: 2,
      public_use: 'yes',
      condition: null,
    }),
  );
});

it('protects unsaved changes from dialog dismissal and navigation', async () => {
  const { user, router } = renderLedger(() => list());
  await screen.findByText('No facts yet');
  const opener = screen.getByRole('button', { name: 'Add fact' });
  await user.click(opener);
  const form = dialog('Add fact');
  await user.type(form.getByLabelText('Statement'), 'An unsaved fact');
  await user.click(form.getByRole('button', { name: 'Close' }));
  await user.click(
    dialog('Discard unsaved changes?').getByRole('button', { name: 'Keep editing' }),
  );
  expect(form.getByLabelText('Statement')).toHaveValue('An unsaved fact');
  await user.click(form.getByRole('button', { name: 'Cancel' }));
  await user.click(
    dialog('Discard unsaved changes?').getByRole('button', { name: 'Discard changes' }),
  );
  expect(opener).toHaveFocus();
  await user.click(opener);
  await user.type(dialog('Add fact').getByLabelText('Statement'), 'A second unsaved fact');
  await act(() => router.navigate('/elsewhere'));
  expect(router.state.location.pathname).toBe('/');
  await user.click(
    dialog('Discard unsaved changes?').getByRole('button', { name: 'Discard changes' }),
  );
  expect(await screen.findByRole('heading', { name: 'Other screen' })).toBeInTheDocument();
});

describe('retire and restore', () => {
  const confirmed = {
    ...draft,
    id: '019a8f00-0000-7000-8000-000000000003',
    statement: 'Members get a free guest pass each month.',
    status: 'confirmed',
    public_use: 'yes',
    revision: 3,
    eligible_now: true,
  } satisfies Fact;
  const retired = {
    ...confirmed,
    id: '019a8f00-0000-7000-8000-000000000004',
    statement: 'The pool is open until midnight.',
    status: 'retired',
    revision: 5,
    eligible_now: false,
  } satisfies Fact;
  const staleMessage =
    'This fact changed since the ledger loaded. The ledger is now up to date: review it and try again.';

  function rowFor(fact: Fact) {
    return within(screen.getByRole('row', { name: new RegExp(fact.statement) }));
  }

  function buttonsIn(fact: Fact) {
    return rowFor(fact)
      .getAllByRole('button')
      .map((button) => button.textContent);
  }

  it('offers Retire on active facts and only Restore on retired ones, which never count as public', async () => {
    renderLedger(() => list(draft, confirmed, retired));
    await screen.findByText(retired.statement);
    expect(buttonsIn(draft)).toEqual(['Edit', 'Confirm', 'Retire']);
    expect(buttonsIn(confirmed)).toEqual(['Edit', 'Retire']);
    expect(buttonsIn(retired)).toEqual(['Restore']);
    expect(rowFor(retired).getByText('Retired')).toBeVisible();
    expect(screen.getByRole('row', { name: new RegExp(retired.statement) })).toHaveAttribute(
      'data-status',
      'retired',
    );
    expect(screen.getByText('publicly usable fact')).toHaveTextContent('1 publicly usable fact');
  });

  it('asks before retiring, keeps the fact on cancel, then retires with the expected revision', async () => {
    const write = vi.fn<(path: string, body: unknown) => void>();
    let fact: Fact = confirmed;
    const { user } = renderLedger(async (request) => {
      if (request.method === 'GET') return list(fact);
      write(new URL(request.url).pathname, await request.json());
      fact = { ...fact, status: 'retired', revision: 4, eligible_now: false };
      return Response.json(fact);
    });
    const retire = await screen.findByRole('button', { name: 'Retire' });
    await user.click(retire);
    const ask = dialog('Retire this fact?');
    expect(ask.getByText(confirmed.statement)).toBeVisible();
    expect(ask.getByText(/can’t be used in posts, edited or confirmed/)).toBeVisible();
    expect(ask.getByText(/comes back unconfirmed/)).toBeVisible();
    await user.click(ask.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Retire this fact?' })).not.toBeInTheDocument();
    expect(retire).toHaveFocus();
    expect(write).not.toHaveBeenCalled();

    await user.click(retire);
    await user.click(dialog('Retire this fact?').getByRole('button', { name: 'Retire fact' }));
    expect(await screen.findByText('Fact retired.')).toBeInTheDocument();
    expect(write).toHaveBeenCalledExactlyOnceWith(`${listPath}/${confirmed.id}/retire`, {
      expected_revision: 3,
    });
    expect(rowFor(confirmed).getByText('Retired')).toBeVisible();
    expect(buttonsIn(confirmed)).toEqual(['Restore']);
    expect(screen.getByText('publicly usable facts')).toHaveTextContent('0 publicly usable facts');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('restores a retired fact as unconfirmed', async () => {
    const write = vi.fn<(path: string, body: unknown) => void>();
    let fact: Fact = retired;
    const { user } = renderLedger(async (request) => {
      if (request.method === 'GET') return list(fact);
      write(new URL(request.url).pathname, await request.json());
      fact = { ...fact, status: 'unconfirmed', revision: 6 };
      return Response.json(fact);
    });
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(
      await screen.findByText('Fact restored. It stays unconfirmed until you confirm it again.'),
    ).toBeInTheDocument();
    expect(write).toHaveBeenCalledExactlyOnceWith(`${listPath}/${retired.id}/restore`, {
      expected_revision: 5,
    });
    expect(rowFor(retired).getByText('Unconfirmed')).toBeVisible();
    expect(buttonsIn(retired)).toEqual(['Edit', 'Confirm', 'Retire']);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('refreshes the ledger and says so when retiring a fact that changed', async () => {
    const changed = { ...confirmed, statement: 'Members get two guest passes.', revision: 4 };
    let fact: Fact = confirmed;
    let gets = 0;
    const { user } = renderLedger((request) => {
      if (request.method === 'GET') {
        gets += 1;
        return list(fact);
      }
      fact = changed;
      return apiError(409, 'REVISION_CONFLICT', 'The fact has changed since it was loaded.');
    });
    await user.click(await screen.findByRole('button', { name: 'Retire' }));
    await user.click(dialog('Retire this fact?').getByRole('button', { name: 'Retire fact' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(staleMessage);
    expect(alert).toHaveFocus();
    expect(screen.queryByRole('dialog', { name: 'Retire this fact?' })).not.toBeInTheDocument();
    expect(await screen.findByText(changed.statement)).toBeInTheDocument();
    expect(gets).toBe(2);
    expect(rowFor(changed).getByText('Confirmed')).toBeVisible();
  });

  it('refreshes on a stale restore and shows other errors without changing the fact', async () => {
    let attempt = 0;
    const { user } = renderLedger((request) => {
      if (request.method === 'GET') return list(retired);
      attempt += 1;
      return attempt === 1
        ? apiError(409, 'REVISION_CONFLICT', 'The fact has changed since it was loaded.')
        : apiError(500, 'INTERNAL_SERVER_ERROR', 'Something went wrong.');
    });
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(staleMessage);
    await user.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Couldn’t restore this fact. Something went wrong.',
      ),
    );
    expect(rowFor(retired).getByText('Retired')).toBeVisible();
  });

  it('allows one restore at a time so each result is reported', async () => {
    const second = { ...retired, id: '019a8f00-0000-7000-8000-000000000005', statement: 'Sauna' };
    let finish: (response: Response) => void = () => {
      throw new Error('The restore did not start');
    };
    const { user } = renderLedger((request) =>
      request.method === 'GET'
        ? list(retired, second)
        : new Promise<Response>((resolve) => {
            finish = resolve;
          }),
    );
    await screen.findByText(second.statement);
    await user.click(rowFor(retired).getByRole('button', { name: 'Restore' }));
    expect(rowFor(retired).getByRole('button', { name: 'Restoring…' })).toBeDisabled();
    expect(rowFor(second).getByRole('button', { name: 'Restore' })).toBeDisabled();
    finish(apiError(500, 'INTERNAL_SERVER_ERROR', 'Something went wrong.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t restore this fact.');
    expect(rowFor(second).getByRole('button', { name: 'Restore' })).toBeEnabled();
  });

  it('says when the ledger could not be refreshed after a stale write', async () => {
    let gets = 0;
    const { user } = renderLedger((request) => {
      if (request.method === 'GET')
        return ++gets === 1 ? list(retired) : apiError(500, 'SERVER_ERROR', 'Down.');
      return apiError(409, 'REVISION_CONFLICT', 'The fact has changed since it was loaded.');
    });
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent(
        'This fact changed since the ledger loaded, and the ledger couldn’t be refreshed. Try again.',
      ),
    );
  });

  it.each(['Edit', 'Confirm'] as const)(
    'closes the %s dialog and says so when the fact was retired elsewhere',
    async (button) => {
      let fact: Fact = draft;
      const { user } = renderLedger((request) => {
        if (request.method === 'GET') return list(fact);
        fact = { ...draft, status: 'retired', revision: 2 };
        return apiError(409, 'FACT_RETIRED', "A retired fact can't be changed. Restore it first.");
      });
      await user.click(await screen.findByRole('button', { name: button }));
      const form = dialog(`${button} fact`);
      if (button === 'Edit') await user.type(form.getByLabelText('Statement'), ' Updated.');
      else await user.selectOptions(form.getByLabelText('Public use'), 'internal');
      await user.click(
        form.getByRole('button', { name: button === 'Edit' ? 'Save changes' : 'Confirm' }),
      );
      expect(
        await screen.findByText('This fact was retired elsewhere. Restore it to change it.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: `${button} fact` })).not.toBeInTheDocument();
      await waitFor(() => {
        expect(buttonsIn(draft)).toEqual(['Restore']);
      });
    },
  );

  it('shows a retire error in the dialog and keeps it open', async () => {
    const { user } = renderLedger((request) =>
      request.method === 'GET'
        ? list(draft)
        : apiError(500, 'INTERNAL_SERVER_ERROR', 'Something went wrong.'),
    );
    await user.click(await screen.findByRole('button', { name: 'Retire' }));
    const ask = dialog('Retire this fact?');
    await user.click(ask.getByRole('button', { name: 'Retire fact' }));
    expect(await ask.findByRole('alert')).toHaveTextContent(
      'Couldn’t retire this fact. Something went wrong.',
    );
    expect(ask.getByRole('button', { name: 'Retire fact' })).toBeEnabled();
    expect(rowFor(draft).getByText('Unconfirmed')).toBeVisible();
  });
});
