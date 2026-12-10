import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { type ApproveFinalPost, type FinalApprovalReview } from '../../api/finalApproval';
import { appRoutes } from '../../app/router';
import { postDesignPath, postPath, type PostStage } from '../../app/routes';
import { testPost, testVersion } from '../../test/contentFixtures';
import { fakeContentApi } from '../../test/fakeContentApi';
import { createImageLayer, type DesignDocument } from '../canvas/model';
import { testDocument } from '../canvas/testDocument';
import { preloadPostRoutes } from '../../test/lazyRoutes';
import { queryKeys } from '../../api/queryKeys';

beforeAll(preloadPostRoutes);

const caption = {
  revision_id: '019a9000-0000-7000-8000-000000000123',
  text: 'Try a morning session.\n\n  Book your spot today. #Training',
};
const png = 'https://storage.test/preview.png';
const download = 'https://storage.test/download.png';
const approvedAt = '2026-12-03T23:30:00Z';
const candidate = {
  version_number: 2,
  caption,
  changed_text: [
    { layer_id: 'layer_headline', text: 'Two classes for the price of one' },
    { layer_id: 'layer_cta', text: 'Weekdays only' },
  ],
  render: { state: 'succeeded', failure: null, download_url: png },
} satisfies FinalApprovalReview['candidate'];
const review = {
  status: 'none',
  approval: null,
  candidate,
  blockers: [],
} satisfies FinalApprovalReview;
const exportBlocker = {
  code: 'RENDER_NOT_READY',
  message: 'The saved design must have a successful PNG export.',
} as const;

beforeEach(() => {
  // The canvas stage lays out poster text, so give it a measuring context.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    font: '',
    measureText: (text: string) => ({ width: text.length * 12 }),
  } as CanvasRenderingContext2D);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function cleanVersion(): DesignDocument {
  const document = testDocument();
  document.layers = [
    document.layers[0],
    {
      ...createImageLayer(document, 'asset_logo'),
      role: 'logo',
      bbox: { x: 850, y: 1170, w: 140, h: 60 },
    },
  ];
  return document;
}

function setup(
  initial: FinalApprovalReview = review,
  hasDesign = true,
  frozen = cleanVersion(),
  stage: PostStage = 'brief',
) {
  const post = { ...testPost(), state: 'design_editing' as const };
  const slug = 'el-os';
  const content = fakeContentApi([testVersion(1)], [post]);
  const queryClient = createQueryClient();
  const api = {
    review: initial,
    onApprove: () => true,
    onDownload: () => true,
    approvals: [] as ApproveFinalPost[],
    retries: [] as string[],
    downloads: 0,
    checkedVersions: [] as number[],
  };
  const base = `/brands/${post.brand_id}/posts/${post.id}`;
  const fetch: typeof globalThis.fetch = async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    const path = new URL(input.url).pathname;
    if (path === `${base}/design` && hasDesign) {
      return Response.json({
        draft_revision: 4,
        caption_revision_id: caption.revision_id,
        caption_changed: false,
        versions: [],
        document: testDocument(),
      });
    }
    const version = path.match(/\/design\/versions\/(\d+)$/u);
    if (version) {
      const number = Number(version[1]);
      api.checkedVersions.push(number);
      return Response.json({ number, document: frozen });
    }
    if (path === `/brands/${post.brand_id}/design-assets`) {
      return Response.json({ assets: [] });
    }
    if (path === `${base}/final-approval`) {
      if (input.method === 'GET') return Response.json(api.review);
      const body = (await input.json()) as ApproveFinalPost;
      api.approvals.push(body);
      if (!api.onApprove()) {
        return conflict('REVISION_CONFLICT', 'The design or caption changed after it was loaded.');
      }
      api.review = {
        ...api.review,
        status: 'approved',
        approval: {
          approved_at: approvedAt,
          caption_revision_id: body.caption_revision_id,
          version_number: body.version_number,
          tags: body.tags,
        },
      };
      return Response.json(api.review);
    }
    if (path === `${base}/final-approval/download`) {
      api.downloads += 1;
      if (!api.onDownload()) return conflict('FINAL_APPROVAL_REQUIRED', 'Approve the post first.');
      return Response.json({ download_url: download, file_name: 'spring-trial.png' });
    }
    if (path === `${base}/design/versions/2/render` && input.method === 'POST') {
      api.retries.push(path);
      const queued = { state: 'queued', failure: null } as const;
      api.review = {
        ...review,
        candidate: { ...candidate, render: queued },
        blockers: [exportBlocker],
      };
      return Response.json(queued, { status: 202 });
    }
    return content.fetch(input);
  };
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [postPath(slug, post.id, stage)],
  });
  render(
    <ApiProvider client={createApiClient('http://api.test', fetch)} queryClient={queryClient}>
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.finalApproval({ brandId: post.brand_id, postId: post.id }),
    });
  return { api, post, slug, refresh, router, user: userEvent.setup() };
}

