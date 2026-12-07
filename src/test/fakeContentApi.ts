import type { CaptionAction, CaptionRewrite, PostCaptions } from '../api/captions';
import type { Post, SaveBriefInput } from '../api/posts';
import type { StrategyVersion } from '../api/strategy';
import { testBrand } from '../features/strategy/testCatalog';

export interface FakeContentApi {
  fetch: typeof fetch;
  posts: Post[];
  versions: StrategyVersion[];
  saves: SaveBriefInput[];
  captions: Map<string, PostCaptions>;
  captionActions: CaptionAction[];
  /** Rewrite requests received, and the rewrites they started. */
  rewriteRequests: { expected_revision: number; field_role: 'hook' | 'cta'; comment?: string }[];
  rewrites: Map<string, CaptionRewrite>;
  nextCaptionRun: Pick<NonNullable<PostCaptions['generation']>, 'state' | 'failure' | 'result'>;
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
    captions: new Map(),
    captionActions: [],
    rewriteRequests: [],
    rewrites: new Map(),
    nextCaptionRun: {
      state: 'succeeded',
      failure: null,
      result: {
        candidates: [
          {
            id: 'first',
            title: 'Start with a trial',
            caption: 'Try a morning session.\nMake time for #Training today.',
            hashtags: ['training', '#FreeTrial', 'morning'],
            recommended: true,
            voice_score: 8,
            claims: [
              { text: 'Morning sessions', support: 'Sessions start at 7 am' },
              { text: 'Try a session', support: null },
            ],
          },
        ],
        question: null,
        needs_input: [],
        warnings: ['Check the trial dates.'],
      },
    },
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
      const rewriteMatch = new RegExp(
        `^${base}/posts/([^/]+)/caption/(rewrite|rewrites/([^/]+))$`,
      ).exec(path);
      if (rewriteMatch) {
        const post = api.posts.find(({ id }) => id === rewriteMatch[1]);
        const caption = post ? api.captions.get(post.id)?.caption : null;
        if (!post || !caption) return error(404, 'NOT_FOUND');
        if (input.method === 'GET') {
          const found = api.rewrites.get(rewriteMatch[3] ?? '');
          if (!found) return error(404, 'NOT_FOUND');
          if (found.state === 'queued') {
            found.state = 'succeeded';
            found.result = {
              options: [
                { text: 'Try a session on us.', why: 'Shorter and warmer.' },
                { text: 'Come and train with us.', why: 'More direct.' },
                { text: 'Your first session awaits.', why: 'Invites action.' },
              ],
              needs_input: [],
              warnings: [],
            };
          }
          return Response.json(found);
        }
        const body = (await input.json()) as FakeContentApi['rewriteRequests'][number];
        api.rewriteRequests.push(body);
        if (body.expected_revision !== caption.revision) return error(409, 'REVISION_CONFLICT');
        const paragraphs = caption.text.split(/\n\s*\n/).filter((part) => part.trim());
        const current = body.field_role === 'hook' ? paragraphs[0] : paragraphs.at(-1);
        if (!current || (body.field_role === 'cta' && paragraphs.length < 2))
          return error(400, 'BAD_REQUEST');
        const rewrite: CaptionRewrite = {
          operation_id: crypto.randomUUID(),
          state: 'queued',
          field_role: body.field_role,
          caption_revision: caption.revision,
          current_text: current.trim(),
          failure: null,
          result: null,
        };
        api.rewrites.set(rewrite.operation_id, rewrite);
        return Response.json(rewrite, { status: 202 });
      }
      const captionMatch = new RegExp(
        `^${base}/posts/([^/]+)/(captions|caption|caption/approve)$`,
      ).exec(path);
      if (captionMatch) {
        const post = api.posts.find(({ id }) => id === captionMatch[1]);
        if (!post) return error(404, 'NOT_FOUND');
        const current = api.captions.get(post.id) ?? {
          post_state: post.state,
          brief_revision: post.brief.revision,
          generation: null,
          caption: null,
        };
        current.brief_revision = post.brief.revision;
        api.captions.set(post.id, current);
        if (input.method === 'GET') {
          if (current.generation?.state === 'queued') {
            Object.assign(current.generation, api.nextCaptionRun);
          }
          return Response.json(current);
        }
        if (captionMatch[2] === 'captions') {
          const body = (await input.json()) as Extract<CaptionAction, { kind: 'generate' }>['body'];
          api.captionActions.push({ kind: 'generate', body });
          if (body.expected_brief_revision !== post.brief.revision)
            return error(409, 'REVISION_CONFLICT');
          if (!post.brief.complete) return error(400, 'BRIEF_INCOMPLETE');
          if (current.generation?.state === 'queued' || current.generation?.state === 'running')
            return error(409, 'CAPTIONS_IN_PROGRESS');
          current.generation = {
            operation_id: crypto.randomUUID(),
            state: 'queued',
            brief_revision: post.brief.revision,
            result: null,
            failure: null,
          };
          if (current.caption?.approved) {
            current.caption.revision += 1;
            current.caption.approved = false;
            current.post_state = post.state = 'drafting';
          }
          return Response.json(current, { status: 202 });
        }
        const body = (await input.json()) as Extract<CaptionAction, { kind: 'save' }>['body'];
        const revision = current.caption?.revision ?? 0;
        if (captionMatch[2] === 'caption') {
          api.captionActions.push({ kind: 'save', body });
          if (revision !== body.expected_revision) return error(409, 'REVISION_CONFLICT');
          current.caption = {
            revision: revision + 1,
            brief_revision: post.brief.revision,
            text: body.text,
            approved: false,
          };
        } else {
          api.captionActions.push({ kind: 'approve', body });
          if (!current.caption || revision !== body.expected_revision)
            return error(409, 'REVISION_CONFLICT');
          current.caption = { ...current.caption, revision: revision + 1, approved: true };
        }
        current.post_state = post.state = current.caption.approved
          ? 'caption_approved'
          : 'drafting';
        return Response.json(current);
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
