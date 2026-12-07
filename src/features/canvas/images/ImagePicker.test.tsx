import { webcrypto } from 'node:crypto';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../../api/ApiProvider';
import type { SourceFile, SourceUpload } from '../../../api/assets';
import { createApiClient } from '../../../api/client';
import type { SourceUsage, UsageDecision, UsageWrite } from '../../../api/sourceUsage';
import { brandId, sourceFile, sourceRevision } from '../../../test/ingestionFixtures';
import { photoAssetId } from '../../assets/postPhotos';
import { ImagePicker } from './ImagePicker';

const filesPath = `/brands/${brandId}/files`;
const photo: SourceFile = { ...sourceFile, kind: 'photo', name: 'Studio.png' };
const time = photo.created_at;

function decision(file: SourceFile, patch: Partial<UsageDecision> = {}): UsageDecision {
  return {
    brand_id: file.brand_id,
    file_id: file.id,
    source_revision: file.current_revision ?? 1,
    decision: 'use_in_posts',
    rights_confirmed: true,
    people_present: false,
    people_consent: null,
    revision: 1,
    reuse: null,
    avoid: null,
    created_at: time,
    updated_at: time,
    ...patch,
  };
}

function links(ids: string[]) {
  return Response.json({
    assets: ids.map((asset_id) => ({
      asset_id,
      width: null,
      height: null,
      expires_in: 300,
      content_type: 'image/png',
      download_url: `https://storage.test/${asset_id}.png`,
    })),
  });
}

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

function setup(handle: (request: Request, url: URL) => Response | Promise<Response>) {
  const onChoose = vi.fn();
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    return handle(input, new URL(input.url));
  });
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <ImagePicker
        brandId={brandId}
        title="Add image"
        onClose={vi.fn()}
        onChoose={onChoose}
        onUnsavedChange={vi.fn()}
      />
    </ApiProvider>,
  );
  return { user: userEvent.setup(), onChoose };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows thumbnails and searches only stored, eligible photos owned by this brand', async () => {
  const reference = { ...photo, id: 'reference', name: 'Reference.png' };
  const noConsent = { ...photo, id: 'no-consent', name: 'Portrait.png' };
  const pending = { ...photo, id: 'pending', name: 'Pending.png', current_revision: null };
  const older = { ...photo, id: 'older', name: 'Older.png' };
  const other = { ...photo, id: 'other', name: 'Other brand.png', brand_id: 'another-brand' };
  const archived = { ...photo, id: 'archived', name: 'Archived.png', archived: true };
  const usages = new Map([
    [photo.id, decision(photo)],
    [reference.id, decision(reference, { decision: 'reference_only' })],
    [noConsent.id, decision(noConsent, { people_present: true, people_consent: 'unknown' })],
    [older.id, decision(older, { source_revision: 1 })],
  ]);
  const { user, onChoose } = setup((_request, url) => {
    if (url.pathname === filesPath) {
      return Response.json({
        files: [
          { ...sourceFile, id: 'document' },
          photo,
          reference,
          noConsent,
          pending,
          older,
          other,
          archived,
        ],
      });
    }
    if (url.pathname.endsWith('/usage')) {
      const usage = usages.get(url.pathname.split('/')[4] ?? '');
      expect(usage).toBeDefined();
      return Response.json({ usage, ai_people_present: null } satisfies Partial<SourceUsage>);
    }
    if (url.pathname.endsWith('/design-assets')) {
      expect(url.searchParams.get('ids')).toBe(photoAssetId(photo.id));
      return links([photoAssetId(photo.id)]);
    }
    throw new Error(`Unexpected request: ${url.pathname}`);
  });
  const list = await screen.findByRole('list', { name: 'Photos eligible for posts' });
  expect(within(list).getAllByRole('button')).toHaveLength(1);
  expect(list.querySelector('img')).toHaveAttribute(
    'src',
    `https://storage.test/${photoAssetId(photo.id)}.png`,
  );
  for (const reason of [
    'Marked Reference only.',
    'Confirm consent or record that no people are present.',
    'The upload has not finished storing.',
    'Review usage for this version before using it in posts.',
  ])
    expect(screen.getByText(reason)).toBeVisible();
  expect(screen.queryByText(other.name)).not.toBeInTheDocument();
  expect(screen.queryByText(archived.name)).not.toBeInTheDocument();
  const search = screen.getByRole('searchbox');
  await user.type(search, 'portrait');
  expect(screen.getByText('No eligible photos match your search.')).toBeVisible();
  await user.clear(search);
  await user.type(search, 'STUDIO');
  await user.click(screen.getByRole('button', { name: photo.name }));
  expect(onChoose).toHaveBeenCalledExactlyOnceWith(photoAssetId(photo.id), photo.name);
});

