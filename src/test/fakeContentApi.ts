import type { Post, SaveBriefInput } from '../api/posts';
import type { StrategyVersion } from '../api/strategy';
import { testBrand } from '../features/strategy/testCatalog';

export interface FakeContentApi {
  fetch: typeof fetch;
  posts: Post[];
  versions: StrategyVersion[];
  saves: SaveBriefInput[];
  /** The next brief save answers with this error instead. */
  failNextSave: (status: number, code: string, message?: string) => void;
  /** Someone else saves a revision of the post. */
  saveElsewhere: (postId: string, patch: Partial<Post['brief']>) => void;
}

function error(status: number, code: string, message = 'Request failed') {
  return Response.json({ error: { code, message, request_id: 'content-test' } }, { status });
}

const required = ['objective_id', 'segment_id', 'pillar_id'] as const;
function withStatus(brief: Post['brief']): Post['brief'] {
  const missing = required.filter((field) => brief[field] === null);
  return { ...brief, missing, complete: missing.length === 0 };
}

/** A small in-memory API for the Content studio, used by component and Chromium tests. */
export function fakeContentApi(versions: StrategyVersion[], posts: Post[] = []): FakeContentApi {
  let failure: Response | null = null;
  const api: FakeContentApi = {
    posts,
    versions,
    saves: [],
    failNextSave: (status, code, message) => {
      failure = error(status, code, message);
    },
    saveElsewhere: (postId, patch) => {
      const post = api.posts.find(({ id }) => id === postId);
      if (!post) throw new Error(postId);
      post.brief = withStatus({ ...post.brief, ...patch, revision: post.brief.revision + 1 });
    },
    fetch: async (input) => {
      if (!(input instanceof Request)) throw new Error('Expected a Request');
      const path = new URL(input.url).pathname;
      if (path === '/settings')
        return Response.json({
          timezone: 'Europe/London',
          default_customer_action: 'message',
          revision: 1,
          updated_at: '2026-11-24T10:00:00Z',
        });
      if (path === '/brands') return Response.json({ brands: [testBrand] });
      const base = `/brands/${testBrand.id}`;
      if (path === `${base}/strategy/versions`)
        return Response.json({
          versions: [...api.versions].reverse().map(({ id, number, published_at }) => ({
            id,
            number,
            published_at,
          })),
        });
      const versionMatch = new RegExp(`^${base}/strategy/versions/(\\d+)$`).exec(path);
      if (versionMatch) {
        const version = api.versions.find(({ number }) => String(number) === versionMatch[1]);
        return version ? Response.json(version) : error(404, 'NOT_FOUND');
      }
      if (path === `${base}/posts` && input.method === 'GET')
        return Response.json({ posts: api.posts });
      if (path === `${base}/posts` && input.method === 'POST') {
        const body = (await input.json()) as { name: string; package_version: number };
        const version = api.versions.find(({ number }) => number === body.package_version);
        if (!version) return error(404, 'NOT_FOUND');
        const post: Post = {
          id: `019a9000-0000-7000-8000-${String(api.posts.length + 100).padStart(12, '0')}`,
          brand_id: testBrand.id,
          name: body.name,
          state: 'drafting',
          created_at: '2026-12-03T09:00:00Z',
          brief: withStatus({
            revision: 1,
            package_version: { id: version.id, number: version.number },
            objective_id: null,
            segment_id: null,
            pillar_id: null,
            campaign_id: null,
            cta_id: null,
            customer_action: 'message',
            prices: [],
            platform: 'instagram',
            format: 'instagram_static_4_5',
            language: 'en',
            complete: false,
            missing: [],
            created_at: '2026-12-03T09:00:00Z',
          }),
        };
        api.posts = [post, ...api.posts];
        return Response.json(post, { status: 201 });
      }
      const postMatch = new RegExp(`^${base}/posts/([^/]+)(/brief)?$`).exec(path);
      if (postMatch) {
        const post = api.posts.find(({ id }) => id === postMatch[1]);
        if (!post) return error(404, 'NOT_FOUND');
        if (!postMatch[2]) return Response.json(post);
        const body = (await input.json()) as SaveBriefInput;
        api.saves.push(body);
        if (failure) {
          const response = failure;
          failure = null;
          return response;
        }
        if (body.expected_revision !== post.brief.revision) return error(409, 'REVISION_CONFLICT');
        const version = api.versions.find(({ number }) => number === body.package_version);
        if (!version) return error(404, 'NOT_FOUND');
        post.brief = withStatus({
          ...post.brief,
          objective_id: body.objective_id,
          segment_id: body.segment_id,
          pillar_id: body.pillar_id,
          campaign_id: body.campaign_id,
          cta_id: body.cta_id,
          customer_action: body.customer_action,
          prices: body.prices,
          package_version: { id: version.id, number: version.number },
          revision: post.brief.revision + 1,
          created_at: '2026-12-03T10:00:00Z',
        });
        return Response.json(post);
      }
      return error(404, 'NOT_FOUND', `No fake route for ${path}`);
    },
  };
  return api;
}
