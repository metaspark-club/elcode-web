import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import type { SourceFile, SourceRevision } from '../../api/assets';
import { createApiClient } from '../../api/client';
import type { UsageDecision } from '../../api/sourceUsage';
import { CurrentBrandProvider } from '../../app/CurrentBrand';
import { trainingPhotoProposal } from '../../test/knowledgeFixtures';
import { IntelligenceScreen } from '../../app/IntelligenceScreen';
import { WorkspaceTimeZone } from '../../test/workspaceTimeZone';
import { queryKeys } from '../../api/queryKeys';

const stamp = '2026-11-24T00:00:00Z';
const brand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: stamp,
};
const brandPath = `/brands/${brand.id}`;
const doc: SourceFile = {
  id: '019a8f00-0000-7000-8000-000000000031',
  brand_id: brand.id,
  name: 'Voice guidelines.pdf',
  kind: 'document',
  current_revision: 1,
  archived: false,
  created_at: stamp,
  updated_at: stamp,
};
const photo: SourceFile = {
  ...doc,
  id: '019a8f00-0000-7000-8000-000000000032',
  name: 'Team training.jpg',
  kind: 'photo',
};

function decision(file: SourceFile, version: number): UsageDecision {
  return {
    brand_id: brand.id,
    file_id: file.id,
    source_revision: version,
    revision: 1,
    decision: 'reference_only',
    rights_confirmed: false,
    people_present: null,
    people_consent: null,
    reuse: null,
    avoid: null,
    created_at: stamp,
    updated_at: stamp,
  };
}

function detail(file: SourceFile) {
  const revisions = Array.from(
    { length: file.current_revision ?? 0 },
    (_, index): SourceRevision => ({
      id: `${file.id}-${String(index + 1)}`,
      file_id: file.id,
      revision: index + 1,
      original_filename: index ? `Updated ${file.name}` : file.name,
      mime_type: file.kind === 'photo' ? 'image/jpeg' : 'application/pdf',
      size_bytes: 50,
      sha256: 'a'.repeat(64),
      processing_state: 'stored',
      replacement_text: null,
      created_at: stamp,
      updated_at: stamp,
    }),
  );
  return Response.json({ file, revisions });
}

function problem(status: number, message: string, code = 'TEST_ERROR') {
  return Response.json({ error: { code, message, request_id: 'request-1' } }, { status });
}

function mockReview({
  firstFile = doc,
  aiPeoplePresent = null,
  queue,
  put,
  initial = '/',
}: {
  firstFile?: SourceFile;
  aiPeoplePresent?: boolean | null;
  queue?: () => Response | Promise<Response>;
  put?: (request: Request, version: number) => Response | Promise<Response>;
  initial?: string;
} = {}) {
  let file = firstFile;
  const recorded = new Map<number, UsageDecision>();
  const write = vi.fn(
    put ??
      ((_request, version) => {
        const saved = decision(file, version);
        recorded.set(version, saved);
        return Response.json(saved);
      }),
  );
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    const path = new URL(input.url).pathname;
    expect(path.startsWith(`${brandPath}/`)).toBe(true);
    const suffix = path.slice(brandPath.length);
    if (suffix === '/files') return Response.json({ files: [file] });
    if (suffix === '/facts') return Response.json({ facts: [] });
    if (suffix === '/review-queue/files') {
      if (queue) return queue();
      return Response.json({
        files:
          file.current_revision && !recorded.has(file.current_revision)
            ? [{ ...file, ai_people_present: aiPeoplePresent }]
            : [],
      });
    }
    if (suffix === `/files/${file.id}`) return detail(file);
    if (suffix.endsWith('/photo-description'))
      return Response.json({
        photo_description: aiPeoplePresent === null ? null : trainingPhotoProposal,
      });
    const match = suffix.match(new RegExp(`^/files/${file.id}/revisions/(\\d+)/usage$`));
    if (!match) throw new Error(`Unexpected mock request ${suffix}`);
    const version = Number(match[1]);
    return input.method === 'PUT'
      ? write(input, version)
      : Response.json({
          usage: recorded.get(version) ?? null,
          ai_people_present: aiPeoplePresent,
        });
  });
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <CurrentBrandProvider brand={brand}>
            <main>
              <IntelligenceScreen />
            </main>
          </CurrentBrandProvider>
        ),
      },
      { path: '/elsewhere', element: <h1>Other screen</h1> },
    ],
    { initialEntries: [initial] },
  );
  const user = userEvent.setup();
  const queryClient = createQueryClient();
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)} queryClient={queryClient}>
      <RouterProvider router={router} />
    </ApiProvider>,
    { wrapper: WorkspaceTimeZone },
  );
  return {
    user,
    router,
    queryClient,
    write,
    recorded,
    replace: () => {
      file = { ...file, current_revision: 2 };
    },
  };
}

