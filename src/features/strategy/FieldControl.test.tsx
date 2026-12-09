import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { SourceFile } from '../../api/assets';
import type { AssetContext } from './AssetPicker';
import type { Fact } from '../../api/facts';
import type { StrategyField } from '../../api/strategy';
import { isRow } from './answerValue';
import { FieldControl, type FieldContext } from './FieldControl';
import { testQuestion } from '../../test/testCatalog';
import { WorkspaceTimeZone } from '../../test/workspaceTimeZone';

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
  render(<Harness />, { wrapper: WorkspaceTimeZone });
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
describe('asset picker', () => {
  const logo: SourceFile = {
    id: 'logo',
    brand_id: 'brand',
    kind: 'photo',
    name: 'Logo.png',
    archived: false,
    current_revision: 2,
    created_at: '2026-11-28T00:00:00Z',
    updated_at: '2026-11-28T00:00:00Z',
  };
  const font: SourceFile = { ...logo, id: 'font', kind: 'font', name: 'Brand.ttf' };
  beforeAll(() =>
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
    }),
  );
  afterEach(() => vi.unstubAllGlobals());
  function renderAssets(
    value = '',
    patch: Partial<AssetContext> = {},
    accepts: 'image' | 'font' = 'image',
    handle?: (request: Request) => Promise<Response>,
  ) {
    const changed = vi.fn();
    const retry = vi.fn();
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      if (!(input instanceof Request)) throw new Error('Expected request');
      return handle
        ? handle(input)
        : Response.json({ download_url: 'https://storage.test/logo.png', expires_in: 300 });
    });
    function Harness() {
      const [current, set] = useState(value);
      return (
        <ApiProvider client={createApiClient('http://api.test', fetcher)}>
          <MemoryRouter>
            <FieldControl
              field={{ key: 'asset', label: 'Logo file', required: false, kind: 'asset', accepts }}
              value={current}
              idPrefix="test"
              context={{
                ...context,
                assets: {
                  brandId: 'brand',
                  current: [logo, font],
                  archived: [],
                  error: null,
                  retry,
                  libraryPath: (id, archived) =>
                    `/library?asset=${id}&archived=${String(archived)}`,
                  ...patch,
                },
              }}
              onChange={(next) => {
                changed(next);
                set(typeof next === 'string' ? next : '');
              }}
            />
          </MemoryRouter>
        </ApiProvider>
      );
    }
    render(<Harness />, { wrapper: WorkspaceTimeZone });
    return { changed, retry, fetcher };
  }
  it('lists the brand’s logos and saves the picked id', async () => {
    const { changed } = renderAssets();
    expect(screen.queryByRole('option', { name: font.name })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Logo file'), 'logo');
    expect(changed).toHaveBeenLastCalledWith('logo');
    await userEvent.selectOptions(screen.getByLabelText('Logo file'), '');
    expect(changed).toHaveBeenLastCalledWith(null);
  });
  it('shows a thumbnail of the chosen logo', async () => {
    const { fetcher } = renderAssets('logo');
    fireEvent.load(await screen.findByAltText(logo.name));
    expect(screen.getByRole('img', { name: logo.name })).toBeVisible();
    expect(fetcher).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'http://api.test/brands/brand/files/logo/revisions/2/download',
      }),
      undefined,
    );
  });
  it('shows the file tile for a chosen font file', () => {
    const { fetcher } = renderAssets('font', {}, 'font');
    expect(screen.getByText('TTF')).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('keeps an archived logo with its note and a link to the Asset library', () => {
    renderAssets('logo', { current: [], archived: [{ ...logo, archived: true }] });
    const select = screen.getByLabelText('Logo file');
    expect(select).toHaveDisplayValue('Logo.png · Archived');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription(/This file is archived/);
    expect(screen.getByRole('link', { name: 'Open in Asset library' })).toHaveAttribute(
      'href',
      '/library?asset=logo&archived=true',
    );
  });
  it('treats a linked file of the wrong kind as not in the library', () => {
    renderAssets('font');
    const select = screen.getByLabelText('Logo file');
    expect(select).toHaveDisplayValue('File not in the library');
    expect(select).toHaveAccessibleDescription(/no longer in the library/);
    expect(screen.queryByText('TTF')).not.toBeInTheDocument();
  });
  it('shows loading, then an error with a retry', async () => {
    renderAssets('', { current: undefined });
    expect(screen.getByRole('status')).toHaveTextContent('Loading files…');
    cleanup();
    const { retry } = renderAssets('', { current: undefined, error: 'Offline' });
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load files: Offline');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it('explains when there are no files of the kind yet', () => {
    renderAssets('', { current: [font] });
    expect(screen.getByText('No logo files yet. Upload a PNG or JPEG logo.')).toBeVisible();
  });
  it('says files can’t be picked where no files are provided', () => {
    setup(control('asset'));
    expect(screen.getByText('Link this file in Brand strategy, section 6.')).toBeVisible();
  });
  it('uploads a logo in place and selects it', async () => {
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('isSecureContext', true);
    const storage = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', storage);
    const { changed, fetcher } = renderAssets('', {}, 'image', async (request) => {
      if (request.url.endsWith('/files')) {
        expect(await request.json()).toMatchObject({ kind: 'photo', name: 'new.png' });
        return Response.json(
          {
            file: { ...logo, id: 'new' },
            revision: { revision: 1 },
            upload_url: 'https://storage.test/new',
            expires_in: 300,
          },
          { status: 201 },
        );
      }
      return Response.json({ revision: 1, processing_state: 'stored' });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Upload a logo' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Upload a logo' }));
    await userEvent.upload(
      dialog.getByLabelText('Choose files'),
      new File(['photo'], 'new.png', { type: 'image/png' }),
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Upload' }));
    await waitFor(() => {
      expect(changed).toHaveBeenLastCalledWith('new');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Logo file')).toHaveFocus());
    expect(storage).toHaveBeenCalledWith(
      'https://storage.test/new',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(fetcher).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'http://api.test/brands/brand/files/new/revisions/1/complete',
      }),
      undefined,
    );
  });
  it('the upload dialog takes one file of the field’s kind and has no notes', async () => {
    renderAssets('', {}, 'font');
    const button = screen.getByRole('button', { name: 'Upload a font file' });
    await userEvent.click(button);
    const dialog = within(screen.getByRole('dialog', { name: 'Upload a font file' }));
    expect(dialog.getByLabelText('Choose files')).not.toHaveAttribute('multiple');
    expect(dialog.getByLabelText('Choose files')).toHaveAttribute(
      'accept',
      '.ttf,.otf,.woff,.woff2',
    );
    expect(dialog.queryByLabelText('Material type')).not.toBeInTheDocument();
    expect(dialog.queryByText('Paste a note')).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(button).toHaveFocus());
  });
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
    render(<Harness />, { wrapper: WorkspaceTimeZone });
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
