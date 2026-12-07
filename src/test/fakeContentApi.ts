import type { CaptionAction, CaptionRewrite, PostCaptions } from '../api/captions';
import type { Fact } from '../api/facts';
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
  nextCaptionRun: Pick<NonNullable<PostCaptions['generation']>, 'state' | 'failure' | 'result'>;
  /** What the next rewrite becomes when it is polled after being queued. */
  nextRewrite: Pick<CaptionRewrite, 'state' | 'failure' | 'result'>;
  /** The facts each generated candidate states, kept when it is saved with `candidate`. */
  candidateFacts: Record<string, string[]>;
  facts: Fact[];
  /** These caption requests answer with the given error instead. */
  refuse: Partial<
    Record<'generate' | 'apply' | 'approve', { status: number; code: string; message: string }>
  >;
  /** This many of the next caption reads fail with 503, as during an API restart. */
  failCaptionReads: number;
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
    nextRewrite: {
      state: 'succeeded',
      failure: null,
      result: {
        options: [
          { text: 'Mornings are for you.', why: 'Shorter and warmer.', facts: [] },
          {
            text: 'Start at 7 am, done by 8.',
            why: 'States the class time.',
            facts: ['Sessions start at 7 am'],
          },
          { text: 'Your best hour starts early.', why: 'A softer promise.', facts: [] },
        ],
        needs_input: [],
        warnings: [],
      },
    },
    candidateFacts: { first: ['fact-1'] },
    facts: [],
    refuse: {},
    failCaptionReads: 0,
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
      if (path === `${base}/facts`) return Response.json({ facts: api.facts });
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
      const captionMatch = new RegExp(
        `^${base}/posts/([^/]+)/(captions|captions/cancel|caption|caption/approve|caption/rewrites|caption/rewrites/([^/]+)/(apply|cancel))$`,
      ).exec(path);
      if (captionMatch) {
        const post = api.posts.find(({ id }) => id === captionMatch[1]);
        if (!post) return error(404, 'NOT_FOUND');
        const current = api.captions.get(post.id) ?? {
          post_state: post.state,
          brief_revision: post.brief.revision,
          generation: null,
          caption: null,
          rewrite: null,
        };
        current.brief_revision = post.brief.revision;
        api.captions.set(post.id, current);
        const running = (state: string | undefined) => state === 'queued' || state === 'running';
        const route = captionMatch[2];
        if (input.method === 'GET') {
          if (api.failCaptionReads > 0) {
            api.failCaptionReads -= 1;
            return error(503, 'UNAVAILABLE', 'The API is restarting.');
          }
          if (current.generation?.state === 'queued') {
            Object.assign(current.generation, api.nextCaptionRun);
          }
          if (current.rewrite?.state === 'queued') Object.assign(current.rewrite, api.nextRewrite);
          return Response.json(current);
        }
        if (route === 'captions/cancel') {
          api.captionActions.push({ kind: 'cancel' });
          if (!current.generation) return error(404, 'NOT_FOUND');
          if (current.generation.state === 'cancelled') return Response.json(current);
          if (!running(current.generation.state))
            return error(409, 'OPERATION_FINISHED', 'This request has already finished.');
          current.generation.state = 'cancelled';
          return Response.json(current);
        }
        const rewriteId = captionMatch[3];
        if (rewriteId && captionMatch[4] === 'cancel') {
          api.captionActions.push({ kind: 'cancelRewrite', rewriteId });
          if (current.rewrite?.id !== rewriteId) return error(404, 'NOT_FOUND');
          if (current.rewrite.state === 'cancelled') return Response.json(current);
          if (!running(current.rewrite.state))
            return error(409, 'OPERATION_FINISHED', 'This request has already finished.');
          current.rewrite.state = 'cancelled';
          return Response.json(current);
        }
        const revision = current.caption?.revision ?? 0;
        if (rewriteId) {
          const body = (await input.json()) as Extract<CaptionAction, { kind: 'apply' }>['body'];
          api.captionActions.push({ kind: 'apply', rewriteId, body });
          if (api.refuse.apply) {
            const { status, code, message } = api.refuse.apply;
            return error(status, code, message);
          }
          const rewrite = current.rewrite;
          if (rewrite?.id !== rewriteId) return error(404, 'NOT_FOUND');
          if (!current.caption || revision !== body.expected_revision)
            return error(409, 'REVISION_CONFLICT');
          const option = rewrite.result?.options[body.option];
          if (rewrite.state !== 'succeeded' || rewrite.caption_revision !== revision || !option)
            return error(409, 'REWRITE_NOT_AVAILABLE', 'These options are not ready.');
          current.caption = {
            ...current.caption,
            revision: revision + 1,
            text: current.caption.text.replace(rewrite.current_text, () => option.text.trim()),
            approved: false,
          };
          current.post_state = post.state = 'drafting';
          return Response.json(current);
        }
        if (route === 'caption/rewrites') {
          const body = (await input.json()) as Extract<CaptionAction, { kind: 'rewrite' }>['body'];
          api.captionActions.push({ kind: 'rewrite', body });
          if (!current.caption)
            return error(400, 'NO_CAPTION', 'Save a caption before asking for a rewrite.');
          if (revision !== body.expected_revision) return error(409, 'REVISION_CONFLICT');
          if (!current.caption.text.includes(body.current_text))
            return error(400, 'REWRITE_TARGET_INVALID', 'That text is not in the saved caption.');
          if (running(current.rewrite?.state))
            return error(409, 'REWRITE_IN_PROGRESS', 'Options are already being written.');
          current.rewrite = {
            id: crypto.randomUUID(),
            operation_id: crypto.randomUUID(),
            state: 'queued',
            caption_revision: revision,
            field_role: body.field_role,
            current_text: body.current_text,
            failure: null,
            result: null,
          };
          return Response.json(current, { status: 202 });
        }
        if (route === 'captions') {
          const body = (await input.json()) as Extract<CaptionAction, { kind: 'generate' }>['body'];
          api.captionActions.push({ kind: 'generate', body });
          if (api.refuse.generate) {
            const { status, code, message } = api.refuse.generate;
            return error(status, code, message);
          }
          if (body.expected_brief_revision !== post.brief.revision)
            return error(409, 'REVISION_CONFLICT');
          if (!post.brief.complete) return error(400, 'BRIEF_INCOMPLETE');
          if (running(current.generation?.state)) return error(409, 'CAPTIONS_IN_PROGRESS');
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
        if (route === 'caption') {
          const body = (await input.json()) as Extract<CaptionAction, { kind: 'save' }>['body'];
          api.captionActions.push({ kind: 'save', body });
          if (revision !== body.expected_revision) return error(409, 'REVISION_CONFLICT');
          current.caption = {
            revision: revision + 1,
            brief_revision: post.brief.revision,
            text: body.text,
            approved: false,
            fact_ids: body.candidate
              ? (api.candidateFacts[body.candidate.candidate_id] ?? [])
              : (current.caption?.fact_ids ?? []),
          };
        } else {
          const body = (await input.json()) as Extract<CaptionAction, { kind: 'approve' }>['body'];
          api.captionActions.push({ kind: 'approve', body });
          if (!current.caption || revision !== body.expected_revision)
            return error(409, 'REVISION_CONFLICT');
          if (api.refuse.approve) {
            const { status, code, message } = api.refuse.approve;
            return error(status, code, message);
          }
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
