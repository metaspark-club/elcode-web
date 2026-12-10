import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { DesignAiEdit, DesignAiRun } from '../../api/designAi';
import type { DesignDraft, DesignGeneration, GenerateVisual } from '../../api/designs';
import { appRoutes } from '../../app/router';
import { postDesignPath, postPath, type DesignEditorOrigin } from '../../app/routes';
import { testPost, testVersion } from '../../test/contentFixtures';
import { fakeContentApi } from '../../test/fakeContentApi';
import { createImageLayer, type DesignDocument } from './model';
import { testDocument } from './testDocument';
import canvasStyles from './interaction/CanvasStage.module.css';
import { preloadPostRoutes } from '../../test/lazyRoutes';

beforeAll(preloadPostRoutes);

const captionId = '019a9000-0000-7000-8000-000000000123';
const date = '2026-12-03T12:00:00Z';
const brandSlug = 'el-os';
const candidate = 'asset_gen_alternate';
const approvedPhoto = '019a9000-0000-7000-8000-000000000098';
const referencePhoto = '019a9000-0000-7000-8000-000000000099';

beforeAll(() => {
  Object.defineProperties(HTMLElement.prototype, {
    setPointerCapture: { configurable: true, value: vi.fn() },
    hasPointerCapture: { configurable: true, value: () => false },
  });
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

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    font: '',
    measureText: (text: string) => ({ width: text.length * 12 }),
  } as CanvasRenderingContext2D);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function poster(text = 'Tell us'): DesignDocument {
  const document = testDocument();
  const cta = document.layers.find((layer) => layer.id === 'layer_cta');
  if (cta?.type !== 'text') throw new Error('Fixture must have a CTA text layer');
  cta.props.text = text;
  cta.props.lines = [text];
  return document;
}

function error(status: number, code: string) {
  return Response.json({ error: { code, message: code, request_id: 'design-test' } }, { status });
}

function setup({
  editor = false,
  viewer = false,
  latestAi = null,
  afterAiPoll = null,
  document = poster(),
  from,
}: {
  from?: DesignEditorOrigin;
  editor?: boolean;
  viewer?: boolean;
  latestAi?: DesignAiRun | null;
  afterAiPoll?: DesignAiRun | null;
  document?: DesignDocument;
} = {}) {
  const post = { ...testPost(), state: 'caption_approved' as const, can_edit: !viewer };
  const content = fakeContentApi([testVersion(1)], [post]);
  const api = {
    draft: editor
      ? ({
          caption_revision_id: captionId,
          caption_changed: false,
          draft_revision: 4,
          document,
          versions: [
            {
              number: 1,
              caption_revision_id: captionId,
              created_at: date,
              render: { state: 'queued', failure: null },
            },
          ],
        } satisfies DesignDraft)
      : (null as DesignDraft | null),
    generation: null as DesignGeneration['generation'],
    completeOnPoll: false,
    unavailableAsset: '',
    starts: [] as GenerateVisual[],
    restores: [] as { number: number; expected_revision: number }[],
    saves: [] as { expected_revision: number; document: DesignDocument }[],
    freezes: [] as { expected_revision: number }[],
    latestAi,
    afterAiPoll,
    aiStarts: [] as {
      kind: DesignAiEdit['kind'];
      draft_revision: number;
      comment?: string;
      instruction?: string;
      layer_id?: string;
    }[],
    aiCancels: 0,
  };
  const base = `/brands/${post.brand_id}`;
  const designPath = `${base}/posts/${post.id}/design`;
  const fetch: typeof globalThis.fetch = async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    const url = new URL(input.url);
    const path = url.pathname;
    if (path === `${base}/strategy/answers`) return Response.json({ answers: [] });
    if (path === `${base}/files`) {
      return Response.json({
        files: [approvedPhoto, referencePhoto].map((id) => ({
          id,
          name: id === approvedPhoto ? 'Training photo' : 'Reference photo',
          kind: 'photo',
          brand_id: post.brand_id,
          archived: false,
          current_revision: 1,
          created_at: date,
          updated_at: date,
        })),
      });
    }
    const photo = [approvedPhoto, referencePhoto].find(
      (id) => path === `${base}/files/${id}/revisions/1/usage`,
    );
    if (photo) {
      return Response.json({
        usage: {
          brand_id: post.brand_id,
          file_id: photo,
          source_revision: 1,
          revision: 1,
          decision: photo === approvedPhoto ? 'use_in_posts' : 'reference_only',
          rights_confirmed: true,
          people_present: false,
          people_consent: null,
          reuse: null,
          avoid: null,
          created_at: date,
          updated_at: date,
        },
        ai_people_present: null,
      });
    }
    if (path === `${base}/design-assets`) {
      return Response.json({
        assets: (url.searchParams.get('ids') ?? '')
          .split(',')
          .filter((assetId) => assetId !== api.unavailableAsset)
          .map((asset_id) => ({
            asset_id,
            download_url: `https://images.example.test/${asset_id}.png`,
            content_type: 'image/png',
            width: 1080,
            height: 1350,
            expires_in: 120,
          })),
      });
    }
    if (path === designPath) return api.draft ? Response.json(api.draft) : error(404, 'NOT_FOUND');
    if (path === `${designPath}/ai/latest`) {
      if (
        (api.latestAi?.state === 'running' || api.latestAi?.state === 'queued') &&
        api.afterAiPoll
      )
        api.latestAi = api.afterAiPoll;
      return Response.json({ run: api.latestAi });
    }
    if (path === `${designPath}/ai/latest/cancel` && api.latestAi) {
      api.aiCancels += 1;
      api.latestAi = { ...api.latestAi, state: 'cancelled', stage: null };
      return Response.json({ run: api.latestAi });
    }
    const aiPath = path.slice(designPath.length + 4);
    const aiKind = aiPath === 'remove-background' ? 'remove_background' : aiPath;
    if (
      path.startsWith(`${designPath}/ai/`) &&
      (aiKind === 'comment' ||
        aiKind === 'background' ||
        aiKind === 'rewrite' ||
        aiKind === 'remove_background')
    ) {
      const body = (await input.json()) as Omit<(typeof api.aiStarts)[number], 'kind'>;
      api.aiStarts.push({ ...body, kind: aiKind });
      if (body.draft_revision !== api.draft?.draft_revision) return error(409, 'REVISION_CONFLICT');
      api.latestAi = {
        ...aiRun,
        kind: aiKind,
        state: 'running',
        stage: 'checking',
        result: null,
        draft_revision: body.draft_revision,
      };
      return Response.json({ run: api.latestAi }, { status: 202 });
    }
    if (path === `${designPath}/generate`) {
      api.starts.push((await input.json()) as GenerateVisual);
      api.generation = {
        operation_id: crypto.randomUUID(),
        state: 'running',
        stage: 'checking',
        proposal_state: null,
        result: null,
        failure: null,
      };
      return Response.json({ generation: api.generation }, { status: 202 });
    }
    if (path === `${designPath}/generation/cancel` && api.generation) {
      api.generation = { ...api.generation, state: 'cancelled' };
      return Response.json({ generation: api.generation });
    }
    if (path === `${designPath}/generation`) {
      if (api.completeOnPoll && api.generation?.state === 'running') {
        api.generation = {
          ...api.generation,
          state: 'succeeded',
          stage: null,
          proposal_state: 'applied',
          result: {
            background_candidates: [candidate],
            warnings: [],
            needs_input: [],
            poster_copy: null,
          },
        };
        api.draft = {
          caption_revision_id: captionId,
          caption_changed: false,
          draft_revision: 1,
          document: poster(),
          versions: [],
        };
      }
      return Response.json({ generation: api.generation });
    }
    if (path === `${designPath}/draft` && api.draft) {
      const body = (await input.json()) as (typeof api.saves)[number];
      api.saves.push(body);
      if (body.expected_revision !== api.draft.draft_revision)
        return error(409, 'REVISION_CONFLICT');
      if (
        body.document.layers.some(
          (layer) => layer.type === 'image' && layer.props.asset_id === api.unavailableAsset,
        )
      )
        return error(400, 'INVALID_DESIGN_ASSET');
      api.draft = {
        ...api.draft,
        document: body.document,
        draft_revision: body.expected_revision + 1,
      };
      return Response.json(api.draft);
    }
    if (path === `${designPath}/versions` && api.draft) {
      const body = (await input.json()) as (typeof api.freezes)[number];
      api.freezes.push(body);
      if (body.expected_revision !== api.draft.draft_revision)
        return error(409, 'REVISION_CONFLICT');
      const version = {
        number: 2,
        caption_revision_id: captionId,
        created_at: date,
        render: { state: 'queued' as const, failure: null },
      };
      api.draft = { ...api.draft, versions: [version, ...api.draft.versions] };
      return Response.json({ ...version, document: api.draft.document }, { status: 201 });
    }
    if (path === `${designPath}/versions/1/restore` && api.draft) {
      const body = (await input.json()) as { expected_revision: number };
      api.restores.push({ number: 1, ...body });
      api.draft = {
        ...api.draft,
        document: poster('Original offer'),
        draft_revision: body.expected_revision + 1,
      };
      return Response.json(api.draft);
    }
    return content.fetch(input);
  };
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [
      editor ? postDesignPath(brandSlug, post.id, from) : postPath(brandSlug, post.id),
    ],
  });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetch)}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return { api, post, router, user: userEvent.setup() };
}

