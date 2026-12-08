import type { LibraryItem, LibraryPost } from '../api/library';
import { testDocument } from '../features/canvas/testDocument';
import { testBrand } from '../features/strategy/testCatalog';
import { testPost } from './contentFixtures';
import type { FakeContentApi } from './fakeContentApi';

export function libraryItem(n: number, overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    post_id: `019a9000-0000-7000-8000-${String(n).padStart(12, '0')}`,
    name: `Post ${String(n)}`,
    tags: n % 2 ? ['training'] : ['Summer camp'],
    approved_at: '2026-12-03T23:30:00Z',
    package_version: { id: 'version-1', number: 1 },
    version_number: 2,
    preview_url: `https://storage.test/preview-${String(n)}.png`,
    width: 1080,
    height: 1350,
    ...overrides,
  };
}

export interface FakeLibraryApi {
  fetch: typeof fetch;
  items: LibraryItem[];
  pageSize: number;
  /** This many of the next list reads fail with 503. */
  failList: number;
  lists: URLSearchParams[];
  downloads: string[];
  drafts: { postId: string; name: string }[];
}

function libraryError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, request_id: 'library-test' } }, { status });
}

/**
 * The approved-library routes and the final-approval download over the in-memory content API,
 * for component and Chromium tests. Cursors are offsets; new drafts join the content API's posts.
 */
export function fakeLibraryApi(
  content: FakeContentApi,
  items: LibraryItem[] = [libraryItem(1), libraryItem(2)],
): FakeLibraryApi {
  const base = `/brands/${testBrand.id}/library`;
  const api: FakeLibraryApi = {
    items,
    pageSize: 25,
    failList: 0,
    lists: [],
    downloads: [],
    drafts: [],
    fetch: async (input) => {
      if (!(input instanceof Request)) throw new Error('Expected a Request');
      const url = new URL(input.url);
      const path = url.pathname;
      if (path === base) {
        api.lists.push(url.searchParams);
        if (api.failList > 0) {
          api.failList -= 1;
          return libraryError(503, 'UNAVAILABLE', 'The library is down.');
        }
        const q = url.searchParams.get('q')?.toLowerCase() ?? '';
        const tag = url.searchParams.get('tag')?.toLowerCase();
        const matches = api.items.filter(
          (entry) =>
            (!q ||
              entry.name.toLowerCase().includes(q) ||
              entry.tags.some((value) => value.toLowerCase().includes(q))) &&
            (!tag || entry.tags.some((value) => value.toLowerCase() === tag)),
        );
        const start = Number(url.searchParams.get('cursor') ?? 0);
        const end = start + api.pageSize;
        return Response.json({
          items: matches.slice(start, end),
          total: api.items.length,
          tags: [...new Set(api.items.flatMap((entry) => entry.tags))].sort(),
          next_cursor: end < matches.length ? String(end) : null,
        });
      }
      const detail = new RegExp(`^${base}/([^/]+)$`).exec(path);
      if (detail) {
        const found = api.items.find(({ post_id }) => post_id === detail[1]);
        if (!found) return libraryError(404, 'NOT_FOUND', 'Approved post not found');
        return Response.json({
          ...found,
          caption_text: 'Try a morning session.\nBook today.',
          document: testDocument(),
          approval_history: [
            {
              version_number: found.version_number,
              caption_revision_id: '019a9000-0000-7000-8000-000000000999',
              tags: found.tags,
              approved_at: found.approved_at,
            },
            {
              version_number: 1,
              caption_revision_id: '019a9000-0000-7000-8000-000000000998',
              tags: [],
              approved_at: '2026-12-01T09:00:00Z',
            },
          ],
        } satisfies LibraryPost);
      }
      const draft = new RegExp(`^${base}/([^/]+)/new-draft$`).exec(path);
      if (draft && input.method === 'POST') {
        const body = (await input.json()) as { name: string };
        api.drafts.push({ postId: draft[1] ?? '', name: body.name });
        const copy = { ...testPost({}, body.name), id: 'copy-post' };
        content.posts.push(copy);
        return Response.json(copy, { status: 201 });
      }
      const download = /^\/brands\/[^/]+\/posts\/([^/]+)\/final-approval\/download$/u.exec(path);
      if (download) {
        api.downloads.push(download[1] ?? '');
        return Response.json({
          download_url: 'https://storage.test/download.png',
          file_name: 'post.png',
        });
      }
      return content.fetch(input);
    },
  };
  return api;
}