function conflict(code: string, message: string) {
  return Response.json({ error: { code, message, request_id: 'approval-test' } }, { status: 409 });
}

async function openApproval(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Final approval' }));
  return screen.getByRole('region', { name: 'Final approval' });
}

async function checkReview(user: ReturnType<typeof userEvent.setup>) {
  const image = await screen.findByRole('img', { name: 'Exported poster for Spring trial' });
  fireEvent.load(image);
  await user.click(screen.getByRole('checkbox', { name: 'The caption and claims are OK' }));
  await user.click(screen.getByRole('checkbox', { name: 'The design, text and logo are OK' }));
  await screen.findByText('No design warnings.');
}

it('checks the frozen candidate and requires acknowledgement of its warnings', async () => {
  const frozen = cleanVersion();
  frozen.layers = [frozen.layers[0]];
  const { api, user } = setup(
    { ...review, candidate: { ...candidate, changed_text: [] } },
    true,
    frozen,
  );
  const stage = within(await openApproval(user));
  fireEvent.load(await stage.findByRole('img'));
  await user.click(stage.getByRole('checkbox', { name: 'The caption and claims are OK' }));
  await user.click(stage.getByRole('checkbox', { name: 'The design, text and logo are OK' }));
  expect(await stage.findByText('The design has no visible logo.')).toBeVisible();
  expect(api.checkedVersions).toEqual([2]);
  const approve = stage.getByRole('button', { name: 'Approve post' });
  expect(approve).toBeDisabled();
  await user.click(stage.getByRole('checkbox', { name: 'I have seen these warnings' }));
  expect(approve).toBeEnabled();
  await user.click(approve);
  await waitFor(() => {
    expect(api.approvals).toHaveLength(1);
  });
});

it('reviews the exported PNG and exact caption, acknowledges every edit, approves and downloads', async () => {
  const { api, user } = setup();
  const stage = within(await openApproval(user));
  expect(await stage.findByRole('img')).toHaveAttribute('src', png);
  expect(stage.getByText(/Try a morning session/).textContent).toBe(caption.text);
  expect(stage.getByText(/Nobody has fact-checked this text/)).toBeVisible();
  expect(stage.getByText('Weekdays only', { selector: 'mark' })).toBeVisible();

  const approve = stage.getByRole('button', { name: 'Approve post' });
  expect(approve).toBeDisabled();
  await checkReview(user);
  await user.click(stage.getByRole('checkbox', { name: /Two classes for the price of one/ }));
  expect(approve).toBeDisabled();
  await user.click(stage.getByRole('checkbox', { name: /Weekdays only/ }));
  expect(approve).toBeEnabled();

  const tags = stage.getByRole('textbox', { name: 'Tags (optional)' });
  fireEvent.change(tags, { target: { value: '💪'.repeat(41) } });
  expect(tags).toHaveAttribute('aria-invalid', 'true');
  expect(approve).toBeDisabled();
  fireEvent.change(tags, { target: { value: Array(11).fill('training').join(', ') } });
  expect(stage.getByRole('alert')).toHaveTextContent('Use up to 10 tags');
  expect(approve).toBeDisabled();
  await user.clear(tags);
  await user.type(tags, 'Training, Spring trial');
  await user.click(approve);
  expect(await stage.findByRole('status')).toHaveTextContent(/Approved on .*2026/);
  expect(stage.getByText(/Dec 3, 2026/)).toHaveAttribute('datetime', approvedAt);
  expect(within(stage.getByRole('list', { name: 'Tags' })).getByText('Spring trial')).toBeVisible();
  expect(api.approvals).toEqual([
    {
      version_number: 2,
      caption_revision_id: caption.revision_id,
      caption_checked: true,
      design_checked: true,
      acknowledged_layer_ids: ['layer_headline', 'layer_cta'],
      tags: ['Training', 'Spring trial'],
    },
  ]);

  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.href).toBe(download);
    expect(this.download).toBe('spring-trial.png');
  });
  await user.click(stage.getByRole('button', { name: 'Download PNG' }));
  expect(api.downloads).toBe(1);
  expect(click).toHaveBeenCalledOnce();
});