async function openUsage(user: ReturnType<typeof userEvent.setup>, file = doc) {
  await user.click(await screen.findByRole('button', { name: `Review usage for ${file.name}` }));
  await screen.findByLabelText('Usage decision');
  return within(screen.getByRole('dialog', { name: `Review usage: ${file.name}` }));
}

// End-to-end coverage exercises the browser's native top layer and Escape behavior.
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

it('shows loading, a queue error, retry, and an empty queue that points to facts', async () => {
  let resolveFirst: (response: Response) => void = () => {
    throw new Error('Missing request');
  };
  const pending = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  const queue = vi
    .fn<() => Response | Promise<Response>>(() => Response.json({ files: [] }))
    .mockImplementationOnce(() => pending);
  const { user } = mockReview({ queue });
  expect(screen.getByText('Loading review queue…')).toHaveAttribute('role', 'status');
  resolveFirst(problem(500, 'Try again later.'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the review queue.');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'No files need usage review' })).toBeVisible();
  expect(screen.getByText('0 sources')).toHaveAttribute('role', 'status');
  expect(screen.getByText(/Facts have their own tab/)).toBeVisible();
});

it('requires a choice and confirmed rights before using a document in posts', async () => {
  const { user, write } = mockReview();
  const form = await openUsage(user);
  const save = form.getByRole('button', { name: 'Save usage decision' });
  const usage = form.getByLabelText('Usage decision');
  await user.click(save);
  expect(usage).toHaveFocus();
  expect(usage).toHaveAccessibleDescription('Choose how this file may be used.');
  await user.selectOptions(usage, 'use_in_posts');
  await user.click(save);
  expect(form.getByLabelText('Rights confirmed')).toHaveAccessibleDescription(
    /Confirm usage rights/,
  );
  expect(form.queryByLabelText('Are people present?')).toBeNull();
  expect(write).not.toHaveBeenCalled();
  await user.click(form.getByLabelText('Rights confirmed'));
  await user.click(save);
  await screen.findByRole('heading', { name: 'No files need usage review' });
  const request = write.mock.calls[0]?.[0];
  expect(await request?.json()).toEqual({
    expected_revision: null,
    decision: 'use_in_posts',
    rights_confirmed: true,
    people_present: null,
    people_consent: null,
    reuse: null,
    avoid: null,
  });
});

it('shows an AI proposal, explains the server consent block and saves an explicit no-people decision', async () => {
  const { user, write } = mockReview({
    firstFile: photo,
    aiPeoplePresent: true,
    put: async (request, version) => {
      const body: unknown = await request.clone().json();
      if (
        body &&
        typeof body === 'object' &&
        'people_present' in body &&
        body.people_present === false
      ) {
        return Response.json({ ...decision(photo, version), people_present: false });
      }
      return problem(409, 'Consent needed.', 'PEOPLE_CONSENT_REQUIRED');
    },
  });
  const form = await openUsage(user, photo);
  expect(await form.findByText(trainingPhotoProposal.description)).toBeVisible();
  expect(form.getByText('AI proposal')).toBeVisible();
  expect(form.getByText('Consent needed')).toBeVisible();
  const people = form.getByLabelText('Are people present?');
  expect(people).toHaveAccessibleDescription(/AI detected people/);
  expect(people).toHaveValue('');
  const consent = form.getByLabelText('Do we have permission to show them?');
  expect(consent).toHaveAccessibleDescription(/AI detected people/);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'use_in_posts');
  await user.click(form.getByLabelText('Rights confirmed'));
  const save = form.getByRole('button', { name: 'Save usage decision' });
  await user.click(save);
  expect(await form.findByRole('alert')).toHaveTextContent(
    'Confirm consent or record that no people are present',
  );
  expect(people).toHaveAccessibleDescription(/Confirm consent or record/);
  expect(form.queryByRole('button', { name: 'Reload latest details' })).toBeNull();
  await user.selectOptions(people, 'no');
  await user.click(save);
  expect(await screen.findByText('Usage decision saved.')).toBeVisible();
  expect(await write.mock.calls[1]?.[0].json()).toMatchObject({
    expected_revision: null,
    people_present: false,
    people_consent: null,
  });
});

it('marks the brand’s facts stale after a usage decision, since it changes their eligibility (D-31)', async () => {
  const { user, queryClient } = mockReview({ firstFile: photo });
  queryClient.setQueryData(queryKeys.facts(brand.id), []);
  const form = await openUsage(user, photo);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'reference_only');
  await user.selectOptions(form.getByLabelText('Are people present?'), 'no');
  await user.click(form.getByRole('button', { name: 'Save usage decision' }));
  expect(await screen.findByText('Usage decision saved.')).toBeVisible();
  expect(queryClient.getQueryState(queryKeys.facts(brand.id))?.isInvalidated).toBe(true);
});

