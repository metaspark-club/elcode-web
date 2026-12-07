import { webcrypto } from 'node:crypto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import type { SourceFile, SourceRevision, SourceUpload } from '../../api/assets';
import { createApiClient } from '../../api/client';
import { CurrentBrandProvider } from '../../app/CurrentBrand';
import { AssetLibrary } from './AssetLibrary';
import { trainingPhotoProposal } from '../../test/knowledgeFixtures';
import { testCatalog } from '../strategy/testCatalog';
import { WorkspaceTimeZone } from '../../test/workspaceTimeZone';

const brand = {
  id: 'brand-one',
  slug: 'brand-one',
  name: 'Brand One',
  created_at: '2026-11-24T00:00:00Z',
};
const time = '2026-11-24T00:00:00Z';
const filesPath = `/brands/${brand.id}/files`;
const guide: SourceFile = {
  id: 'guide',
  brand_id: brand.id,
  kind: 'document',
  name: 'Brand guide.pdf',
  archived: false,
  current_revision: 1,
  created_at: time,
  updated_at: time,
};
const photo: SourceFile = { ...guide, id: 'photo', kind: 'photo', name: 'Studio.jpg' };
const photoDownload = `${filesPath}/${photo.id}/revisions/1/download`;
const note: SourceFile = { ...guide, id: 'note', kind: 'note', name: 'Meeting notes' };
const revision: SourceRevision = {
  id: 'v1',
  file_id: guide.id,
  revision: 1,
  original_filename: guide.name,
  mime_type: 'application/pdf',
  size_bytes: 22,
  processing_state: 'stored',
  sha256: 'a'.repeat(64),
  replacement_text: null,
  created_at: time,
  updated_at: time,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function apiError(status: number, message: string, code = 'REJECTED') {
  return Response.json({ error: { code, message, request_id: 'asset-test' } }, { status });
}

function renderLibrary(handle: (request: Request, url: URL) => Response | Promise<Response>) {
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    const url = new URL(input.url);
    if (url.pathname === '/strategy/questions') return Response.json(testCatalog);
    if (url.pathname.endsWith('/strategy/answers')) return Response.json({ answers: [] });
    expect(url.pathname).toMatch(new RegExp(`^/brands/${brand.id}/(files|notes)(/|$)`));
    return handle(input, url);
  });
  const user = userEvent.setup({ applyAccept: false });
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <CurrentBrandProvider brand={brand}>
        <MemoryRouter>
          <AssetLibrary />
        </MemoryRouter>
      </CurrentBrandProvider>
    </ApiProvider>,
    { wrapper: WorkspaceTimeZone },
  );
  return { user, fetcher };
}

function signedLink(attempt: number, expiresIn = 300) {
  return Response.json({
    download_url: `https://storage.test/studio-${String(attempt)}.jpg`,
    expires_in: expiresIn,
  });
}

it('requests a photo link on intersection and shows the icon until the image loads', async () => {
  let intersect: (() => void) | undefined;
  const observe = vi.fn();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = () => {
          callback([{ isIntersecting: true }]);
        };
      }
      observe = observe;
      disconnect() {}
    },
  );
  const link = deferred<Response>();
  const { fetcher } = renderLibrary((_request, url) =>
    url.pathname === filesPath ? Response.json({ files: [photo, guide] }) : link.promise,
  );
  expect(await screen.findByText('JPG')).toBeVisible();
  expect(screen.getByText('PDF')).toBeVisible();
  expect(observe).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledTimes(1);
  act(() => intersect?.());
  await waitFor(() => {
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  expect(screen.getByText('JPG')).toBeVisible();
  const request = fetcher.mock.calls[1]?.[0];
  expect(request instanceof Request && new URL(request.url).pathname).toBe(photoDownload);
  link.resolve(signedLink(1));
  const image = await screen.findByAltText(photo.name);
  expect(image).toHaveAttribute('src', 'https://storage.test/studio-1.jpg');
  expect(image).not.toBeVisible();
  expect(screen.getByText('JPG')).toBeVisible();
  fireEvent.load(image);
  expect(screen.getByRole('img', { name: photo.name })).toBeVisible();
  expect(screen.queryByText('JPG')).not.toBeInTheDocument();
  expect(screen.getByText('PDF')).toBeVisible();
});

