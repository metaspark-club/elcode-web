import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Fact } from '../../api/facts';
import type { StrategyField } from '../../api/strategy';
import { isRow } from './answerValue';
import { FieldControl, type FieldContext } from './FieldControl';
import { testQuestion } from './testCatalog';

const controls = testQuestion('X1').fields;
const context = {
  questionId: 'X1',
  referenceOptions: () => [
    { id: 'a', label: 'Owners' },
    { id: 'b', label: 'Teams' },
  ],
};
function setup(field: StrategyField, value?: unknown, options = context.referenceOptions()) {
  const changed = vi.fn();
  function Harness() {
    const [current, set] = useState(value);
    return (
      <FieldControl
        field={field}
        value={current}
        idPrefix="test"
        context={{ ...context, referenceOptions: () => options }}
        onChange={(next) => {
          changed(next);
          set(next);
        }}
      />
    );
  }
  render(<Harness />);
  return changed;
}
function control(key: string) {
  const field = controls.find((field) => field.key === key);
  if (!field) throw new Error(key);
  return field;
}

it('edits multiline text and links its character count', async () => {
  const changed = setup({
    key: 'text',
    label: 'Writing',
    required: true,
    kind: 'text',
    max_length: 200,
    multiline: true,
    format: 'plain',
  });
  await userEvent.type(screen.getByLabelText(/Writing/), 'Hello');
  expect(changed).toHaveBeenLastCalledWith('Hello');
  expect(screen.getByText('5 / 200')).toHaveAttribute(
    'id',
    screen.getByLabelText(/Writing/).getAttribute('aria-describedby'),
  );
});
it('edits hex text and displays a decorative swatch', async () => {
  const changed = setup(control('colour'));
  await userEvent.type(screen.getByLabelText('Colour'), '#123456');
  expect(changed).toHaveBeenLastCalledWith('#123456');
  expect(
    screen.getByLabelText('Colour').parentElement?.querySelector('[aria-hidden="true"]'),
  ).toHaveStyle({ backgroundColor: '#123456' });
});
it('uses null for Not decided yet', async () => {
  const changed = setup(control('choice'), 'yes');
  await userEvent.selectOptions(screen.getByLabelText('Policy'), '');
  expect(changed).toHaveBeenLastCalledWith(null);
});
it('keeps multi-choice selections in catalog order', async () => {
  const changed = setup(control('multi'), []);
  await userEvent.click(screen.getByLabelText('Beta'));
  await userEvent.click(screen.getByLabelText('Alpha'));
  expect(changed).toHaveBeenLastCalledWith(['a', 'b']);
});
it('shows an unset tone dial and then its value', () => {
  const group = control('tone');
  if (group.kind !== 'group') throw new Error('Expected group');
  const changed = setup(
    group.fields[0] ??
      (() => {
        throw new Error('Missing dial');
      })(),
  );
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Not set');
  fireEvent.change(screen.getByRole('slider'), { target: { value: '70' } });
  expect(changed).toHaveBeenLastCalledWith(70);
  expect(screen.getByText('70')).toBeInTheDocument();
});
it('records the midpoint when an unset tone dial is clicked there', () => {
  const group = control('tone');
  if (group.kind !== 'group' || !group.fields[0]) throw new Error('Expected a dial');
  const changed = setup(group.fields[0]);
  fireEvent.pointerUp(screen.getByRole('slider'));
  expect(changed).toHaveBeenLastCalledWith(50);
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '50');
});
it('shows a removed single reference as Removed entry, not Not chosen', () => {
  setup(control('single'), 'gone');
  expect(screen.getByLabelText('Audience')).toHaveDisplayValue('Removed entry');
});
it('edits a number and clears it to null', async () => {
  const changed = setup(control('number'), 2);
  await userEvent.clear(screen.getByLabelText('Target'));
  expect(changed).toHaveBeenLastCalledWith(null);
});
it('edits a native date', () => {
  const changed = setup(control('date'));
  fireEvent.change(screen.getByLabelText('By'), { target: { value: '2026-11-23' } });
  expect(changed).toHaveBeenLastCalledWith('2026-11-23');
});
it('adds, edits and removes text-list items and respects the maximum', async () => {
  const changed = setup(control('words'), []);
  await userEvent.type(screen.getByRole('textbox'), 'Calm');
  await userEvent.click(screen.getByRole('button', { name: 'Add to Mood words' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add to Mood words' }));
  expect(screen.getByRole('button', { name: 'Add to Mood words' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Remove Mood words 2' }));
  expect(changed).toHaveBeenLastCalledWith(['Calm', '']);
  expect(screen.getByText('At least 3. Up to 3.')).toBeInTheDocument();
});
it('adds and removes rows while preserving ids and enforcing the maximum', async () => {
  const list = testQuestion('3.1').fields[0];
  if (list?.kind !== 'list') throw new Error('Expected list');
  const changed = setup({ ...list, max_items: 1 }, []);
  await userEvent.click(screen.getByRole('button', { name: 'Add to Audience groups' }));
  const added: unknown = changed.mock.lastCall?.[0];
  if (!Array.isArray(added) || !isRow(added[0])) throw new Error('Expected a new row');
  const rowId = added[0].id;
  expect(rowId).toMatch(/^[0-9a-f-]{36}$/);
  expect(changed).toHaveBeenLastCalledWith([{ id: rowId }]);
  expect(screen.getByRole('button', { name: 'Add to Audience groups' })).toBeDisabled();
  await waitFor(() => expect(screen.getByLabelText(/Description/)).toHaveFocus());
  await userEvent.type(screen.getByLabelText(/Name/), 'Owners');
  expect(changed).toHaveBeenLastCalledWith([{ id: rowId, name: 'Owners' }]);
  await userEvent.click(screen.getByRole('button', { name: 'Remove Audience groups 1' }));
  expect(changed).toHaveBeenLastCalledWith([]);
});
it('edits a group child', () => {
  const changed = setup(control('tone'), {});
  fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
  expect(changed).toHaveBeenLastCalledWith({ humor: 20 });
});
it('edits single and multiple references and retains removed ids', async () => {
  const changed = setup(control('single'));
  await userEvent.selectOptions(screen.getByLabelText('Audience'), 'a');
  expect(changed).toHaveBeenLastCalledWith('a');
});
it('edits multiple references without dropping unavailable selections', async () => {
  const changed = setup(control('multiple'), ['removed']);
  await userEvent.click(screen.getByLabelText('Owners'));
  expect(changed).toHaveBeenLastCalledWith(['removed', 'a']);
});
it('explains references with no options', () => {
  setup(control('single'), null, []);
  expect(screen.getByText('Add entries to question 3.1 first.')).toBeInTheDocument();
});
it('explains the unavailable asset value', () => {
  const changed = setup(control('asset'));
  expect(screen.getByText(/later release/)).toBeInTheDocument();
  expect(changed).not.toHaveBeenCalled();
});

describe('fact picker', () => {
  const fact = (patch: Partial<Fact>): Fact => ({
    id: 'f-confirmed',
    brand_id: 'brand',
    statement: 'Trusted by 120 studios.',
    type: 'number',
    source: 'user_statement',
    evidence_id: null,
    needs_recheck: false,
    status: 'confirmed',
    public_use: 'yes',
    condition: null,
    valid_from: null,
    valid_to: null,
    support_level: 'stated',
    linked_fields: [],
    revision: 2,
    created_at: '2026-11-24T00:00:00Z',
    updated_at: '2026-11-24T00:00:00Z',
    eligible_now: true,
    in_conflict: false,
    ...patch,
  });
  const confirmed = fact({});
  const internal = fact({
    id: 'f-internal',
    statement: 'Members train twice a week.',
    public_use: 'internal',
    eligible_now: false,
  });
  const retired = fact({ id: 'f-retired', statement: 'Open since 2019.', status: 'retired' });
  const proof: StrategyField = {
    key: 's4.rtb',
    label: 'Evidence',
    required: true,
    kind: 'list',
    min_items: 0,
    max_items: 10,
    count: 'complete_rows',
    fields: [
      {
        key: 'statement',
        label: 'Statement',
        required: true,
        kind: 'text',
        max_length: 200,
        multiline: false,
        format: 'plain',
      },
      { key: 'fact_id', label: 'Fact', required: true, kind: 'fact' },
    ],
  };
  function renderFacts(
    field: StrategyField,
    value: unknown,
    facts: Partial<NonNullable<FieldContext['facts']>>,
  ) {
    const changed = vi.fn();
    const retry = vi.fn();
    function Harness() {
      const [current, set] = useState(value);
      return (
        <MemoryRouter>
          <FieldControl
            field={field}
            value={current}
            idPrefix="test"
            context={{
              ...context,
              facts: { data: undefined, error: null, retry, ledger: '/facts', ...facts },
            }}
            onChange={(next) => {
              changed(next);
              set(next);
            }}
          />
        </MemoryRouter>
      );
    }
    render(<Harness />);
    return { changed, retry };
  }

  it('offers confirmed facts with their public use and saves the picked id', async () => {
    const { changed } = renderFacts(control('fact'), null, {
      data: [confirmed, internal, retired],
    });
    const select = screen.getByRole('combobox', { name: 'Proof' });
    expect(
      Array.from(select.querySelectorAll('option')).map((option) => option.textContent),
    ).toEqual([
      'Not chosen',
      'Trusted by 120 studios. · Yes, publicly',
      'Members train twice a week. · Internal only',
    ]);
    await userEvent.selectOptions(select, 'f-confirmed');
    expect(changed).toHaveBeenLastCalledWith('f-confirmed');
    await userEvent.selectOptions(select, '');
    expect(changed).toHaveBeenLastCalledWith(null);
  });
  it('notes when the picked fact can’t appear in posts, linked to the picker', () => {
    renderFacts(control('fact'), 'f-internal', { data: [confirmed, internal] });
    const note = screen.getByText(/Internal only\. The proof stays/);
    expect(screen.getByRole('combobox', { name: 'Proof' })).toHaveAttribute(
      'aria-describedby',
      note.id,
    );
  });
  it('keeps a retired link as the current choice and points to Evidence & facts', () => {
    renderFacts(control('fact'), 'f-retired', { data: [confirmed, retired] });
    expect(screen.getByRole('combobox', { name: 'Proof' })).toHaveDisplayValue(
      'Open since 2019. · Retired',
    );
    expect(screen.getByText(/retired, so publishing is blocked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Evidence & facts' })).toHaveAttribute(
      'href',
      '/facts',
    );
  });
  it('explains when there are no confirmed facts yet', () => {
    renderFacts(control('fact'), null, { data: [retired] });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText(/No confirmed facts yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Evidence & facts' })).toBeInTheDocument();
  });
  it('shows loading, then an error with a retry', async () => {
    renderFacts(control('fact'), null, {});
    expect(screen.getByRole('status')).toHaveTextContent('Loading facts…');
    cleanup();
    const { retry } = renderFacts(control('fact'), null, { error: 'Network down' });
    expect(screen.getByText(/Couldn’t load facts: Network down/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
  it('fills an empty proof statement from the picked fact, and keeps typed text', async () => {
    const { changed } = renderFacts(proof, [{ id: 'r1' }, { id: 'r2', statement: 'Mine' }], {
      data: [confirmed],
    });
    const [first, second] = screen.getAllByRole('combobox', { name: /Fact/ });
    if (!first || !second) throw new Error('Expected two fact pickers');
    await userEvent.selectOptions(first, 'f-confirmed');
    expect(changed).toHaveBeenLastCalledWith([
      { id: 'r1', fact_id: 'f-confirmed', statement: 'Trusted by 120 studios.' },
      { id: 'r2', statement: 'Mine' },
    ]);
    await userEvent.selectOptions(second, 'f-confirmed');
    expect(changed).toHaveBeenLastCalledWith([
      { id: 'r1', fact_id: 'f-confirmed', statement: 'Trusted by 120 studios.' },
      { id: 'r2', statement: 'Mine', fact_id: 'f-confirmed' },
    ]);
  });
  it('replaces the filled statement when another fact is picked', async () => {
    const { changed } = renderFacts(proof, [{ id: 'r1' }], { data: [confirmed, internal] });
    const picker = screen.getByRole('combobox', { name: /Fact/ });
    await userEvent.selectOptions(picker, 'f-confirmed');
    await userEvent.selectOptions(picker, 'f-internal');
    expect(changed).toHaveBeenLastCalledWith([
      { id: 'r1', fact_id: 'f-internal', statement: 'Members train twice a week.' },
    ]);
  });
  it('keeps the picker when a refetch fails after the facts loaded', () => {
    renderFacts(control('fact'), 'f-confirmed', { data: [confirmed], error: 'Network down' });
    expect(screen.getByRole('combobox', { name: 'Proof' })).toHaveValue('f-confirmed');
    expect(screen.getByText(/Couldn’t refresh facts: Network down/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
  it('says facts can’t be picked where no facts are provided', () => {
    setup(control('fact'));
    expect(screen.getByText(/Pick this fact in Brand strategy/)).toBeInTheDocument();
  });
});