it('requires people presence and affirmative consent for photo use in posts', async () => {
  const { user, write } = mockReview({ firstFile: photo });
  const form = await openUsage(user, photo);
  const save = form.getByRole('button', { name: 'Save usage decision' });
  const present = form.getByLabelText('Are people present?');
  await user.selectOptions(form.getByLabelText('Usage decision'), 'use_in_posts');
  await user.click(form.getByLabelText('Rights confirmed'));
  await user.click(save);
  expect(present).toHaveAccessibleDescription(/Indicate whether the photo shows people/);
  await user.selectOptions(present, 'yes');
  const consent = form.getByLabelText('Do we have permission to show them?');
  for (const choice of ['', 'no', 'unknown']) {
    if (choice) await user.selectOptions(consent, choice);
    await user.click(save);
    expect(consent).toHaveAccessibleDescription(/Confirm consent/);
  }
  expect(write).not.toHaveBeenCalled();
  await user.selectOptions(consent, 'yes');
  await user.click(save);
  await screen.findByRole('heading', { name: 'No files need usage review' });
  const request = write.mock.calls[0]?.[0];
  expect(await request?.json()).toMatchObject({ people_present: true, people_consent: 'yes' });
});

it('clears hidden consent if a photo has no people', async () => {
  const { user, write } = mockReview({ firstFile: photo });
  const form = await openUsage(user, photo);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'use_in_posts');
  await user.click(form.getByLabelText('Rights confirmed'));
  const present = form.getByLabelText('Are people present?');
  await user.selectOptions(present, 'yes');
  await user.selectOptions(form.getByLabelText('Do we have permission to show them?'), 'unknown');
  await user.selectOptions(present, 'no');
  await user.click(form.getByRole('button', { name: 'Save usage decision' }));
  await screen.findByRole('heading', { name: 'No files need usage review' });
  const request = write.mock.calls[0]?.[0];
  expect(await request?.json()).toMatchObject({ people_present: false, people_consent: null });
});

it('saves reference use with unknown consent and requeues a replacement', async () => {
  const { user, write, replace } = mockReview({ firstFile: photo });
  const form = await openUsage(user, photo);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'reference_only');
  await user.selectOptions(form.getByLabelText('Are people present?'), 'yes');
  await user.selectOptions(form.getByLabelText('Do we have permission to show them?'), 'unknown');
  await user.type(form.getByLabelText(/What should we reuse/), '  The lighting  ');
  await user.click(form.getByRole('button', { name: 'Save usage decision' }));
  expect(await screen.findByText('Usage decision saved.')).toBeVisible();
  expect(screen.queryByRole('button', { name: `Review usage for ${photo.name}` })).toBeNull();
  const request = write.mock.calls[0]?.[0];
  expect(await request?.json()).toMatchObject({
    rights_confirmed: false,
    people_consent: 'unknown',
    reuse: 'The lighting',
    avoid: null,
  });
  await user.selectOptions(screen.getByLabelText('Source context'), photo.id);
  expect(await screen.findByText('Decision recorded')).toBeVisible();
  replace();
  await user.selectOptions(screen.getByLabelText('Source context'), '');
  expect(await screen.findByText('Photo / Current version 2')).toBeVisible();
  expect(screen.getByText('Needs your review')).toBeVisible();
});

