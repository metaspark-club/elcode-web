import type { LibraryDetail, LibraryItem, LibraryPage } from '../api/library';
import { testDocument } from '../features/canvas/testDocument';
import { testPost, testVersion } from './contentFixtures';
import { fakeContentApi } from './fakeContentApi';

const trial: LibraryItem = {
  post_id: testPost().id,
  name: 'Spring trial',
  tags: ['launch'],
  approved_at: '2026-12-04T10:00:00Z',
  package_version: { id: 'version-1', number: 1 },
  version_number: 2,
  preview_url: 'http://storage.test/spring.png?signature=initial',
  width: 1080,
  height: 1350,
};

const coach: LibraryItem = {
  ...trial,
  post_id: '019a9000-0000-7000-8000-000000000002',
  name: 'Coach tips',
  tags: ['training'],
  preview_url: 'http://storage.test/coach.png?signature=initial',
};

export const libraryDraft = {
  ...testPost({}, 'Spring trial copy'),
  id: '019a9000-0000-7000-8000-000000000003',
};
export const libraryCaption = 'Try a morning session.\nBook your first class.';

type Operation = 'list' | 'next' | 'detail' | 'draft' | 'download';

export function fakeLibraryApi(items = [trial, coach]) {
  const content = fakeContentApi([testVersion(1)]);
  const requests: { url: URL; method: string }[] = [];
  const failures = new Set<Operation>();
  const downloadUrl = 'http://storage.test/spring.png?signature=attachment';
  let previewVersion = 0;

  function fail(operation: Operation) {
    return failures.delete(operation)
      ? Response.json(
          { error: { code: 'UNAVAILABLE', message: 'Try again shortly.', request_id: 'test' } },
          { status: 503 },
        )
      : undefined;
  }

  const fetch: typeof globalThis.fetch = async (request) => {
    if (!(request instanceof Request)) throw new Error('Expected a Request');
    const url = new URL(request.url);
    const { method } = request;
    requests.push({ url, method });
    const base = `/brands/${libraryDraft.brand_id}`;
    if (url.pathname === `${base}/library`) {
      const q = url.searchParams.get('q')?.toLowerCase();
      const tag = url.searchParams.get('tag');
      const cursor = Number(url.searchParams.get('cursor') ?? 0);
      const matches = items.filter(
        ({ name, tags }) =>
          (!tag || tags.includes(tag)) &&
          (!q || [name, ...tags].some((value) => value.toLowerCase().includes(q))),
      );
      const page: LibraryPage = {
        items: matches.slice(cursor, cursor + 1),
        tags: [...new Set(items.flatMap(({ tags }) => tags))],
        total: items.length,
        next_cursor: cursor + 1 < matches.length ? String(cursor + 1) : null,
      };
      return fail(cursor ? 'next' : 'list') ?? Response.json(page);
    }
    for (const item of items) {
      const path = `${base}/library/${item.post_id}`;
      if (url.pathname === path) {
        const detail: LibraryDetail = {
          ...item,
          preview_url: new URL(`?signature=fresh-${String(++previewVersion)}`, item.preview_url)
            .href,
          caption_text: libraryCaption,
          document: testDocument(),
          approval_history: [
            {
              version_number: item.version_number,
              caption_revision_id: '019a9000-0000-7000-8000-000000000004',
              tags: item.tags,
              approved_at: item.approved_at,
            },
          ],
        };
        return fail('detail') ?? Response.json(detail);
      }
      if (url.pathname === `${path}/new-draft` && method === 'POST') {
        const failure = fail('draft');
        if (failure) return failure;
        content.posts.push(libraryDraft);
        return Response.json(libraryDraft, { status: 201 });
      }
      if (url.pathname === `${base}/posts/${item.post_id}/final-approval/download`) {
        return (
          fail('download') ??
          Response.json({ download_url: downloadUrl, file_name: 'spring-trial.png' })
        );
      }
    }
    return content.fetch(request);
  };

  return { fetch, requests, failures, downloadUrl };
}