it('links back to the post stage the editor was opened from', async () => {
  const { post, user, router } = setup({ editor: true, from: 'approval' });
  await screen.findByRole('heading', { level: 1, name: post.name });
  const back = screen.getByRole('link', { name: 'Back to post' });
  expect(back).toHaveAttribute('href', postPath(brandSlug, post.id, 'approval'));
  await user.click(back);
  await waitFor(() => {
    expect(router.state.location.pathname).toBe(postPath(brandSlug, post.id));
  });
  expect(router.state.location.search).toBe('?stage=approval');
});

it('links back to the canvas stage by default', async () => {
  const { post } = setup({ editor: true });
  expect(await screen.findByRole('link', { name: 'Back to post' })).toHaveAttribute(
    'href',
    postPath(brandSlug, post.id, 'canvas'),
  );
});

it('creates a visual after caption approval, polls through a stage, cancels and retries', async () => {
  const { api, user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Editable canvas' }));
  await user.click(await screen.findByRole('radio', { name: 'Plain colour' }));
  await user.click(screen.getByRole('button', { name: 'Create visual' }));
  expect(await screen.findByText('Preparing the background and poster copy.')).toBeVisible();
  expect(api.starts).toEqual([{ background_mode: 'solid', selected_asset_ids: [] }]);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Visual creation was cancelled.')).toBeVisible();
  api.completeOnPoll = true;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  const editor = await screen.findByRole('link', { name: 'Open editor' }, { timeout: 4500 });
  expect(screen.getByRole('img', { name: 'Poster preview' })).toBeVisible();
  await user.click(editor);
  expect(await screen.findByRole('region', { name: 'Poster canvas' })).toBeVisible();
});

it('names the layer with a rejected asset and saves again after it is removed', async () => {
  const { api, user } = setup({ editor: true });
  await user.click(await screen.findByRole('button', { name: 'Add image' }));
  const photo = await screen.findByRole('button', { name: 'Training photo' });
  api.unavailableAsset = `asset_${approvedPhoto}`;
  await user.click(photo);
  const remove = await screen.findByRole('button', { name: /^Remove Training photo$/ });
  expect(remove.closest('[role=alert]')).toHaveTextContent(
    'The draft contains an unavailable file',
  );
  await user.click(remove);
  await waitFor(() => {
    expect(api.draft?.draft_revision).toBe(5);
  });
  expect(api.draft?.document.layers.some((layer) => layer.id === 'layer_image')).toBe(false);
});

it('selects text with the keyboard, commits the canvas textarea and autosaves computed lines', async () => {
  const { api, user } = setup({ editor: true });
  const layer = await screen.findByRole('button', { name: 'Call to action' });
  layer.focus();
  await user.keyboard('{Enter}');
  expect(layer).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Text content' })).not.toHaveAttribute('readonly'),
  );
  await user.keyboard('{Enter}');
  const text = screen.getByRole('textbox', { name: 'Edit text on canvas' });
  expect(text).toHaveFocus();
  fireEvent.change(text, { target: { value: 'Book today\nBring a friend' } });
  await user.keyboard('{Control>}{Enter}{/Control}');
  await waitFor(() => expect(layer).toHaveFocus());
  await waitFor(() => {
    expect(api.saves).toHaveLength(1);
  });
  expect(api.saves[0]?.expected_revision).toBe(4);
  expect(api.saves[0]?.document.layers.find(({ id }) => id === 'layer_cta')?.props).toMatchObject({
    text: 'Book today\nBring a friend',
    lines: ['Book today', 'Bring a friend'],
  });
  expect(await screen.findByText('Saved')).toBeVisible();
});