it('refreshes an expired image link once and shows the new image when it loads', async () => {
  let requests = 0;
  renderLibrary((_request, url) =>
    url.pathname === photoDownload ? signedLink(++requests) : Response.json({ files: [photo] }),
  );
  const expired = await screen.findByAltText(photo.name);
  fireEvent.error(expired);
  expect(screen.getByText('JPG')).toBeVisible();
  await waitFor(() =>
    expect(screen.getByAltText(photo.name)).toHaveAttribute(
      'src',
      'https://storage.test/studio-2.jpg',
    ),
  );
  fireEvent.load(screen.getByAltText(photo.name));
  expect(screen.getByRole('img', { name: photo.name })).toBeVisible();
  expect(requests).toBe(2);
});

it('keeps the icon when both image links fail', async () => {
  let requests = 0;
  renderLibrary((_request, url) =>
    url.pathname === photoDownload ? signedLink(++requests) : Response.json({ files: [photo] }),
  );
  fireEvent.error(await screen.findByAltText(photo.name));
  await waitFor(() =>
    expect(screen.getByAltText(photo.name)).toHaveAttribute(
      'src',
      'https://storage.test/studio-2.jpg',
    ),
  );
  fireEvent.error(screen.getByAltText(photo.name));
  expect(screen.getByText('JPG')).toBeVisible();
  expect(screen.queryByAltText(photo.name)).not.toBeInTheDocument();
  expect(requests).toBe(2);
});