it('offers an uploaded photo after storage and after the shared rights and consent review', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('isSecureContext', true);
  const put = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', put);
  const file = { ...photo, name: 'New studio.png', current_revision: 1 };
  const upload: SourceUpload = {
    file: { ...file, current_revision: null },
    revision: {
      ...sourceRevision,
      revision: 1,
      original_filename: file.name,
      processing_state: 'pending',
      mime_type: null,
    },
    upload_url: 'https://storage.test/upload',
    expires_in: 300,
  };
  const storedRevision = { ...upload.revision, processing_state: 'stored', mime_type: 'image/png' };
  let stored = false;
  let finish!: () => void;
  const complete = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let usage: UsageDecision | null = null;
  const { user, onChoose } = setup(async (request, url) => {
    const path = url.pathname;
    if (path === filesPath) {
      if (request.method === 'POST') {
        expect(await request.json()).toMatchObject({ kind: 'photo', name: file.name });
        return Response.json(upload, { status: 201 });
      }
      return Response.json({ files: stored ? [file] : [] });
    }
    if (path.endsWith('/complete')) {
      await complete;
      stored = true;
      return Response.json(storedRevision);
    }
    if (path.endsWith(`/${file.id}`)) return Response.json({ file, revisions: [storedRevision] });
    if (path.endsWith('/photo-description')) return Response.json({ photo_description: null });
    if (path.endsWith('/usage')) {
      if (request.method === 'PUT') {
        const values = (await request.json()) as UsageWrite;
        expect(values).toMatchObject({
          expected_revision: null,
          rights_confirmed: true,
          people_present: true,
          people_consent: 'yes',
        });
        usage = decision(file, values);
        return Response.json(usage);
      }
      return Response.json({ usage, ai_people_present: true } satisfies SourceUsage);
    }
    if (path.endsWith('/design-assets')) {
      expect(stored && usage?.decision === 'use_in_posts').toBe(true);
      return links([photoAssetId(file.id)]);
    }
    throw new Error(`Unexpected request: ${path}`);
  });

  await user.click(screen.getByRole('button', { name: 'Upload photo' }));
  await user.upload(
    screen.getByLabelText('Choose files'),
    new File(['image'], file.name, { type: 'image/png' }),
  );
  await user.click(screen.getByRole('button', { name: 'Upload photo' }));
  await screen.findByText('Verifying uploaded bytes…');
  expect(put).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: file.name })).not.toBeInTheDocument();
  finish();

  const decisionField = await screen.findByLabelText('Usage decision');
  const review = screen.getByRole('dialog', { name: /Review usage/ });
  await user.selectOptions(decisionField, 'use_in_posts');
  await user.click(within(review).getByLabelText('Rights confirmed'));
  await user.selectOptions(within(review).getByLabelText('Are people present?'), 'yes');
  expect(onChoose).not.toHaveBeenCalled();
  await user.selectOptions(
    within(review).getByLabelText('Do we have permission to show them?'),
    'yes',
  );
  await user.click(within(review).getByRole('button', { name: 'Save usage decision' }));
  await user.click(await screen.findByRole('button', { name: file.name }));
  expect(onChoose).toHaveBeenCalledExactlyOnceWith(photoAssetId(file.id), file.name);
});
