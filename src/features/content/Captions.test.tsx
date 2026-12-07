import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import type { PostCaptions } from '../../api/captions';
import { createApiClient } from '../../api/client';
import { appRoutes } from '../../app/router';
import { testPost, testVersion } from '../../test/contentFixtures';
import { fakeContentApi } from '../../test/fakeContentApi';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(complete = true) {
  const post = complete
    ? testPost({
        objective_id: 'obj-1',
        segment_id: 'seg-1',
        pillar_id: 'pil-1',
        complete: true,
        missing: [],
      })
    : testPost();
  const api = fakeContentApi([testVersion(1)], [post]);
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [`/b/el-os/content-studio/posts/${post.id}`],
  });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', api.fetch)}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return { api, post, router, user: userEvent.setup() };
}

function generated(api: ReturnType<typeof fakeContentApi>): PostCaptions {
  return {
    post_state: 'drafting',
    brief_revision: 1,
    generation: {
      ...api.nextCaptionRun,
      operation_id: 'previous-run',
      brief_revision: 1,
    },
    caption: null,
  };
}

it('starts from the saved brief and polls for caption options with their evidence', async () => {
  const { api, user } = setup();
  const stage = await screen.findByRole('button', { name: 'Caption review' });
  await user.click(stage);
  expect(stage).toHaveAttribute('aria-current', 'step');
  expect(screen.getByRole('button', { name: 'Content brief' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Editable canvas' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Final approval' })).toBeDisabled();
  await user.click(await screen.findByRole('button', { name: 'Write captions' }));
  expect(screen.getByRole('status')).toHaveTextContent('This can take a few minutes');
  expect(api.captionActions).toEqual([{ kind: 'generate', body: { expected_brief_revision: 1 } }]);
  const card = await screen.findByRole(
    'article',
    { name: 'Start with a trial' },
    { timeout: 3500 },
  );
  expect(within(card).getByText('Recommended')).toBeInTheDocument();
  expect(within(card).getByText('Voice score 8')).toBeInTheDocument();
  expect(within(card).getByText(/Try a morning session/).textContent).toBe(
    'Try a morning session.\nMake time for #Training today.',
  );
  expect(within(card).getByText('Sessions start at 7 am')).toBeInTheDocument();
  expect(within(card).getByText('No supporting fact')).toBeInTheDocument();
  expect(screen.getByText('Check the trial dates.')).toBeInTheDocument();
});

it('saves a candidate with only its new hashtags, approves it, and cancels approval on edit', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, generated(api));
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await user.click(await screen.findByRole('button', { name: 'Use this caption' }));
  const editor = screen.getByRole('textbox', { name: 'Caption text' });
  const chosen = 'Try a morning session.\nMake time for #Training today.\n\n#FreeTrial #morning';
  expect(editor).toHaveValue(chosen);
  const approve = screen.getByRole('button', { name: 'Approve caption' });
  await user.click(approve);
  expect(await screen.findByText('Approved')).toBeInTheDocument();
  expect(approve).toBeDisabled();

  await user.type(editor, ' Book now.');
  expect(approve).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Save caption' }));
  expect(await screen.findByText('Approval pending')).toBeInTheDocument();
  expect(approve).toBeEnabled();
  expect(api.captionActions).toEqual([
    { kind: 'save', body: { expected_revision: 0, text: chosen } },
    { kind: 'approve', body: { expected_revision: 1 } },
    { kind: 'save', body: { expected_revision: 2, text: chosen + ' Book now.' } },
  ]);
});

it('shows a generation failure and retries with instructions', async () => {
  const { api, user } = setup();
  const success = api.nextCaptionRun;
  api.nextCaptionRun = { state: 'failed', failure: 'The caption service timed out.', result: null };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await user.click(await screen.findByRole('button', { name: 'Write captions' }));
  expect(await screen.findByRole('alert', {}, { timeout: 3500 })).toHaveTextContent(
    'The caption service timed out.',
  );
  api.nextCaptionRun = success;
  await user.type(screen.getByRole('textbox', { name: /What should change/ }), 'Focus on trials');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(api.captionActions.at(-1)).toEqual({
    kind: 'generate',
    body: { expected_brief_revision: 1, instructions: 'Focus on trials' },
  });
});

it('preserves caption edits across stages and asks before replacing them or leaving the post', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, generated(api));
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  const editor = await screen.findByRole('textbox', { name: 'Caption text' });
  await user.type(editor, 'My caption');
  for (const name of ['Use this caption', 'Write new options']) {
    await user.click(screen.getByRole('button', { name }));
    const dialog = screen.getByRole('dialog', { name: 'Discard unsaved caption edits?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(editor).toHaveValue('My caption');
  }
  await user.click(screen.getByRole('button', { name: 'Content brief' }));
  await user.selectOptions(screen.getByLabelText('Customer action'), 'book');
  await user.click(screen.getByRole('link', { name: 'All posts' }));
  const leave = screen.getByRole('dialog', { name: 'Leave without saving?' });
  expect(leave).toHaveTextContent('Your changes to this caption aren’t saved.');
  expect(leave).toHaveTextContent('Your changes to this brief aren’t saved.');
  await user.click(within(leave).getByRole('button', { name: 'Stay' }));
  await user.click(screen.getByRole('button', { name: 'Caption review' }));
  expect(screen.getByRole('textbox', { name: 'Caption text' })).toHaveValue('My caption');
  expect(api.captionActions).toEqual([]);
});