it('keeps the icon when the signing request fails', async () => {
  const { fetcher } = renderLibrary((_request, url) =>
    url.pathname === photoDownload
      ? apiError(403, 'Link unavailable.')
      : Response.json({ files: [photo] }),
  );
  await waitFor(() => {
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  expect(screen.getByText('JPG')).toBeVisible();
  expect(screen.queryByAltText(photo.name)).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('shares a fresh revision link with File details and renews it on a later visit after expiry', async () => {
  const archivedPhoto = { ...photo, archived: true, name: 'Studio' };
  let requests = 0;
  const { user } = renderLibrary((_request, url) => {
    if (url.pathname === photoDownload) return signedLink(++requests, 60);
    if (url.pathname === `${filesPath}/${photo.id}`) {
      return Response.json({
        file: archivedPhoto,
        revisions: [
          {
            ...revision,
            file_id: photo.id,
            original_filename: photo.name,
            mime_type: 'image/jpeg',
          },
        ],
      });
    }
    if (url.pathname.endsWith('/photo-description')) {
      return Response.json({ photo_description: trainingPhotoProposal });
    }
    return Response.json({
      files: url.searchParams.get('archived') === 'true' ? [archivedPhoto] : [],
    });
  });
  await user.selectOptions(screen.getByLabelText('Collection'), 'archived');
  fireEvent.load(await screen.findByAltText(archivedPhoto.name));
  expect(screen.getByRole('img', { name: archivedPhoto.name })).toBeVisible();
  const detailsButton = screen.getByRole('button', { name: 'File details for Studio' });
  await user.click(detailsButton);
  const details = within(screen.getByRole('dialog', { name: archivedPhoto.name }));
  fireEvent.load(await details.findByAltText(photo.name));
  expect(details.getByRole('img', { name: photo.name })).toBeVisible();
  expect(requests).toBe(1);
  await user.click(details.getByRole('button', { name: 'Close' }));
  vi.setSystemTime(Date.now() + 61_000);
  await user.click(detailsButton);
  const reopened = within(screen.getByRole('dialog', { name: archivedPhoto.name }));
  await waitFor(() =>
    expect(reopened.getByAltText(photo.name)).toHaveAttribute(
      'src',
      'https://storage.test/studio-2.jpg',
    ),
  );
  expect(requests).toBe(2);
});

it('queues preview link requests and starts the next photo when a slot is free', async () => {
  const files = Array.from({ length: 6 }, (_, index) => ({
    ...photo,
    id: `photo-${String(index)}`,
    name: `Photo ${String(index)}.png`,
  }));
  const pending: (() => void)[] = [];
  let active = 0;
  let peak = 0;
  let requested = 0;
  renderLibrary((_request, url) => {
    if (url.pathname === filesPath) return Response.json({ files });
    const attempt = ++requested;
    peak = Math.max(peak, ++active);
    const link = deferred<Response>();
    pending.push(() => {
      active--;
      link.resolve(signedLink(attempt));
    });
    return link.promise;
  });
  try {
    await waitFor(() => {
      expect(requested).toBe(3);
    });
    pending.shift()?.();
    await waitFor(() => {
      expect(requested).toBe(4);
    });
    while (requested < files.length) {
      const next = requested + 1;
      pending.shift()?.();
      await waitFor(() => {
        expect(requested).toBe(next);
      });
    }
    expect(peak).toBe(3);
  } finally {
    await act(async () => {
      pending.splice(0).forEach((finish) => {
        finish();
      });
      await Promise.resolve();
    });
  }
});

it('retries a version-specific photo description and labels the result as an AI proposal', async () => {
  const v2 = {
    ...revision,
    file_id: photo.id,
    revision: 2,
    mime_type: 'image/jpeg',
    original_filename: photo.name,
  };
  let attempts = 0;
  const { user } = renderLibrary((_request, url) => {
    if (url.pathname === filesPath) return Response.json({ files: [photo] });
    if (url.pathname.endsWith('/download')) return signedLink(1);
    if (url.pathname === `${filesPath}/${photo.id}`)
      return Response.json({ file: { ...photo, current_revision: 2 }, revisions: [v2] });
    expect(url.pathname).toBe(`${filesPath}/${photo.id}/revisions/2/photo-description`);
    return ++attempts === 1
      ? apiError(500, 'Description unavailable.')
      : Response.json({ photo_description: trainingPhotoProposal });
  });
  await user.click(await screen.findByRole('button', { name: `File details for ${photo.name}` }));
  const proposal = within(await screen.findByRole('region', { name: 'Photo description · v2' }));
  expect(await proposal.findByRole('alert')).toHaveTextContent(
    'Couldn’t load the photo description.',
  );
  await user.click(proposal.getByRole('button', { name: 'Try again' }));
  expect(await proposal.findByText(trainingPhotoProposal.description)).toBeVisible();
  expect(proposal.getByText('AI proposal')).toBeVisible();
  for (const text of [
    'Two teammates, Basketball court',
    'Outdoor training court',
    'Energetic, Focused',
    'Team practice',
    'teamwork, warm-up',
    'Gallery · Training culture',
    'Consent needed',
  ]) {
    expect(proposal.getByText(text)).toBeVisible();
  }
});

function openAdd(user: ReturnType<typeof userEvent.setup>) {
  const header = screen.getByRole('heading', { level: 1, name: 'Asset library' }).closest('header');
  if (!header) throw new Error('Missing Asset library header');
  return user.click(within(header).getByRole('button', { name: 'Add files or notes' }));
}

function addDialog() {
  return within(screen.getByRole('dialog', { name: 'Add files or notes' }));
}

function pendingUpload(file: SourceFile, number: number): SourceUpload {
  return {
    file,
    upload_url: `https://storage.test/${file.id}/${String(number)}`,
    expires_in: 300,
    revision: {
      ...revision,
      id: `${file.id}-v${String(number)}`,
      file_id: file.id,
      revision: number,
      original_filename: file.name,
      mime_type: null,
      processing_state: 'pending',
    },
  };
}

// Browser-native dialog focus, Escape, and downloads are covered in Chromium.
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
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows loading and an actionable empty grid', async () => {
  const list = deferred<Response>();
  const { user } = renderLibrary(() => list.promise);
  expect(screen.getByText('Loading files…')).toHaveAttribute('role', 'status');
  list.resolve(Response.json({ files: [] }));
  const empty = await screen.findByRole('region', { name: 'No files yet' });
  await user.click(within(empty).getByRole('button', { name: 'Add files or notes' }));
  expect(addDialog().getByLabelText('Choose files')).toHaveAttribute('multiple');
  await user.click(addDialog().getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('recovers from a list error', async () => {
  let calls = 0;
  const { user } = renderLibrary(() =>
    ++calls === 1 ? apiError(500, 'Please try again.') : Response.json({ files: [guide] }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load files.');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: guide.name })).toBeVisible();
});

it('searches names and types, updates counts, clears selection on filters and opens the identity summary', async () => {
  const { user } = renderLibrary(() => Response.json({ files: [guide, photo, note] }));
  expect(await screen.findByRole('list', { name: 'Files' })).toHaveTextContent('v1');
  expect(screen.getByText('items /', { exact: false })).toHaveTextContent('3 items / 0 selected');
  await user.click(screen.getByRole('checkbox', { name: `Select ${guide.name}` }));
  expect(screen.getByText('items /', { exact: false })).toHaveTextContent('3 items / 1 selected');
  const search = screen.getByLabelText('Search files and notes');
  await user.type(search, 'sTuDiO');
  expect(search).toHaveFocus();
  expect(screen.getByText('item /', { exact: false })).toHaveTextContent('1 item / 0 selected');
  expect(screen.getByRole('heading', { name: photo.name })).toBeVisible();
  await user.clear(search);
  await user.type(search, 'pasted note');
  expect(screen.getByRole('heading', { name: note.name })).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Material type'), 'document');
  expect(screen.getByRole('heading', { name: 'No matching files' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByText('items /', { exact: false })).toHaveTextContent('3 items / 0 selected');
  await user.click(screen.getByRole('button', { name: 'Logos, colours & fonts' }));
  expect(await screen.findByRole('heading', { name: 'Logos, colours & fonts' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Edit visual identity' })).toHaveAttribute(
    'href',
    '/b/brand-one/brand-strategy/s6',
  );
  expect(screen.queryByRole('list', { name: 'Files' })).not.toBeInTheDocument();
});

it('marks empty, oversized, and unsupported additions before sending writes', async () => {
  const { user, fetcher } = renderLibrary(() => Response.json({ files: [guide] }));
  await screen.findByRole('heading', { name: guide.name });
  await openAdd(user);
  await user.click(addDialog().getByRole('button', { name: 'Add to library' }));
  expect(addDialog().getByRole('alert')).toHaveTextContent('Choose a file or paste a note');
  const input = addDialog().getByLabelText('Choose files');
  await user.upload(input, [
    new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'oversize.pdf'),
    new File(['gif bytes'], 'unsupported.gif'),
    new File(['photo bytes'], 'photo.png'),
  ]);
  await user.click(addDialog().getByRole('button', { name: 'Add to library' }));
  const rows = within(addDialog().getByRole('list', { name: 'Selected files' })).getAllByRole(
    'listitem',
  );
  expect(rows[0]).toHaveTextContent('exceeds the 20 MiB limit');
  expect(rows[1]).toHaveTextContent('Unsupported file type');
  expect(rows[2]).toHaveTextContent('Choose a PDF, DOCX or TXT file for Document');
  expect(
    fetcher.mock.calls.every(([request]) => request instanceof Request && request.method === 'GET'),
  ).toBe(true);
});

it('shows per-file transfer and verification, and retries a rejected checksum without adding the successful file again', async () => {
  const put = deferred<Response>();
  const complete = deferred<Response>();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'fetch',
    vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() => put.promise)
      .mockResolvedValue(new Response(null, { status: 200 })),
  );
  let creates = 0;
  const first = pendingUpload(
    { ...guide, id: 'first', name: 'first.txt', current_revision: null },
    1,
  );
  const second = pendingUpload(
    { ...guide, id: 'second', name: 'second.txt', current_revision: null },
    1,
  );
  const retry = pendingUpload(second.file, 2);
  const { user } = renderLibrary((request, url) => {
    if (request.method === 'GET') {
      if (url.pathname.endsWith('/second'))
        return Response.json({ file: second.file, revisions: [second.revision] });
      return Response.json({ files: [guide] });
    }
    if (url.pathname === filesPath) {
      return Response.json(++creates === 1 ? first : second, { status: 201 });
    }
    if (url.pathname.includes('/first/')) return complete.promise;
    if (url.pathname.endsWith('/second/revisions')) return Response.json(retry, { status: 201 });
    if (url.pathname.endsWith('/1/complete'))
      return apiError(422, 'Checksum rejected.', 'UPLOAD_CHECKSUM_MISMATCH');
    if (url.pathname.endsWith('/2/complete'))
      return Response.json({ ...retry.revision, processing_state: 'stored' });
    throw new Error(`Unexpected request: ${request.method} ${url.pathname}`);
  });
  await screen.findByRole('heading', { name: guide.name });
  await openAdd(user);
  await user.upload(addDialog().getByLabelText('Choose files'), [
    new File(['first'], 'first.txt'),
    new File(['second'], 'second.txt'),
  ]);
  await user.click(addDialog().getByRole('button', { name: 'Add to library' }));
  expect(await addDialog().findByText('Uploading original…')).toBeVisible();
  expect(addDialog().getByRole('button', { name: 'Close' })).toBeDisabled();
  await act(async () => {
    put.resolve(new Response(null, { status: 200 }));
    await put.promise;
  });
  expect(await addDialog().findByText('Verifying uploaded bytes…')).toBeVisible();
  await act(async () => {
    complete.resolve(Response.json({ ...first.revision, processing_state: 'stored' }));
    await complete.promise;
  });
  const rejection = await addDialog().findByRole('alert');
  expect(rejection).toHaveTextContent('didn’t match the checksum');
  expect(rejection.closest('li')).toHaveTextContent('second.txt');
  expect(addDialog().getByText('Stored')).toBeVisible();
  await user.click(await addDialog().findByRole('button', { name: 'Add to library' }));
  expect(await screen.findByText('2 items added to the library.')).toBeVisible();
  expect(creates).toBe(2);
});

it('adds and reads a pasted note through its own route without a storage transfer', async () => {
  const original = 'Check the signage outside the studio.';
  let saved = false;
  const stored = {
    ...revision,
    file_id: note.id,
    original_filename: null,
    mime_type: 'text/plain',
    replacement_text: original,
  } satisfies SourceRevision;
  const { user } = renderLibrary(async (request, url) => {
    if (url.pathname.endsWith('/notes')) {
      expect(await request.json()).toEqual({ name: note.name, text: original });
      saved = true;
      return Response.json({ file: note, revisions: [stored] }, { status: 201 });
    }
    if (url.pathname.endsWith('/note')) return Response.json({ file: note, revisions: [stored] });
    return Response.json({ files: saved ? [note] : [guide] });
  });
  await screen.findByRole('heading', { name: guide.name });
  await openAdd(user);
  await user.click(addDialog().getByText('Paste a note'));
  await user.type(addDialog().getByLabelText('Note title'), note.name);
  await user.type(addDialog().getByLabelText('Original reference text'), original);
  await user.click(addDialog().getByRole('button', { name: 'Add to library' }));
  await user.click(await screen.findByRole('button', { name: `File details for ${note.name}` }));
  const dialog = within(screen.getByRole('dialog', { name: note.name }));
  expect(await dialog.findByLabelText('Original reference text')).toHaveValue(original);
  expect(dialog.queryByRole('button', { name: /Download/ })).not.toBeInTheDocument();
});

it('uploads a font file with the Font material type', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('isSecureContext', true);
  const storage = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', storage);
  const font = { ...guide, id: 'font', kind: 'font', name: 'Brand.ttf' } satisfies SourceFile;
  const upload = pendingUpload(font, 1);
  const { user } = renderLibrary(async (request, url) => {
    if (request.method === 'GET') return Response.json({ files: [] });
    if (url.pathname === filesPath) {
      expect(await request.json()).toMatchObject({ kind: 'font', name: font.name });
      return Response.json(upload, { status: 201 });
    }
    return Response.json({ ...upload.revision, processing_state: 'stored' });
  });
  await openAdd(user);
  await user.selectOptions(addDialog().getByLabelText('Material type'), 'font');
  await user.upload(addDialog().getByLabelText('Choose files'), new File(['font'], font.name));
  await user.click(addDialog().getByRole('button', { name: 'Add to library' }));
  expect(await screen.findByText('1 item added to the library.')).toBeVisible();
  expect(storage).toHaveBeenCalledWith(
    upload.upload_url,
    expect.objectContaining({ method: 'PUT' }),
  );
});

it('replaces a font file with a new version', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 })),
  );
  const font = { ...guide, id: 'font', kind: 'font', name: 'Brand.ttf' } satisfies SourceFile;
  const next = pendingUpload(font, 2);
  let replaced = false;
  const { user } = renderLibrary(async (request, url) => {
    if (url.pathname === filesPath) return Response.json({ files: [font] });
    if (request.method === 'GET') return Response.json({ file: font, revisions: [revision] });
    if (url.pathname.endsWith('/revisions')) {
      expect(await request.json()).toMatchObject({
        expected_revision: 1,
        original_filename: 'New.woff2',
      });
      replaced = true;
      return Response.json(next, { status: 201 });
    }
    return Response.json({ ...next.revision, processing_state: 'stored' });
  });
  await user.click(await screen.findByRole('button', { name: `File details for ${font.name}` }));
  const dialog = within(screen.getByRole('dialog', { name: font.name }));
  const input = await dialog.findByLabelText('Replacement original (up to 20 MiB)');
  expect(input).toHaveAttribute('accept', '.ttf,.otf,.woff,.woff2');
  await user.upload(input, new File(['font'], 'New.woff2'));
  await user.click(dialog.getByRole('button', { name: 'Save new version' }));
  expect(await dialog.findByText('Version 2 stored.')).toBeVisible();
  expect(replaced).toBe(true);
});

it('shows history newest first and sends the version selected for replacement as the expected revision', async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 })),
  );
  let latest = 2;
  const v2 = { ...revision, revision: 2, id: 'v2', original_filename: 'guide-v2.pdf' };
  const next = pendingUpload({ ...guide, current_revision: latest }, 3);
  const v3 = {
    ...next.revision,
    original_filename: 'replacement.pdf',
    processing_state: 'stored',
  } satisfies SourceRevision;
  const { user } = renderLibrary(async (request, url) => {
    const file = { ...guide, current_revision: latest };
    if (url.pathname === filesPath) return Response.json({ files: [file] });
    if (request.method === 'GET')
      return Response.json({ file, revisions: latest === 2 ? [revision, v2] : [v3, v2, revision] });
    if (url.pathname.endsWith('/revisions')) {
      expect(await request.json()).toEqual({
        expected_revision: 2,
        original_filename: 'replacement.pdf',
        size_bytes: 3,
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      });
      return Response.json(next, { status: 201 });
    }
    latest = 3;
    return Response.json(v3);
  });
  await user.click(await screen.findByRole('button', { name: `File details for ${guide.name}` }));
  const dialog = within(screen.getByRole('dialog', { name: guide.name }));
  const history = within(
    await dialog.findByRole('region', { name: 'Versions and file management' }),
  );
  expect(history.getAllByRole('listitem')[0]).toHaveTextContent('v2 · guide-v2.pdf');
  expect(history.getByRole('button', { name: 'Download v1' })).toBeVisible();
  await user.upload(
    history.getByLabelText('Replacement original (up to 20 MiB)'),
    new File(['abc'], 'replacement.pdf'),
  );
  await user.click(history.getByRole('button', { name: 'Save new version' }));
  expect(await history.findByRole('button', { name: 'Download v3' })).toBeVisible();
  expect(history.getAllByRole('listitem')).toHaveLength(3);
});