it('offers only eligible current library photos and sends the file asset ID', async () => {
  const { api, user } = setup();
  api.generation = {
    operation_id: crypto.randomUUID(),
    state: 'failed',
    stage: null,
    proposal_state: null,
    failure: null,
    result: {
      needs_input: ['selected_asset_ids'],
      warnings: [],
      background_candidates: [],
      poster_copy: null,
    },
  };
  await user.click(await screen.findByRole('button', { name: 'Editable canvas' }));
  await user.click(await screen.findByRole('radio', { name: 'Use a library photo' }));
  expect(
    await screen.findByText(
      'Choose a photo approved for use in posts, or pick another background.',
    ),
  ).toBeVisible();
  expect(await screen.findByRole('option', { name: 'Training photo' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Reference photo' })).not.toBeInTheDocument();
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Photo approved for posts' }),
    `asset_${approvedPhoto}`,
  );
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(api.starts).toEqual([
    { background_mode: 'asset', selected_asset_ids: [`asset_${approvedPhoto}`] },
  ]);
});

it('coalesces a pointer drag into one undo step', async () => {
  const { user } = setup({ editor: true });
  const stage = await screen.findByRole('group', { name: 'Poster' });
  await waitFor(() => {
    expect(stage).toHaveAttribute('data-editable', 'true');
  });
  const cta = stage.querySelector('[data-layer-id="layer_cta"] text');
  expect(cta).toHaveAttribute('x', '100');
  fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 50, clientY: 160 });
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: 60, clientY: 160, altKey: true });
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: 65, clientY: 160, altKey: true });
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: 70, clientY: 160, altKey: true });
  expect(cta).toHaveAttribute('x', '150');
  const undo = screen.getByRole('button', { name: 'Undo' });
  await user.click(undo);
  expect(cta).toHaveAttribute('x', '100');
  expect(undo).toHaveAttribute('aria-disabled', 'true');
});

it('combines marquee and modifier selection, then drags the group in one undo step', async () => {
  const { user } = setup({ editor: true });
  const stage = await screen.findByRole('group', { name: 'Poster' });
  await waitFor(() => expect(stage).toHaveAttribute('data-editable', 'true'));
  const layers = within(screen.getByRole('region', { name: 'Layers' }));
  const cta = layers.getByRole('button', { name: 'Call to action' });
  const logo = layers.getByRole('button', { name: 'Logo' });
  const triangle = layers.getByRole('button', { name: 'Triangle' });

  fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 390, clientY: 250 });
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: 25, clientY: 500 });
  expect(logo).toHaveAttribute('aria-pressed', 'true');
  expect(triangle).toHaveAttribute('aria-pressed', 'true');
  expect(cta).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(triangle, { shiftKey: true });
  fireEvent.pointerDown(stage, {
    pointerId: 2,
    button: 0,
    clientX: 60,
    clientY: 165,
    ctrlKey: true,
  });
  fireEvent.pointerUp(stage, { pointerId: 2, clientX: 60, clientY: 165, ctrlKey: true });
  expect(triangle).toHaveAttribute('aria-pressed', 'false');
  expect(cta).toHaveAttribute('aria-pressed', 'true');
  expect(logo).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Rotate layer' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Distribute horizontally' })).toBeDisabled();

  const ctaArt = stage.querySelector('[data-layer-id="layer_cta"] text');
  const logoArt = stage.querySelector('[data-layer-id="layer_logo"] clipPath rect');
  expect(ctaArt).toHaveAttribute('x', '100');
  expect(logoArt).toHaveAttribute('x', '100');
  fireEvent.pointerDown(stage, { pointerId: 3, button: 0, clientX: 60, clientY: 165 });
  fireEvent.pointerUp(stage, { pointerId: 3, clientX: 70, clientY: 181, altKey: true });
  expect(ctaArt).toHaveAttribute('x', '125');
  expect(logoArt).toHaveAttribute('x', '125');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(ctaArt).toHaveAttribute('x', '100');
  expect(logoArt).toHaveAttribute('x', '100');
  expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true');
});

