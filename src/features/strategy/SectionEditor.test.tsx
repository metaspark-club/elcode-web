import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { SourceFile } from '../../api/assets';
import type { SaveAnswerInput, StrategyAnswer } from '../../api/strategy';
import { appRoutes } from '../../app/router';
import {
  testBrand,
  testCatalog,
  untouched,
  testQuestion,
  testSection,
} from '../../test/testCatalog';

function setup(
  section = 'basics',
  failure: 400 | 409 | null = null,
  held = false,
  archived: SourceFile[] = [],
) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  let saved: StrategyAnswer = untouched('B1');
  const sent: Omit<SaveAnswerInput, 'questionId'>[] = [];
  const fileRequests: string[] = [];
  const client = createApiClient('http://api.test', async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected request');
    if (input.url.endsWith('/settings'))
      return Response.json({
        timezone: 'Europe/London',
        default_customer_action: 'message',
        revision: 1,
        updated_at: '2026-11-24T10:00:00Z',
      });
    if (new URL(input.url).pathname.endsWith('/files')) {
      fileRequests.push(input.url);
      return Response.json({
        files: new URL(input.url).searchParams.get('archived') === 'true' ? archived : [],
      });
    }
    if (input.method === 'PUT') {
      const raw: unknown = await input.json();
      if (
        typeof raw !== 'object' ||
        raw === null ||
        !('expected_revision' in raw) ||
        typeof raw.expected_revision !== 'number' ||
        !('decide_later' in raw) ||
        typeof raw.decide_later !== 'boolean' ||
        !('value' in raw) ||
        typeof raw.value !== 'object' ||
        raw.value === null
      )
        throw new Error('Invalid save body');
      const body = {
        expected_revision: raw.expected_revision,
        decide_later: raw.decide_later,
        value: Object.fromEntries(Object.entries(raw.value)),
      };
      sent.push(body);
      if (held) await gate;
      if (failure) {
        const status = failure;
        failure = null;
        return Response.json(
          {
            error: {
              code: status === 409 ? 'REVISION_CONFLICT' : 'BAD_REQUEST',
              message: 'Invalid answer',
              request_id: 'save',
            },
          },
          { status },
        );
      }
      saved = {
        question_id: input.url.split('/').at(-1) ?? '',
        revision: body.expected_revision + 1,
        value: body.value,
        state: body.decide_later ? 'decide_later' : 'answered',
        updated_at: '2026-11-23T00:00:00Z',
      };
      return Response.json(saved);
    }
    if (input.url.endsWith('/brands')) return Response.json({ brands: [testBrand] });
    if (input.url.endsWith('/questions')) return Response.json(testCatalog);
    if (input.url.endsWith('/suggestions')) return Response.json({ suggestions: [] });
    if (input.url.endsWith('/facts')) return Response.json({ facts: [] });
    if (input.url.endsWith('/analysis'))
      return Response.json({
        question_id: saved.question_id,
        answer_revision: saved.revision,
        analysis: null,
      });
    if (input.url.endsWith('/package'))
      return Response.json({
        sections: [],
        basics_complete: false,
        latest_version: null,
        draft_changed: true,
        can_publish: false,
        blockers: [],
      });
    if (input.url.endsWith('/versions')) return Response.json({ versions: [] });
    return Response.json({
      answers: [
        saved,
        ...testSection('s3').questions.map((q) =>
          q.id === 'X1' && archived.length
            ? {
                ...untouched(q.id),
                state: 'answered',
                revision: 1,
                value: { asset: archived[0]?.id },
              }
            : untouched(q.id),
        ),
      ],
    });
  });
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [`/b/el-os/brand-strategy/${section}`],
  });
  render(
    <ApiProvider client={client} queryClient={createQueryClient()}>
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return {
    sent,
    router,
    release,
    fileRequests,
    serverAnswer: () => {
      saved = {
        ...untouched('B1'),
        revision: 3,
        value: { 'p.name.display': 'Server' },
        state: 'answered',
      };
    },
  };
}
it('stops a save while a linked logo is archived, names the file and focuses its picker', async () => {
  const logo: SourceFile = {
    id: 'old-logo',
    brand_id: testBrand.id,
    kind: 'photo',
    name: 'Old logo.png',
    archived: true,
    current_revision: 1,
    created_at: '2026-11-28T00:00:00Z',
    updated_at: '2026-11-28T00:00:00Z',
  };
  const { sent } = setup('s3', null, false, [logo]);
  const block = within(await screen.findByRole('region', { name: 'Other controls' }));
  const picker = await block.findByLabelText('Logo');
  await userEvent.type(block.getByLabelText('Colour'), '#123456');
  for (const action of ['Save', 'Decide later']) {
    await userEvent.click(block.getByRole('button', { name: action }));
    expect(await block.findByRole('alert')).toHaveTextContent('“Old logo.png” is archived.');
    expect(picker).toHaveFocus();
    expect(sent).toHaveLength(0);
  }
});
it('loads current and archived files only for a section with asset fields', async () => {
  const { fileRequests, router } = setup();
  await basics();
  expect(fileRequests).toHaveLength(0);
  await router.navigate('/b/el-os/brand-strategy/s3');
  await screen.findByLabelText('Logo');
  expect(fileRequests.map((url) => new URL(url).searchParams.get('archived')).sort()).toEqual([
    'false',
    'true',
  ]);
});
afterEach(() => vi.unstubAllGlobals());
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
async function basics() {
  return within(await screen.findByRole('region', { name: testQuestion('B1').prompt }));
}
it('brand basics has no review button', async () => {
  setup();
  await basics();
  expect(screen.queryByRole('button', { name: 'Mark section reviewed' })).not.toBeInTheDocument();
});
it('renders section questions and keeps Brand strategy current in navigation', async () => {
  setup();
  await basics();
  expect(screen.getByRole('link', { name: 'Brand strategy', current: 'page' })).toBeInTheDocument();
  expect(document.title).toBe('Brand basics · Brand strategy · Brandloom');
});
it('shows Page not found for an unknown section', async () => {
  setup('missing');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  expect(document.title).toBe('Page not found · Brandloom');
});
it('disables Save until a change and saves the revision and cleaned value', async () => {
  const { sent } = setup();
  const block = await basics();
  expect(block.getByRole('button', { name: 'Save' })).toBeDisabled();
  await userEvent.type(screen.getByRole('textbox', { name: /Brand name/ }), 'Brand');
  expect(block.getByText('Unsaved changes')).toBeInTheDocument();
  await userEvent.click(block.getByRole('button', { name: 'Save' }));
  expect(await block.findByText('Saved')).toBeInTheDocument();
  expect(block.getByText('Answered')).toBeInTheDocument();
  expect(sent[0]).toEqual({
    expected_revision: 0,
    decide_later: false,
    value: { 'p.name.display': 'Brand', 'p.name.variants': [], 'p.name.glossary': [] },
  });
});
it('keeps text typed while a save is in flight', async () => {
  const { sent, release } = setup('basics', null, true);
  const block = await basics();
  const name = screen.getByRole('textbox', { name: /Brand name/ });
  await userEvent.type(name, 'Brand');
  await userEvent.click(block.getByRole('button', { name: 'Save' }));
  expect(await block.findByRole('button', { name: 'Saving…' })).toBeDisabled();
  await userEvent.type(name, ' Sport');
  release();
  expect(await block.findByText('Answered')).toBeInTheDocument();
  expect(name).toHaveValue('Brand Sport');
  expect(block.getByText('Unsaved changes')).toBeInTheDocument();
  expect(sent[0]?.value['p.name.display']).toBe('Brand');
});
it('defers without losing text and then answers now', async () => {
  const { sent } = setup();
  const block = await basics();
  await userEvent.type(screen.getByRole('textbox', { name: /Brand name/ }), 'Draft');
  await userEvent.click(block.getByRole('button', { name: 'Decide later' }));
  expect(await block.findByText('Left for later')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: /Brand name/ })).toHaveValue('Draft');
  await userEvent.click(block.getByRole('button', { name: 'Answer this now' }));
  expect(await block.findByText('Answered')).toBeInTheDocument();
  expect(sent.map((body) => body.decide_later)).toEqual([true, false]);
});
it.each(['Use the saved version', 'Keep my version'])(
  'recovers a stale save with %s',
  async (choice) => {
    const { sent, serverAnswer } = setup('basics', 409);
    const block = await basics();
    await userEvent.type(screen.getByRole('textbox', { name: /Brand name/ }), 'Mine');
    await userEvent.click(block.getByRole('button', { name: 'Save' }));
    expect(await block.findByRole('alert')).toHaveTextContent('Your text is still here.');
    expect(screen.getByRole('textbox', { name: /Brand name/ })).toHaveValue('Mine');
    serverAnswer();
    await userEvent.click(block.getByRole('button', { name: choice }));
    if (choice === 'Use the saved version')
      expect(await screen.findByDisplayValue('Server')).toBeInTheDocument();
    else {
      expect(await block.findByText('Saved')).toBeInTheDocument();
      expect(sent[1]).toMatchObject({ expected_revision: 3, value: { 'p.name.display': 'Mine' } });
    }
  },
);
it('shows an inline API validation error', async () => {
  setup('basics', 400);
  const block = await basics();
  await userEvent.type(screen.getByRole('textbox', { name: /Brand name/ }), 'Brand');
  await userEvent.click(block.getByRole('button', { name: 'Save' }));
  expect(await block.findByRole('alert')).toHaveTextContent('Couldn’t save: Invalid answer');
  await userEvent.type(screen.getByRole('textbox', { name: /Brand name/ }), ' Sport');
  expect(block.queryByRole('alert')).not.toBeInTheDocument();
});
it('blocks invalid hex colours and focuses the input', async () => {
  const { sent } = setup('s3');
  const colour = await screen.findByLabelText('Colour');
  await userEvent.type(colour, 'red');
  const block = within(screen.getByRole('region', { name: 'Other controls' }));
  await userEvent.click(block.getByRole('button', { name: 'Save' }));
  expect(block.getByRole('alert')).toHaveTextContent('Use a hex colour like #1A2B3C.');
  expect(colour).toHaveFocus();
  expect(sent).toHaveLength(0);
});
it('asks before leaving dirty questions, supports Stay and Leave, and guards closing the tab', async () => {
  const { router } = setup();
  await basics();
  await userEvent.type(screen.getByRole('textbox', { name: /Brand name/ }), 'Unsaved');
  const closing = new Event('beforeunload', { cancelable: true });
  fireEvent(window, closing);
  expect(closing.defaultPrevented).toBe(true);
  await userEvent.click(screen.getByRole('link', { name: 'Back to Brand strategy' }));
  const dialog = screen.getByRole('dialog', { name: 'Leave without saving?' });
  expect(dialog).toHaveTextContent('1 question');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
  expect(router.state.location.pathname.endsWith('/basics')).toBe(true);
  await userEvent.click(screen.getByRole('link', { name: 'Done editing' }));
  await userEvent.click(
    within(screen.getByRole('dialog', { name: 'Leave without saving?' })).getByRole('button', {
      name: 'Leave without saving',
    }),
  );
  // Brand strategy is a lazy route: the navigation commits once its code has loaded.
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/b/el-os/brand-strategy');
  });
});