it('keeps caption edits across a revision conflict and saves against the refreshed revision', async () => {
  const { api, post, user } = setup();
  const current = generated(api);
  api.captions.set(post.id, current);
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  const editor = await screen.findByRole('textbox', { name: 'Caption text' });
  await user.type(editor, 'My caption');
  current.caption = { revision: 1, text: 'Another caption', brief_revision: 1, approved: false };
  const save = screen.getByRole('button', { name: 'Save caption' });
  await user.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Your text is kept');
  expect(editor).toHaveValue('My caption');
  await user.click(save);
  expect(await screen.findByRole('button', { name: 'Approve caption' })).toBeEnabled();
  expect(api.captionActions).toEqual([
    { kind: 'save', body: { expected_revision: 0, text: 'My caption' } },
    { kind: 'save', body: { expected_revision: 1, text: 'My caption' } },
  ]);
});

it('requires a complete brief and offers to continue after saving it', async () => {
  const { user } = setup(false);
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(screen.getByText(/still needs objective, audience group and pillar/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Write captions' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Content brief' }));
  await user.selectOptions(await screen.findByLabelText('Objective'), 'obj-1');
  await user.selectOptions(screen.getByLabelText('Audience group'), 'seg-1');
  await user.selectOptions(screen.getByLabelText('Pillar'), 'pil-1');
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  await user.click(await screen.findByRole('button', { name: 'Continue to caption review' }));
  expect(await screen.findByRole('button', { name: 'Write captions' })).toBeEnabled();
});

it('shows missing input and stale revisions, then cancels approval when writing new options', async () => {
  const { api, post, user } = setup();
  api.saveElsewhere(post.id, { customer_action: 'book' });
  api.nextCaptionRun = {
    state: 'succeeded',
    failure: null,
    result: {
      candidates: [],
      question: 'Which trial dates should we promote?',
      needs_input: ['Trial dates'],
      warnings: [],
    },
  };
  api.captions.set(post.id, {
    ...generated(api),
    post_state: 'caption_approved',
    caption: { revision: 2, text: 'Start with a trial.', brief_revision: 1, approved: true },
  });
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByText('Which trial dates should we promote?')).toBeInTheDocument();
  expect(screen.getByText('Trial dates')).toBeInTheDocument();
  expect(screen.getByText(/No caption options were returned/)).toBeInTheDocument();
  expect(screen.getByText('The brief changed since these options were requested.')).toBeVisible();
  expect(screen.getByText(/The brief changed since this caption was saved/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save caption' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Approve caption' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Write new options' }));
  expect(await screen.findByText('Approval pending')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Caption text' })).toHaveValue('Start with a trial.');
});

it('rewrites the opening of the saved caption and applies the chosen option as an edit', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, {
    ...generated(api),
    caption: {
      revision: 3,
      brief_revision: 1,
      text: 'Need a trial?\n\nSessions start at 7 am.\n\nBook now.',
      approved: false,
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await screen.findByRole('button', { name: 'Rewrite opening' });
  const comments = screen.getAllByRole('textbox', { name: /What should change/ });
  await user.type(comments.at(-1) as HTMLElement, 'Keep it short');
  await user.click(screen.getByRole('button', { name: 'Rewrite opening' }));
  expect(api.rewriteRequests).toEqual([
    { expected_revision: 3, field_role: 'hook', comment: 'Keep it short' },
  ]);
  const option = await screen.findByText('Come and train with us.', {}, { timeout: 3500 });
  expect(screen.getByText('Current opening: Need a trial?')).toBeInTheDocument();
  await user.click(
    within(option.closest('li') as HTMLElement).getByRole('button', { name: 'Use this opening' }),
  );
  expect(screen.getByRole('textbox', { name: 'Caption text' })).toHaveValue(
    'Come and train with us.\n\nSessions start at 7 am.\n\nBook now.',
  );
  expect(screen.getByRole('button', { name: 'Rewrite opening' })).toBeDisabled();
});

it('has no call to action to rewrite in a one-paragraph caption', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, {
    ...generated(api),
    caption: { revision: 1, brief_revision: 1, text: 'Only one paragraph.', approved: false },
  });
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Part to rewrite' }), 'cta');
  expect(screen.getByRole('button', { name: 'Rewrite call to action' })).toBeDisabled();
  expect(screen.getByText(/no separate call to action paragraph/)).toBeInTheDocument();
});
