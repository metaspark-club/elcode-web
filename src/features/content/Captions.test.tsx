import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import type { PostCaptions } from '../../api/captions';
import { createApiClient } from '../../api/client';
import { appRoutes } from '../../app/router';
import { testFact, testPost, testVersion } from '../../test/contentFixtures';
import { fakeContentApi } from '../../test/fakeContentApi';
import { preloadPostRoutes } from '../../test/lazyRoutes';

beforeAll(preloadPostRoutes);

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

function previousRun(
  api: ReturnType<typeof fakeContentApi>,
): NonNullable<PostCaptions['generation']> {
  return { ...api.nextCaptionRun, operation_id: 'previous-run', brief_revision: 1 };
}

function generated(api: ReturnType<typeof fakeContentApi>): PostCaptions {
  return {
    post_state: 'drafting',
    brief_revision: 1,
    generation: previousRun(api),
    caption: null,
    rewrite: null,
  };
}

it('starts from the saved brief and polls for caption options with their evidence', async () => {
  const { api, user } = setup();
  const stage = await screen.findByRole('button', { name: 'Caption review' });
  await user.click(stage);
  expect(stage).toHaveAttribute('aria-current', 'step');
  expect(screen.getByRole('button', { name: 'Content brief' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Editable canvas' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Final approval' })).toBeEnabled();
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
    {
      kind: 'save',
      body: {
        expected_revision: 0,
        text: chosen,
        candidate: { operation_id: 'previous-run', candidate_id: 'first' },
      },
    },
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
  current.caption = {
    revision: 1,
    text: 'Another caption',
    brief_revision: 1,
    approved: false,
    fact_ids: [],
  };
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
    caption: {
      revision: 2,
      text: 'Start with a trial.',
      brief_revision: 1,
      approved: true,
      fact_ids: [],
    },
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

const savedText =
  'Mornings feel better.\nTrain with us at 7 am.\nBook your free trial.\n\n#Training';

function withSavedCaption(api: ReturnType<typeof fakeContentApi>, postId: string): PostCaptions {
  const current: PostCaptions = {
    ...generated(api),
    caption: {
      revision: 1,
      text: savedText,
      brief_revision: 1,
      approved: false,
      fact_ids: ['fact-1', 'fact-2'],
    },
  };
  api.captions.set(postId, current);
  return current;
}

it('answers the clarifying question by writing new options with the answer', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, {
    ...generated(api),
    generation: {
      ...previousRun(api),
      result: { candidates: [], question: 'Which dates?', needs_input: [], warnings: [] },
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  const send = await screen.findByRole('button', { name: 'Answer and write options' });
  expect(send).toBeDisabled();
  await user.type(screen.getByRole('textbox', { name: 'Which dates?' }), ' 1 to 7 March ');
  await user.click(send);
  expect(api.captionActions).toEqual([
    { kind: 'generate', body: { expected_brief_revision: 1, instructions: '1 to 7 March' } },
  ]);
});

it('stops captions being written and keeps unsaved caption edits', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, {
    ...generated(api),
    generation: { ...previousRun(api), state: 'running', result: null },
  });
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await user.type(await screen.findByRole('textbox', { name: 'Caption text' }), 'Draft');
  await user.click(await screen.findByRole('button', { name: 'Stop' }));
  expect(await screen.findByText('Caption writing was stopped.')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Caption text' })).toHaveValue('Draft');
  expect(api.captionActions).toEqual([{ kind: 'cancel' }]);
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

it('shows missing input when captions fail for it', async () => {
  const { api, post, user } = setup();
  api.captions.set(post.id, {
    ...generated(api),
    generation: {
      ...previousRun(api),
      state: 'failed',
      failure: 'The AI needs more information before it can write this.',
      result: { candidates: [], question: null, needs_input: ['Class times'], warnings: [] },
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('needs more information');
  expect(screen.getByText('Class times')).toBeInTheDocument();
});

it('lists the facts the caption states and marks those that can’t be used now', async () => {
  const { api, post, user } = setup();
  withSavedCaption(api, post.id);
  api.facts = [
    testFact('fact-1', 'Sessions start at 7 am', true),
    testFact('fact-2', 'Free parking', false),
  ];
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByText('Sessions start at 7 am')).toBeInTheDocument();
  expect(screen.getByText('Free parking').closest('li')).toHaveTextContent(
    'Can’t be used in posts now',
  );
  expect(screen.getByRole('link', { name: 'Open facts' })).toHaveAttribute(
    'href',
    '/b/el-os/intelligence?tab=evidence',
  );
});

it('says how many facts it couldn’t find', async () => {
  const { api, post, user } = setup();
  withSavedCaption(api, post.id);
  api.facts = [testFact('fact-1', 'Sessions start at 7 am', true)];
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByText('1 of 2 facts could not be found.')).toBeInTheDocument();
});

it('shows the facts named when approval is refused, and reloads the facts', async () => {
  const { api, post, user } = setup();
  withSavedCaption(api, post.id);
  api.facts = [testFact('fact-1', 'Sessions start at 7 am'), testFact('fact-2', 'Free parking')];
  api.refuse.approve = {
    status: 409,
    code: 'CLAIM_NOT_ELIGIBLE',
    message:
      'This caption states facts that can no longer be used in posts: “Free parking”. Edit the caption, then approve it.',
  };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByText('Free parking')).toBeInTheDocument();
  expect(screen.queryByText(/Can’t be used in posts now/)).not.toBeInTheDocument();
  api.facts = [
    testFact('fact-1', 'Sessions start at 7 am'),
    testFact('fact-2', 'Free parking', false),
  ];
  await user.click(screen.getByRole('button', { name: 'Approve caption' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('“Free parking”');
  expect(await screen.findByText(/Can’t be used in posts now/)).toBeInTheDocument();
});

it('shows why captions are refused for an audience outside the pillar', async () => {
  const { api, user } = setup();
  api.refuse.generate = {
    status: 400,
    code: 'AUDIENCE_NOT_IN_PILLAR',
    message: 'This pillar is for other audience groups.',
  };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await user.click(await screen.findByRole('button', { name: 'Write captions' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This pillar is for other audience groups.',
  );
});

it('rewrites the selected hook and applies an option', async () => {
  const { api, post, user } = setup();
  withSavedCaption(api, post.id);
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Caption text' });
  editor.setSelectionRange(0, 'Mornings feel better.'.length);
  await user.click(screen.getByRole('button', { name: 'Rewrite hook or CTA' }));
  const dialog = screen.getByRole('dialog', { name: 'Rewrite hook or CTA' });
  expect(within(dialog).getByRole('textbox', { name: 'Text to rewrite' })).toHaveValue(
    'Mornings feel better.',
  );
  await user.click(within(dialog).getByRole('button', { name: 'Write options' }));
  expect(within(dialog).getByText('Say what should change.')).toBeInTheDocument();
  await user.type(within(dialog).getByRole('textbox', { name: 'What should change?' }), 'Warmer');
  await user.click(within(dialog).getByRole('button', { name: 'Write options' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.captionActions).toEqual([
    {
      kind: 'rewrite',
      body: {
        expected_revision: 1,
        field_role: 'hook',
        current_text: 'Mornings feel better.',
        comment: 'Warmer',
      },
    },
  ]);
  const options = await screen.findByRole('list', { name: 'Rewrite options' }, { timeout: 3500 });
  expect(within(options).getByText('Sessions start at 7 am')).toBeInTheDocument();
  await user.click(within(options).getByRole('button', { name: 'Use option 2' }));
  expect(await screen.findByRole('textbox', { name: 'Caption text' })).toHaveValue(
    savedText.replace('Mornings feel better.', 'Start at 7 am, done by 8.'),
  );
  expect(api.captionActions.at(-1)).toEqual({
    kind: 'apply',
    rewriteId: api.captions.get(post.id)?.rewrite?.id,
    body: { expected_revision: 1, option: 1 },
  });
  expect(
    await screen.findByText(/written for an earlier version of the caption/),
  ).toBeInTheDocument();
  expect(within(options).getByRole('button', { name: 'Use option 1' })).toBeDisabled();
});

it('prefills the CTA and checks the text appears once before sending', async () => {
  const { api, post, user } = setup();
  withSavedCaption(api, post.id);
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  await user.click(await screen.findByRole('button', { name: 'Rewrite hook or CTA' }));
  const dialog = screen.getByRole('dialog', { name: 'Rewrite hook or CTA' });
  const target = within(dialog).getByRole('textbox', { name: 'Text to rewrite' });
  expect(target).toHaveValue('Mornings feel better.');
  await user.click(within(dialog).getByRole('radio', { name: 'CTA' }));
  expect(target).toHaveValue('Book your free trial.');
  await user.clear(target);
  await user.type(target, 'Train');
  await user.type(within(dialog).getByRole('textbox', { name: 'What should change?' }), 'Short');
  await user.click(within(dialog).getByRole('button', { name: 'Write options' }));
  expect(within(dialog).getByText(/appears more than once/)).toBeInTheDocument();
  await user.clear(target);
  await user.type(target, 'Book a class');
  expect(within(dialog).getByText(/isn’t in the saved caption/)).toBeInTheDocument();
  expect(api.captionActions).toEqual([]);
});

it('needs saved caption changes before a rewrite, and stops one in progress', async () => {
  const { api, post, user } = setup();
  const current = withSavedCaption(api, post.id);
  current.rewrite = {
    id: 'rewrite-1',
    operation_id: 'op',
    state: 'running',
    caption_revision: 1,
    field_role: 'cta',
    current_text: 'Book your free trial.',
    failure: null,
    result: null,
  };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByText('Writing options for the CTA.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Stop' }));
  expect(await screen.findByText('The rewrite was stopped.')).toBeInTheDocument();
  expect(api.captionActions).toEqual([{ kind: 'cancelRewrite', rewriteId: 'rewrite-1' }]);
  await user.type(screen.getByRole('textbox', { name: 'Caption text' }), '!');
  expect(screen.getByRole('button', { name: 'Rewrite hook or CTA' })).toBeDisabled();
  expect(screen.getByText(/Save or undo your caption changes/)).toBeInTheDocument();
});

it('shows a rewrite that failed for missing input, and a refused apply', async () => {
  const { api, post, user } = setup();
  const current = withSavedCaption(api, post.id);
  current.rewrite = {
    id: 'rewrite-1',
    operation_id: 'op',
    state: 'failed',
    caption_revision: 1,
    field_role: 'hook',
    current_text: 'Mornings feel better.',
    failure: 'The AI needs more information before it can write this.',
    result: { options: [], warnings: [], needs_input: ['Opening hours'] },
  };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('needs more information');
  expect(screen.getByText('Opening hours')).toBeInTheDocument();

  current.rewrite = {
    ...current.rewrite,
    state: 'succeeded',
    failure: null,
    result: api.nextRewrite.result,
  };
  api.refuse.apply = {
    status: 409,
    code: 'REWRITE_NOT_AVAILABLE',
    message: 'The caption, brief or facts changed while the options were being written. Ask again.',
  };
  await user.click(screen.getByRole('button', { name: 'Write new options' }));
  await user.click(await screen.findByRole('button', { name: 'Use option 1' }, { timeout: 3500 }));
  expect(
    await screen.findByText(/changed while the options were being written/),
  ).toBeInTheDocument();
});

it('shows the default sentence for a rewrite that failed with an empty reason', async () => {
  const { api, post, user } = setup();
  const current = withSavedCaption(api, post.id);
  current.rewrite = {
    id: 'rewrite-1',
    operation_id: 'op',
    state: 'failed',
    caption_revision: 1,
    field_role: 'hook',
    current_text: 'Mornings feel better.',
    failure: '',
    result: null,
  };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The rewrite failed.');
});

it('keeps following a caption run through failed refreshes, and keeps the text editable', async () => {
  vi.useFakeTimers();
  try {
    const { api, post } = setup();
    api.captions.set(post.id, {
      ...generated(api),
      generation: { ...previousRun(api), state: 'running', result: null },
    });
    const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
    // The post page is a lazy route: wait for its code before clicking.
    fireEvent.click(await vi.waitFor(() => screen.getByRole('button', { name: 'Caption review' })));
    await advance(50);
    expect(screen.getByText(/This can take a few minutes/)).toBeInTheDocument();
    api.failCaptionReads = 3;
    await advance(2000 + 4000 + 8000);
    expect(api.failCaptionReads).toBe(0);
    expect(screen.getByText(/Couldn’t refresh captions/)).toBeInTheDocument();
    expect(screen.queryByText(/Couldn’t load captions/)).toBeNull();
    expect(screen.getByText(/This can take a few minutes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeDisabled();
    const editor = screen.getByRole('textbox', { name: 'Caption text' });
    expect(editor).toBeEnabled();
    fireEvent.change(editor, { target: { value: 'Draft' } });
    expect(editor).toHaveValue('Draft');
    expect(screen.getByRole('button', { name: 'Save caption' })).toBeDisabled();

    api.captions.set(post.id, generated(api));
    await advance(30_000);
    expect(screen.getByRole('article', { name: 'Start with a trial' })).toBeInTheDocument();
    expect(screen.queryByText(/Couldn’t refresh/)).toBeNull();
    expect(editor).toHaveValue('Draft');
    expect(screen.getByRole('button', { name: 'Save caption' })).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

it('shows each part’s refusal in that part only', async () => {
  const { api, post, user } = setup();
  withSavedCaption(api, post.id);
  api.refuse.approve = { status: 409, code: 'CLAIM_NOT_ELIGIBLE', message: 'Approval refused.' };
  api.refuse.generate = {
    status: 400,
    code: 'AUDIENCE_NOT_IN_PILLAR',
    message: 'Writing refused.',
  };
  await user.click(await screen.findByRole('button', { name: 'Caption review' }));
  const editor = await screen.findByRole('region', { name: 'Current caption' });
  await user.click(within(editor).getByRole('button', { name: 'Approve caption' }));
  expect(await within(editor).findByRole('alert')).toHaveTextContent('Approval refused.');

  await user.click(screen.getByRole('button', { name: 'Write new options' }));
  const alerts = await screen.findAllByRole('alert');
  expect(alerts.map((alert) => alert.textContent)).toEqual([
    'Writing refused.',
    'Approval refused.',
  ]);
  expect(within(editor).getByRole('alert')).toHaveTextContent('Approval refused.');
});