it('previews a rotated layer and live angle once per frame, then saves on release', async () => {
  const { api, user } = setup({ editor: true });
  await user.click(await screen.findByRole('button', { name: 'Call to action' }));
  const handle = await screen.findByRole('button', { name: 'Rotate layer' });
  const stage = screen.getByRole('group', { name: 'Poster' });
  const artwork = stage.querySelector('[data-layer-id="layer_cta"]');
  const frames: FrameRequestCallback[] = [];
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback) => frames.push(callback));

  fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 215, clientY: 120 });
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: 240, clientY: 129, shiftKey: true });
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: 248, clientY: 129, shiftKey: true });
  expect(request).toHaveBeenCalledTimes(1);
  expect(artwork).not.toHaveAttribute('transform');
  act(() => {
    frames[0]?.(performance.now());
  });
  expect(screen.getByLabelText('Current rotation')).toHaveTextContent('30°');
  expect(artwork).toHaveAttribute('transform', 'rotate(30 537.5 465)');
  expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true');

  fireEvent.pointerUp(stage, { pointerId: 1, clientX: 248, clientY: 129, shiftKey: true });
  expect(screen.queryByLabelText('Current rotation')).not.toBeInTheDocument();
  await waitFor(() => {
    expect(api.saves).toHaveLength(1);
  });
  expect(api.saves[0]?.document.layers.find(({ id }) => id === 'layer_cta')?.rotation).toBe(30);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(artwork).not.toHaveAttribute('transform');
});

it('shows a guide while snapping and releases it with Alt during the drag', async () => {
  setup({ editor: true });
  const stage = await screen.findByRole('group', { name: 'Poster' });
  await waitFor(() => expect(stage).toHaveAttribute('data-editable', 'true'));
  const artwork = stage.querySelector('[data-layer-id="layer_cta"] text');
  fireEvent.pointerDown(stage, { pointerId: 1, button: 0, clientX: 50, clientY: 160 });
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: 37, clientY: 160 });
  await waitFor(() => expect(artwork).toHaveAttribute('x', '64'));
  expect(stage.querySelector(`.${String(canvasStyles.guideX)}`)).toBeInTheDocument();
  fireEvent.keyDown(stage, { key: 'Alt', altKey: true });
  await waitFor(() => expect(artwork).toHaveAttribute('x', '68'));
  expect(stage.querySelector(`.${String(canvasStyles.guideX)}`)).not.toBeInTheDocument();
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: 37, clientY: 160, altKey: true });
  expect(artwork).toHaveAttribute('x', '68');
});

it('applies select-all and ordering shortcuts to the eligible selection', async () => {
  const { user } = setup({ editor: true });
  const layerList = within(await screen.findByRole('region', { name: 'Layers' }));
  const logo = layerList.getByRole('button', { name: 'Logo' });
  await user.click(logo);
  fireEvent.keyDown(logo, { key: 'a', ctrlKey: true });
  expect(layerList.getAllByRole('button', { pressed: true })).toHaveLength(3);
  expect(
    layerList.getByRole('button', { name: /Editor note/, pressed: false }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Distribute horizontally' })).toBeEnabled();
  fireEvent.keyDown(logo, { key: '{', code: 'BracketLeft', ctrlKey: true, shiftKey: true });
  const stage = screen.getByRole('group', { name: 'Poster' });
  const artOrder = () =>
    Array.from(stage.querySelectorAll('[data-layer-id]'), (node) =>
      node.getAttribute('data-layer-id'),
    );
  expect(artOrder()).toEqual(['layer_bg', 'layer_triangle', 'layer_cta', 'layer_logo']);
  expect(layerList.getAllByRole('button')[0]).toHaveAccessibleName(/Editor note/);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(layerList.getAllByRole('button')[0]).toHaveAccessibleName('Logo');
});

it('keeps an edit on revision conflict and reloads the latest draft explicitly', async () => {
  const { api, user } = setup({ editor: true });
  await user.click(await screen.findByRole('button', { name: 'Call to action' }));
  const field = screen.getByRole('textbox', { name: 'Text content' });
  await waitFor(() => expect(field).not.toHaveAttribute('readonly'));
  if (!api.draft) throw new Error('Expected draft');
  api.draft = { ...api.draft, draft_revision: 5, document: poster('Newer draft') };
  fireEvent.change(field, { target: { value: 'My local edit' } });
  fireEvent.blur(field);
  expect(await screen.findByText('Save conflict')).toBeVisible();
  expect(field).toHaveValue('My local edit');
  await user.click(screen.getByRole('button', { name: 'Reload latest' }));
  expect(await screen.findByText('Latest design loaded.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Call to action' }));
  expect(screen.getByRole('textbox', { name: 'Text content' })).toHaveValue('Newer draft');
});

it('saves an immutable version and only restores after confirmation', async () => {
  const { api, user } = setup({ editor: true });
  const save = await screen.findByRole('button', { name: 'Save version' });
  await waitFor(() => expect(save).toHaveAttribute('aria-disabled', 'false'));
  await user.click(save);
  expect(await screen.findByText(/Version 2 saved. Go to Final approval/)).toBeVisible();
  expect(api.freezes).toEqual([{ expected_revision: 4 }]);
  await user.click(screen.getByText('Versions', { selector: 'summary' }));
  expect(
    within(screen.getByRole('list', { name: 'Saved versions' })).getAllByText('Export queued'),
  ).toHaveLength(2);
  const trigger = screen.getByRole('button', { name: 'Restore version 1' });
  await user.click(trigger);
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(trigger).toHaveFocus());
  await user.keyboard('{Enter}');
  const dialog = screen.getByRole('dialog', { name: 'Restore version 1?' });
  expect(api.restores).toEqual([]);
  await user.click(within(dialog).getByRole('button', { name: 'Restore version' }));
  expect(await screen.findByText('Version 1 restored to the draft.')).toBeVisible();
  expect(screen.getByText('Versions', { selector: 'summary' })).toHaveFocus();
  expect(api.restores).toEqual([{ number: 1, expected_revision: 4 }]);
  await user.click(screen.getByRole('button', { name: 'Call to action' }));
  expect(screen.getByRole('textbox', { name: 'Text content' })).toHaveValue('Original offer');
});