it('keeps the draft on a 409 until reload and resubmits with the latest decision revision', async () => {
  let attempts = 0;
  const { user, write, recorded } = mockReview({
    put: (_request, version) => {
      if (++attempts === 1) return problem(409, 'The usage decision has changed.');
      return Response.json({ ...decision(doc, version), decision: 'do_not_use', revision: 3 });
    },
  });
  const form = await openUsage(user);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'do_not_use');
  const save = form.getByRole('button', { name: 'Save usage decision' });
  await user.click(save);
  const reload = await form.findByRole('button', { name: 'Reload latest details' });
  expect(reload).toHaveFocus();
  expect(save).toBeDisabled();
  expect(form.getByLabelText('Usage decision')).toHaveValue('do_not_use');
  recorded.set(1, { ...decision(doc, 1), reuse: 'Updated elsewhere', revision: 2 });
  await user.click(reload);
  await waitFor(() => expect(form.getByLabelText('Usage decision')).toHaveValue('reference_only'));
  expect(form.getByLabelText(/What should we reuse/)).toHaveValue('Updated elsewhere');
  expect(write).toHaveBeenCalledTimes(1);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'do_not_use');
  await user.click(save);
  await screen.findByText('Usage decision saved.');
  const request = write.mock.calls[1]?.[0];
  expect(await request?.json()).toMatchObject({ expected_revision: 2, decision: 'do_not_use' });
});

it('blocks a save when a replacement occurred during review and offers the new version on reload', async () => {
  const { user, replace, write } = mockReview();
  const form = await openUsage(user);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'reference_only');
  replace();
  await user.click(form.getByRole('button', { name: 'Save usage decision' }));
  await user.click(await form.findByRole('button', { name: 'Reload latest details' }));
  expect(await screen.findByText('Document / Current version 2')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(write).not.toHaveBeenCalled();
});

it('guards Cancel and navigation when a draft has unsaved changes', async () => {
  const { user, router } = mockReview();
  const form = await openUsage(user);
  await user.selectOptions(form.getByLabelText('Usage decision'), 'reference_only');
  await user.click(form.getByRole('button', { name: 'Cancel' }));
  const confirm = within(screen.getByRole('dialog', { name: 'Discard unsaved changes?' }));
  await user.click(confirm.getByRole('button', { name: 'Keep editing' }));
  expect(form.getByLabelText('Usage decision')).toHaveValue('reference_only');
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  await act(() => router.navigate('/elsewhere'));
  await user.click(confirm.getByRole('button', { name: 'Discard changes' }));
  expect(await screen.findByRole('heading', { name: 'Other screen' })).toBeVisible();
});

it('keeps historical source context across tabs until the current version is opened', async () => {
  const { user, router } = mockReview({
    firstFile: { ...doc, current_revision: 2 },
    initial: `/?asset=${doc.id}&version=1`,
  });
  expect(await screen.findByText(/You’re viewing an earlier version/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Review usage/ })).toBeNull();
  expect(screen.getByRole('link', { name: 'Open file in library' })).toHaveAttribute(
    'href',
    `/b/el-os/asset-library?asset=${doc.id}`,
  );
  await user.click(screen.getByRole('button', { name: 'Evidence & facts' }));
  expect(await screen.findByRole('heading', { name: 'No facts yet' })).toBeVisible();
  expect(router.state.location.search).toContain('version=1');
  await user.click(screen.getByRole('button', { name: 'Review queue' }));
  await user.click(screen.getByRole('button', { name: 'Open current version' }));
  expect(await screen.findByText('Document / Current version 2')).toBeVisible();
  expect(router.state.location.search).not.toContain('version=');
});