it('explains blockers and directs the reviewer to the editor, caption review, facts and files', async () => {
  const { user, slug, post } = setup({
    ...review,
    blockers: [
      {
        code: 'UNSAVED_DESIGN_CHANGES',
        message: 'Save the latest design changes as a new version.',
      },
      { code: 'CAPTION_NOT_APPROVED', message: 'Approve the current caption first.' },
      {
        code: 'INELIGIBLE_SOURCE',
        message: 'A fact or file used by this post can no longer be used.',
      },
    ],
  });
  const stage = within(await openApproval(user));
  expect(await stage.findByText('Save the latest design changes as a new version.')).toBeVisible();
  expect(await stage.findByRole('link', { name: 'Open editor' })).toHaveAttribute(
    'href',
    postDesignPath(slug, post.id, 'approval'),
  );
  expect(stage.getByRole('link', { name: 'Review facts' })).toHaveAttribute(
    'href',
    expect.stringContaining('tab=evidence'),
  );
  expect(stage.getByRole('link', { name: 'Review files' })).toHaveAttribute(
    'href',
    expect.stringContaining('/asset-library'),
  );
  expect(stage.getByRole('heading', { name: 'Caption saved with this version' })).toBeVisible();
  await checkReview(user);
  await user.click(stage.getByRole('checkbox', { name: /Two classes for the price of one/ }));
  await user.click(stage.getByRole('checkbox', { name: /Weekdays only/ }));
  expect(stage.getByRole('button', { name: 'Approve post' })).toBeDisabled();
  await user.click(stage.getByRole('button', { name: 'Go to caption review' }));
  expect(screen.getByRole('button', { name: 'Caption review' })).toHaveFocus();
});