it('archives and restores a batch, retaining only failed selections for retry', async () => {
  let all = [guide, photo];
  let failedOnce = false;
  const { user } = renderLibrary((request, url) => {
    if (request.method === 'GET') {
      return Response.json({
        files: all.filter(
          ({ archived }) => archived === (url.searchParams.get('archived') === 'true'),
        ),
      });
    }
    const archived = url.pathname.endsWith('/archive');
    if (archived && url.pathname.includes('/photo/') && !failedOnce) {
      failedOnce = true;
      return apiError(500, 'Try again.');
    }
    const file = all.find(({ id }) => url.pathname.includes(`/${id}/`));
    if (!file) throw new Error('Unknown file');
    const changed = { ...file, archived };
    all = all.map((item) => (item.id === changed.id ? changed : item));
    return Response.json(changed);
  });
  await user.click(await screen.findByRole('checkbox', { name: `Select ${guide.name}` }));
  await user.click(screen.getByRole('checkbox', { name: `Select ${photo.name}` }));
  await user.click(screen.getByRole('button', { name: 'Archive selected' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(`Couldn’t archive ${photo.name}`);
  expect(screen.getByRole('checkbox', { name: `Select ${photo.name}` })).toBeChecked();
  await user.click(await screen.findByRole('button', { name: 'Archive selected' }));
  expect(await screen.findByRole('heading', { name: 'No files yet' })).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Collection'), 'archived');
  await user.click(await screen.findByRole('checkbox', { name: `Select ${guide.name}` }));
  await user.click(screen.getByRole('checkbox', { name: `Select ${photo.name}` }));
  await user.click(screen.getByRole('button', { name: 'Restore selected' }));
  expect(await screen.findByText('2 files restored.')).toBeVisible();
  expect(await screen.findByRole('heading', { name: 'No archived files' })).toBeVisible();
});