it('opens a view-only design with no write controls', async () => {
  const { api, user } = setup({ editor: true, viewer: true });
  expect(await screen.findByText('This design is read-only.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Call to action' }));
  expect(screen.getByRole('textbox', { name: 'Text content' })).toHaveAttribute('readonly');
  expect(screen.queryByRole('button', { name: 'Save version' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Ask AI' })).not.toBeInTheDocument();
  expect(api.saves).toEqual([]);
});

const aiRun = {
  operation_id: '019a9000-0000-7000-8000-000000000111',
  draft_revision: 4,
  state: 'succeeded',
  stage: null,
  stale: false,
  failure: null,
} satisfies Omit<DesignAiRun, 'kind' | 'result'>;

function aiComment(
  routing: Partial<
    NonNullable<Extract<DesignAiRun, { kind: 'comment' }>['result']>['routing']
  > = {},
  draft_revision = 4,
): Extract<DesignAiRun, { kind: 'comment' }> {
  return {
    ...aiRun,
    draft_revision,
    kind: 'comment',
    result: {
      routing: {
        target: 'parameter',
        layer_id: 'layer_cta',
        clarifying_question: null,
        constraint_text: '',
        ...routing,
      },
      patch:
        routing.target && routing.target !== 'parameter'
          ? null
          : {
              layer_id: 'layer_cta',
              set: { w: 170, font_size: 36 },
            },
      warnings: [],
    },
  };
}

const rewriteResult: DesignAiRun = {
  ...aiRun,
  kind: 'rewrite',
  result: {
    layer_id: 'layer_cta',
    options: [{ text: 'Book today', why: 'Gives readers a clear action.', claims_used: [] }],
    warnings: [],
  },
};

async function askAi() {
  const ai = within(await screen.findByRole('region', { name: 'Ask AI' }));
  await waitFor(() =>
    expect(ai.getByRole('textbox', { name: 'Tell the AI what to change' })).not.toHaveAttribute(
      'readonly',
    ),
  );
  return ai;
}

const maskAsset = 'asset_cutout';
const cutoutRun = {
  ...aiRun,
  kind: 'remove_background',
  result: { layer_id: 'training', mask_asset_id: maskAsset, warnings: ['training: Check edges.'] },
} satisfies DesignAiRun;

function photoPoster() {
  const document = poster();
  document.layers.push({
    ...createImageLayer(document, `asset_${approvedPhoto}`),
    id: 'training',
    name: 'Training',
  });
  return document;
}

it(
  'polls for a cutout, then applies, autosaves, undoes and restores the photo mask',
  { timeout: 12000 },
  async () => {
    const { api, user } = setup({ editor: true, document: photoPoster(), afterAiPoll: cutoutRun });
    const ai = await askAi();
    await user.click(screen.getByRole('button', { name: 'Training' }));
    await user.click(await ai.findByRole('button', { name: 'Remove background' }));
    expect(await ai.findByRole('button', { name: 'Cancel request' })).toBeEnabled();
    expect(ai.getByRole('button', { name: 'Remove background' })).toBeDisabled();
    expect(api.aiStarts).toEqual([
      { kind: 'remove_background', draft_revision: 4, layer_id: 'training' },
    ]);
    const apply = await ai.findByRole('button', { name: 'Apply cutout' }, { timeout: 4500 });
    expect(ai.getByText('Training: Check edges.')).toBeVisible();
    expect(api.saves).toHaveLength(0);
    await user.click(apply);
    const canvas = await screen.findByRole('region', { name: 'Poster canvas' });
    await waitFor(() =>
      expect(canvas.querySelector('[data-layer-id="training"] mask image')).toHaveAttribute(
        'href',
        `https://images.example.test/${maskAsset}.png`,
      ),
    );
    const savedPhoto = () => api.draft?.document.layers.find(({ id }) => id === 'training');
    await waitFor(() => {
      expect(savedPhoto()).toMatchObject({ props: { mask_asset_id: maskAsset } });
    });
    expect(ai.queryByRole('button', { name: 'Remove background' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(savedPhoto()?.props).not.toHaveProperty('mask_asset_id');
    });
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    await user.click(ai.getByRole('button', { name: 'Restore background' }));
    expect(canvas.querySelector('[data-layer-id="training"] mask')).not.toBeInTheDocument();
    expect(ai.getByText('Background restored.')).toBeVisible();
    expect(api.aiStarts).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(savedPhoto()).toMatchObject({ props: { mask_asset_id: maskAsset } });
    });
  },
);

it('offers cutouts only for eligible brand photos and allows cancelling the request', async () => {
  const document = photoPoster();
  for (const [name, assetId, role] of [
    ['Brand logo', `asset_${approvedPhoto}`, 'logo'],
    ['Generated image', candidate, 'photo'],
    ['Reference', `asset_${referencePhoto}`, 'photo'],
  ] as const) {
    document.layers.push({ ...createImageLayer(document, assetId), name, role });
  }
  const { api, user } = setup({ editor: true, document });
  const ai = await askAi();
  for (const name of ['Brand logo', 'Generated image', 'Reference', 'Call to action']) {
    await user.click(screen.getByRole('button', { name }));
    expect(ai.queryByRole('button', { name: 'Remove background' })).not.toBeInTheDocument();
  }
  await user.click(screen.getByRole('button', { name: 'Training' }));
  await user.click(await ai.findByRole('button', { name: 'Remove background' }));
  await user.click(await ai.findByRole('button', { name: 'Cancel request' }));
  expect(await ai.findByText('AI request cancelled.')).toBeVisible();
  expect(api.aiCancels).toBe(1);
  expect(api.saves).toHaveLength(0);
});

it('shows a failed cutout and prevents applying an out-of-date cutout', async () => {
  const { api, user } = setup({
    editor: true,
    document: photoPoster(),
    latestAi: { ...cutoutRun, state: 'failed', result: null, failure: 'No subject found.' },
    afterAiPoll: { ...cutoutRun, stale: true },
  });
  const ai = await askAi();
  expect(ai.getByRole('alert')).toHaveTextContent('No subject found.');
  await user.click(screen.getByRole('button', { name: 'Training' }));
  await user.click(await ai.findByRole('button', { name: 'Remove background' }));
  expect(
    await ai.findByText(
      'This suggestion is out of date. Ask again for the current design.',
      {},
      { timeout: 4500 },
    ),
  ).toBeVisible();
  expect(ai.queryByRole('button', { name: 'Apply cutout' })).not.toBeInTheDocument();
  expect(api.saves).toHaveLength(0);
});

it('reviews a cutout and restores the background from the phone drawer', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const { api, user } = setup({ editor: true, document: photoPoster(), latestAi: cutoutRun });
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Layer' }), 'training');
  const ai = within(screen.getByRole('region', { name: 'Ask AI' }));
  const apply = await ai.findByRole('button', { name: 'Apply cutout' });
  apply.focus();
  await user.keyboard('{Enter}');
  expect(ai.getByRole('heading', { name: 'Ask AI' })).toHaveFocus();
  await user.click(ai.getByRole('button', { name: 'Restore background' }));
  expect(ai.getByText('Background restored.')).toBeVisible();
  expect(api.aiStarts).toHaveLength(0);
});