it('opens the visual step when there is no design version to approve', async () => {
  const { user } = setup(
    {
      ...review,
      candidate: null,
      blockers: [
        { code: 'NO_VERSION', message: 'Save a design version before approving this post.' },
      ],
    },
    false,
  );
  const stage = within(await openApproval(user));
  expect(await stage.findByRole('button', { name: 'Approve post' })).toBeDisabled();
  await user.click(stage.getByRole('button', { name: 'Go to editable canvas' }));
  expect(screen.getByRole('heading', { name: 'Visual' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Editable canvas' })).toHaveFocus();
});

it('retries a failed export and polls until the PNG is ready', async () => {
  const { api, user } = setup({
    ...review,
    candidate: {
      ...candidate,
      render: { state: 'failed', failure: 'A font could not be loaded.' },
    },
    blockers: [exportBlocker],
  });
  const stage = within(await openApproval(user));
  expect(await stage.findByRole('status')).toHaveTextContent('A font could not be loaded.');
  await user.click(stage.getByRole('button', { name: 'Try export again' }));
  expect(await stage.findByText('PNG export is queued.')).toBeVisible();
  expect(api.retries).toHaveLength(1);
  api.review = {
    ...review,
    candidate: { ...candidate, render: { state: 'running', failure: null } },
    blockers: [exportBlocker],
  };
  expect(await stage.findByText('Exporting PNG…', {}, { timeout: 3600 })).toBeVisible();
  api.review = review;
  expect(await stage.findByRole('img', {}, { timeout: 3600 })).toHaveAttribute('src', png);
}, 10000);

it('refreshes after a 409 and asks for fresh checks on the changed candidate', async () => {
  const { api, user } = setup({ ...review, candidate: { ...candidate, changed_text: [] } });
  const stage = within(await openApproval(user));
  await checkReview(user);
  api.onApprove = () => {
    api.review = {
      ...review,
      candidate: {
        ...candidate,
        version_number: 3,
        caption: { ...caption, text: 'The latest approved caption.' },
      },
    };
    return false;
  };
  await user.click(stage.getByRole('button', { name: 'Approve post' }));
  expect(await stage.findByRole('alert')).toHaveTextContent('The design or caption changed');
  expect(await stage.findByText('The latest approved caption.')).toBeVisible();
  expect(stage.getByRole('heading', { name: /Version 3/ })).toBeVisible();
  for (const checkbox of stage.getAllByRole('checkbox')) expect(checkbox).not.toBeChecked();
  expect(stage.getByRole('button', { name: 'Approve post' })).toBeDisabled();
});

it.each([
  ['version', { ...candidate, version_number: 3 }],
  ['caption', { ...candidate, caption: { ...caption, revision_id: crypto.randomUUID() } }],
] as const)(
  'clears all confirmations when the candidate %s changes on refresh',
  async (_, next) => {
    const { api, refresh, user } = setup();
    const stage = within(await openApproval(user));
    await checkReview(user);
    await user.click(stage.getByRole('checkbox', { name: /Two classes for the price of one/ }));
    await user.click(stage.getByRole('checkbox', { name: /Weekdays only/ }));
    expect(stage.getByRole('button', { name: 'Approve post' })).toBeEnabled();
    api.review = { ...review, candidate: next };
    await act(refresh);
    await waitFor(() => {
      for (const checkbox of stage.getAllByRole('checkbox')) expect(checkbox).not.toBeChecked();
      expect(stage.getByRole('button', { name: 'Approve post' })).toBeDisabled();
    });
  },
);

it('reports that a later change cancelled approval when the download is refused', async () => {
  const approval = {
    version_number: 2,
    caption_revision_id: caption.revision_id,
    tags: [],
    approved_at: approvedAt,
  };
  const { api, user } = setup({ ...review, status: 'approved', approval });
  const stage = within(await openApproval(user));
  api.onDownload = () => {
    api.review = { ...review, status: 'cancelled', approval };
    return false;
  };
  await user.click(await stage.findByRole('button', { name: 'Download PNG' }));
  expect(
    await stage.findByText('A later change cancelled the previous final approval.'),
  ).toBeVisible();
  expect(stage.queryByRole('button', { name: 'Download PNG' })).not.toBeInTheDocument();
  expect(stage.getByRole('button', { name: 'Approve post' })).toBeDisabled();
});

it('keeps the post stage in the URL, so Back and reload return to it', async () => {
  const { router, user } = setup();
  await openApproval(user);
  expect(router.state.location.search).toBe('?stage=approval');
  await user.click(screen.getByRole('button', { name: 'Editable canvas' }));
  expect(router.state.location.search).toBe('?stage=canvas');
  await act(() => router.navigate(-1));
  expect(
    screen.getByRole('button', { name: 'Final approval', current: 'step' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Final approval' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Content brief' }));
  expect(router.state.location.search).toBe('');
});

it.each([
  ['approval', 'Final approval'],
  ['canvas', 'Editable canvas'],
  ['caption', 'Caption review'],
] as const)('opens the %s stage from a link', async (stage, label) => {
  setup(review, true, cleanVersion(), stage);
  expect(await screen.findByRole('button', { name: label, current: 'step' })).toBeInTheDocument();
});