it('flushes edits before a comment, polls, previews a parameter patch, applies and undoes it', async () => {
  const { api, user } = setup({ editor: true, afterAiPoll: aiComment({}, 5) });
  const ai = await askAi();
  await user.click(screen.getByRole('button', { name: 'Call to action' }));
  const text = screen.getByRole('textbox', { name: 'Text content' });
  await waitFor(() => expect(text).not.toHaveAttribute('readonly'));
  fireEvent.change(text, { target: { value: 'Book today and bring a friend' } });
  fireEvent.change(ai.getByRole('textbox'), {
    target: { value: 'Make the call to action narrower' },
  });
  await user.click(ai.getByRole('button', { name: 'Send comment' }));
  expect(await ai.findByText('Checking the result.')).toBeVisible();
  expect(api.aiStarts).toEqual([
    { kind: 'comment', draft_revision: 5, comment: 'Make the call to action narrower' },
  ]);
  const preview = await ai.findByRole(
    'group',
    { name: 'Suggested design change' },
    { timeout: 4500 },
  );
  expect(within(preview).getByRole('figure', { name: 'Before preview' })).toBeVisible();
  expect(within(preview).getByRole('figure', { name: 'After preview' })).toBeVisible();
  expect(within(preview).getByText(/Width changes from/)).toBeVisible();
  const cta = () => api.draft?.document.layers.find(({ id }) => id === 'layer_cta');
  expect(cta()?.bbox.w).not.toBe(170);
  await user.click(within(preview).getByRole('button', { name: 'Apply' }));
  expect(await ai.findByText('Design change applied.')).toBeVisible();
  await waitFor(() => {
    expect(cta()?.bbox.w).toBe(170);
  });
  expect(cta()?.props).toMatchObject({ lines: ['Book today and', 'bring a friend'] });
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => {
    expect(cta()?.bbox.w).not.toBe(170);
  });
  expect(cta()?.props).toMatchObject({ text: 'Book today and bring a friend' });
}, 8000);

it('discards a parameter suggestion without editing the draft', async () => {
  const { api, user } = setup({ editor: true, latestAi: aiComment() });
  const ai = await askAi();
  await user.click(await ai.findByRole('button', { name: 'Discard' }));
  expect(ai.getByText('Suggestion discarded.')).toBeVisible();
  expect(ai.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  expect(api.saves).toEqual([]);
});

it('continues a text comment into a prefilled rewrite, shows the reason, and applies chosen text', async () => {
  const { api, user } = setup({
    editor: true,
    latestAi: aiComment({
      target: 'text_field',
      constraint_text: 'Make the call to action clearer',
    }),
    afterAiPoll: { ...rewriteResult, operation_id: 'rewrite-result' },
  });
  const ai = await askAi();
  expect(ai.getByRole('textbox', { name: /Instructions for Call to action/ })).toHaveValue(
    'Make the call to action clearer',
  );
  await user.click(ai.getByRole('button', { name: 'Write options' }));
  expect(await ai.findByText('Checking the result.')).toBeVisible();
  expect(api.aiStarts).toEqual([
    {
      kind: 'rewrite',
      draft_revision: 4,
      layer_id: 'layer_cta',
      comment: 'Make the call to action clearer',
    },
  ]);
  expect(await ai.findByText('Gives readers a clear action.', {}, { timeout: 4500 })).toBeVisible();
  expect(api.saves).toEqual([]);
  await user.click(ai.getByRole('button', { name: 'Use option 1' }));
  expect(await ai.findByText('Rewrite applied.')).toBeVisible();
  await waitFor(() => {
    expect(api.saves[0]?.document.layers.find(({ id }) => id === 'layer_cta')?.props).toMatchObject(
      { text: 'Book today', lines: ['Book today'] },
    );
  });
}, 8000);

it('opens Rewrite for the selected text layer and can cancel the request', async () => {
  const { api, user } = setup({ editor: true });
  const ai = await askAi();
  await user.click(screen.getByRole('button', { name: 'Call to action' }));
  await user.click(await ai.findByRole('button', { name: 'Rewrite Call to action' }));
  await user.type(ai.getByRole('textbox', { name: 'Instructions for Call to action' }), 'Shorter');
  await user.click(ai.getByRole('button', { name: 'Write options' }));
  await user.click(await ai.findByRole('button', { name: 'Cancel request' }));
  expect(await ai.findByText('AI request cancelled.')).toBeVisible();
  expect(api.aiCancels).toBe(1);
  expect(api.saves).toEqual([]);
});

it('asks for confirmation of a background comment and keeps choices after selecting one', async () => {
  const first = 'asset_gen_first';
  const second = 'asset_gen_second';
  const { api, user } = setup({
    editor: true,
    latestAi: aiComment({
      target: 'background',
      layer_id: null,
      constraint_text: 'A quiet studio',
    }),
    afterAiPoll: {
      ...aiRun,
      kind: 'background',
      operation_id: 'background-result',
      result: { asset_ids: [first, second], warnings: [], needs_input: [] },
    },
  });
  const ai = await askAi();
  expect(ai.getByRole('textbox', { name: 'Background instruction' })).toHaveValue('A quiet studio');
  expect(api.aiStarts).toEqual([]);
  await user.click(ai.getByRole('button', { name: 'Generate backgrounds' }));
  expect(await ai.findByText('Checking the result.')).toBeVisible();
  expect(api.aiStarts).toEqual([
    { kind: 'background', draft_revision: 4, instruction: 'A quiet studio' },
  ]);
  const one = await ai.findByRole('button', { name: 'Background option 1' }, { timeout: 4500 });
  const two = ai.getByRole('button', { name: 'Background option 2' });
  await waitFor(() => expect(one).toBeEnabled());
  expect(api.saves).toEqual([]);
  await user.click(one);
  expect(one).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() => {
    expect(api.draft?.draft_revision).toBe(5);
  });
  expect(two).toBeEnabled();
  await user.click(two);
  expect(two).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(one).toHaveAttribute('aria-pressed', 'true');
  expect(two).toBeEnabled();
}, 8000);

it('starts a new background directly and explains missing information', async () => {
  const { user } = setup({
    editor: true,
    afterAiPoll: {
      ...aiRun,
      kind: 'background',
      state: 'failed',
      result: { asset_ids: [], warnings: [], needs_input: ['Which studio should appear?'] },
    },
  });
  const ai = await askAi();
  await user.click(ai.getByRole('button', { name: 'New background' }));
  await user.type(ai.getByRole('textbox', { name: 'Background instruction' }), 'Our studio');
  await user.click(ai.getByRole('button', { name: 'Generate backgrounds' }));
  expect(await ai.findByText('Which studio should appear?', {}, { timeout: 4500 })).toBeVisible();
  expect(ai.queryByRole('button', { name: 'Background option 1' })).not.toBeInTheDocument();
}, 8000);

it('explains a caption route and opens Caption review directly', async () => {
  const { user } = setup({
    editor: true,
    latestAi: aiComment({ target: 'caption', layer_id: null }),
  });
  const ai = await askAi();
  expect(ai.getByText(/cancels the current caption approval/)).toBeVisible();
  await user.click(ai.getByRole('link', { name: 'Open Caption review' }));
  expect(await screen.findByRole('button', { name: 'Caption review' })).toHaveAttribute(
    'aria-current',
    'step',
  );
});

it('asks a clarifying question and takes an answer as a new comment', async () => {
  const { api, user } = setup({
    editor: true,
    latestAi: aiComment({
      target: 'ambiguous',
      layer_id: null,
      clarifying_question: 'Which title?',
    }),
  });
  const ai = await askAi();
  expect(ai.getByText('Which title?')).toBeVisible();
  await user.type(ai.getByRole('textbox'), 'Move the headline to the left');
  await user.click(ai.getByRole('button', { name: 'Send comment' }));
  expect(await ai.findByText('Checking the result.')).toBeVisible();
  expect(api.aiStarts).toEqual([
    { kind: 'comment', draft_revision: 4, comment: 'Move the headline to the left' },
  ]);
});

it('disables a rewrite marked stale by the server', async () => {
  setup({ editor: true, latestAi: { ...rewriteResult, stale: true } });
  const ai = await askAi();
  expect(ai.getByText(/suggestion is out of date/)).toBeVisible();
  expect(ai.getByRole('button', { name: 'Use option 1' })).toBeDisabled();
});

it('marks a suggestion stale while its target is being edited locally', async () => {
  const { api, user } = setup({ editor: true, latestAi: rewriteResult });
  const ai = await askAi();
  const useOption = await ai.findByRole('button', { name: 'Use option 1' });
  await waitFor(() => expect(useOption).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Call to action' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Text content' }), {
    target: { value: 'Changed locally' },
  });
  expect(ai.getByText(/suggestion is out of date/)).toBeVisible();
  expect(useOption).toBeDisabled();
  expect(api.saves).toEqual([]);
});

it('resumes polling a run already in progress when the editor loads', async () => {
  const result = aiComment();
  const { api } = setup({
    editor: true,
    latestAi: { ...result, state: 'queued', result: null },
  });
  const ai = within(await screen.findByRole('region', { name: 'Ask AI' }));
  expect(await ai.findByText('AI request queued.')).toBeVisible();
  api.afterAiPoll = result;
  expect(await ai.findByRole('figure', { name: 'After preview' }, { timeout: 4500 })).toBeVisible();
  expect(api.aiStarts).toEqual([]);
  expect(api.saves).toEqual([]);
}, 8000);

it('adds, renames, reorders, duplicates, hides, locks and removes a layer', async () => {
  const { user } = setup({ editor: true });
  const add = await screen.findByRole('toolbar', { name: 'Add layer' });
  await user.click(within(add).getByRole('button', { name: 'Ribbon' }));
  const layers = screen.getByRole('region', { name: 'Layers' });
  const ribbon = within(layers).getByRole('button', { name: 'Ribbon' });
  expect(ribbon).toHaveAttribute('aria-pressed', 'true');
  await user.dblClick(ribbon);
  const name = within(layers).getByRole('textbox', { name: 'Rename layer' });
  await user.clear(name);
  await user.type(name, 'Offer ribbon{Enter}');
  const handle = within(layers).getByRole('button', { name: 'Reorder Offer ribbon' });
  await user.click(handle);
  await user.keyboard('{ArrowDown}');
  expect(within(layers).getAllByRole('listitem')[1]).toHaveTextContent('Offer ribbon');
  await user.click(within(layers).getByRole('button', { name: 'Duplicate' }));
  expect(within(layers).getAllByRole('button', { name: 'Offer ribbon' })).toHaveLength(2);
  await user.click(within(layers).getByRole('button', { name: 'Hide' }));
  expect(within(layers).getByRole('button', { name: 'Offer ribbon Hidden' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.click(within(layers).getByRole('button', { name: 'Show' }));
  await user.click(within(layers).getByRole('button', { name: 'Lock' }));
  expect(within(layers).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  await user.click(within(layers).getByRole('button', { name: 'Unlock' }));
  await user.click(within(layers).getByRole('button', { name: 'Delete' }));
  expect(within(layers).getAllByRole('button', { name: 'Offer ribbon' })).toHaveLength(1);
});

it('keeps keyboard focus in the editor after dismissing the image picker or deleting a layer', async () => {
  const { user } = setup({ editor: true });
  const tools = within(await screen.findByRole('toolbar', { name: 'Add layer' }));
  tools.getByRole('button', { name: 'Text' }).focus();
  await user.keyboard('{ArrowRight}');
  const addImage = tools.getByRole('button', { name: 'Add image' });
  expect(addImage).toHaveFocus();
  expect(addImage).toHaveAttribute('tabindex', '0');
  expect(tools.getByRole('button', { name: 'Text' })).toHaveAttribute('tabindex', '-1');
  await user.keyboard('{Enter}');
  const dialog = within(screen.getByRole('dialog', { name: 'Add image' }));
  await user.click(dialog.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(addImage).toHaveFocus());

  const layers = within(screen.getByRole('region', { name: 'Layers' }));
  const logo = layers.getByRole('button', { name: 'Logo' });
  await user.click(logo);
  await user.keyboard('{Delete}');
  expect(logo).not.toBeInTheDocument();
  const cta = layers.getByRole('button', { name: 'Call to action' });
  expect(cta).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.click(layers.getByRole('button', { name: 'Delete' }));
  expect(cta).not.toBeInTheDocument();
  expect(layers.getByRole('button', { name: 'Editor note Hidden' })).toHaveFocus();
});

it('offers light editing and saves the latest changes from the phone drawer', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const { api, user } = setup({ editor: true });
  api.generation = {
    operation_id: crypto.randomUUID(),
    state: 'succeeded',
    stage: null,
    proposal_state: 'applied',
    result: {
      background_candidates: [candidate],
      warnings: [],
      needs_input: [],
      poster_copy: null,
    },
    failure: null,
  };
  const layer = await screen.findByRole('combobox', { name: 'Layer' });
  const stage = screen.getByRole('group', { name: 'Poster' });
  expect(screen.queryByRole('toolbar', { name: 'Add layer' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Logo' })).toBeInTheDocument();
  await user.selectOptions(layer, 'layer_bg');
  const background = await screen.findByRole('button', { name: 'Background option 1' });
  await waitFor(() => expect(background).toBeEnabled());
  await user.click(background);
  expect(background).toHaveAttribute('aria-pressed', 'true');

  await user.selectOptions(layer, 'layer_cta');
  expect(screen.getByText('Call to action selected.')).toHaveAttribute('role', 'status');
  expect(screen.queryByRole('spinbutton', { name: 'Font size (px)' })).not.toBeInTheDocument();
  const field = screen.getByRole('textbox', { name: 'Text content' });
  await waitFor(() => {
    expect(field).not.toHaveAttribute('readonly');
  });
  await user.click(field);
  fireEvent.change(field, { target: { value: 'New text on mobile' } });
  await user.click(screen.getByRole('button', { name: 'Move right' }));
  const art = stage.querySelector('[data-layer-id="layer_cta"] text');
  expect(art).toHaveAttribute('x', '110');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(art).toHaveAttribute('x', '100');
  await user.click(screen.getByRole('button', { name: 'Redo' }));
  expect(art).toHaveAttribute('x', '110');

  fireEvent.pointerDown(stage, {
    pointerId: 1,
    pointerType: 'touch',
    button: 0,
    clientX: 20,
    clientY: 160,
  });
  fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 30, clientY: 160 });
  expect(art).toHaveAttribute('x', '110');
  const drag = stage.querySelector('[data-layer-drag]');
  if (!drag) throw new Error('Expected a selected layer drag surface');
  fireEvent.pointerDown(drag, {
    pointerId: 2,
    pointerType: 'touch',
    button: 0,
    clientX: 50,
    clientY: 160,
  });
  fireEvent.pointerUp(stage, {
    pointerId: 2,
    pointerType: 'touch',
    clientX: 70,
    clientY: 160,
    altKey: true,
  });
  expect(art).toHaveAttribute('x', '160');
  await user.click(screen.getByRole('button', { name: 'Hide layer' }));
  expect(art).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show layer' }));
  expect(stage.querySelector('[data-layer-id="layer_cta"] text')).toHaveTextContent(
    'New text on mobile',
  );

  await user.click(screen.getByRole('button', { name: 'Save version' }));
  expect(await screen.findByText(/Version 2 saved/)).toBeVisible();
  await waitFor(() => {
    expect(api.freezes).toEqual([{ expected_revision: api.draft?.draft_revision }]);
    expect(api.draft?.document.layers.find(({ id }) => id === 'layer_cta')).toMatchObject({
      bbox: { x: 160 },
      hidden: false,
      props: { text: 'New text on mobile' },
    });
    expect(api.draft?.document.layers[0]).toMatchObject({
      locked: true,
      props: { asset_id: candidate },
    });
  });
});

it('names the layer in AI warnings instead of showing its ID', async () => {
  setup({
    editor: true,
    latestAi: {
      ...rewriteResult,
      result: { ...rewriteResult.result, warnings: ['layer_cta: text contrast is below 4.5:1.'] },
    } as DesignAiRun,
  });
  const ai = await askAi();
  expect(await ai.findByText('Call to action: text contrast is below 4.5:1.')).toBeVisible();
});
