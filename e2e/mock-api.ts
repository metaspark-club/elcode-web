import type { WorkspaceSettings, SettingsUpdate } from '../src/api/settings';
import type { Page } from '@playwright/test';
import catalog from './strategy-catalog.json' with { type: 'json' };
import type { Fact } from '../src/api/facts';
import { thumbnailPng } from './fixtures';
import type { SourceFile } from '../src/api/assets';
import type {
  SectionReview,
  StrategyAnswer,
  StrategyPackage,
  StrategyVersion,
} from '../src/api/strategy';

const brands = [
  {
    id: '019a8f00-0000-7000-8000-000000000001',
    slug: 'el-os',
    name: 'EL-OS',
    created_at: '2026-11-23T00:00:00Z',
  },
  {
    id: '019a8f00-0000-7000-8000-000000000002',
    slug: 'elcoder',
    name: 'ELCODER',
    created_at: '2026-11-23T00:00:00Z',
  },
];

export async function mockBrands(page: Page, items = brands) {
  // Every brand screen reads the workspace settings for its dates (D-32). A spec that
  // needs other settings calls mockSettings again; the later route wins.
  await mockSettings(page);
  await page.route('http://localhost:3000/brands', (route) =>
    route.fulfill({ json: { brands: items }, headers: { 'access-control-allow-origin': '*' } }),
  );
}

export const strategyMarkdown = '# Brand strategy\n\nEL-OS Sport — Montréal\n';

export async function mockStrategy(
  page: Page,
  options?: {
    answers?: 'empty' | 'deferred';
    brandName?: string;
    exportErrorOnce?: boolean;
    /** The brand's facts; publishing freezes the confirmed ones. */
    facts?: Fact[];
    files?: SourceFile[];
  },
) {
  const facts = options?.facts ?? [];
  const files = options?.files ?? [];
  function fileLinks(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(fileLinks);
    if (typeof value !== 'object' || value === null) return [];
    return Object.entries(value).flatMap(([key, child]) =>
      key === 'asset_id' && typeof child === 'string' ? [child] : fileLinks(child),
    );
  }
  function frozenFiles(): StrategyVersion['assets'] {
    const links = new Set([...answers.values()].flatMap((answer) => fileLinks(answer.value)));
    return files.flatMap((file) =>
      links.has(file.id) &&
      file.current_revision !== null &&
      (file.kind === 'photo' || file.kind === 'font')
        ? [
            {
              file_id: file.id,
              revision: file.current_revision,
              kind: file.kind,
              name: file.name,
              mime_type: file.kind === 'photo' ? 'image/png' : 'font/ttf',
              sha256: '0'.repeat(64),
            },
          ]
        : [],
    );
  }
  const deferred = options?.answers === 'deferred';
  const answers = new Map<string, StrategyAnswer>(
    catalog.sections.flatMap((section) =>
      section.questions.map(
        (question) =>
          [
            question.id,
            {
              question_id: question.id,
              state: deferred ? 'decide_later' : 'empty',
              revision: deferred ? 1 : 0,
              value: {},
              updated_at: deferred ? '2026-11-24T00:00:00Z' : null,
            },
          ] as const,
      ),
    ),
  );
  const sectionIds = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'] as const;
  const reviews = new Map<string, SectionReview>();
  const versions: StrategyVersion[] = [];
  const timestamp = '2026-11-24T00:00:00Z';
  if (options?.brandName) {
    answers.set('B1', {
      question_id: 'B1',
      state: 'answered',
      revision: 1,
      value: { 'p.name.display': options.brandName },
      updated_at: timestamp,
    });
  }
  let exportError = options?.exportErrorOnce;
  function questionsFor(sectionId: string) {
    const section = catalog.sections.find((section) => section.id === sectionId);
    if (!section) throw new Error(`Unknown mock section ${sectionId}`);
    return section.questions;
  }
  function ready(sectionId: string) {
    return questionsFor(sectionId).every((question) =>
      ['answered', 'decide_later'].includes(answers.get(question.id)?.state ?? 'empty'),
    );
  }
  function revisions(sectionId: string) {
    return Object.fromEntries(
      questionsFor(sectionId).map((question) => [
        question.id,
        answers.get(question.id)?.revision ?? 0,
      ]),
    );
  }
  function packageStatus(): StrategyPackage {
    const sections: StrategyPackage['sections'] = sectionIds.map((section_id) => {
      const review = reviews.get(section_id);
      if (!ready(section_id)) return { section_id, status: 'not_ready' };
      if (
        review &&
        Object.entries(revisions(section_id)).every(
          ([id, revision]) => review.answer_revisions[id] === revision,
        )
      )
        return {
          section_id,
          status: review.status,
          review_id: review.review_id,
          reviewed_at: review.reviewed_at,
        };
      return { section_id, status: 'ready' };
    });
    const latest = versions.at(-1);
    const draftChanged =
      !latest ||
      latest.sections.some((section) =>
        section.questions.some(
          (question) => answers.get(question.question_id)?.revision !== question.revision,
        ),
      );
    const blockers: StrategyPackage['blockers'] = questionsFor('basics')
      .filter(
        (question) =>
          !['answered', 'decide_later'].includes(answers.get(question.id)?.state ?? 'empty'),
      )
      .map((question) => ({ code: 'BASICS_INCOMPLETE', question_id: question.id }));
    const basicsComplete = blockers.length === 0;
    for (const section of sections)
      if (section.status !== 'reviewed' && section.status !== 'reviewed_with_gaps')
        blockers.push({ code: 'SECTION_NOT_REVIEWED', section_id: section.section_id });
    for (const answer of answers.values()) {
      if (answer.state !== 'answered') continue;
      for (const id of new Set(fileLinks(answer.value))) {
        if (files.some((file) => file.id === id && file.archived))
          blockers.push({ code: 'ASSET_ARCHIVED', question_id: answer.question_id, file_id: id });
      }
    }
    if (!draftChanged) blockers.push({ code: 'NO_CHANGES' });
    return {
      sections,
      basics_complete: basicsComplete,
      latest_version: latest
        ? { id: latest.id, number: latest.number, published_at: latest.published_at }
        : null,
      draft_changed: draftChanged,
      blockers,
      can_publish: blockers.length === 0,
    };
  }
  await page.route('http://storage.test/**', (route) =>
    route.fulfill({
      body: thumbnailPng,
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.route('http://localhost:3000/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, PUT, POST',
      'access-control-allow-headers': 'content-type',
    };
    const fileList = /^\/brands\/([^/]+)\/files$/.exec(url.pathname);
    const download = /^\/brands\/([^/]+)\/files\/([^/]+)\/revisions\/\d+\/download$/.exec(
      url.pathname,
    );
    if (fileList || download) {
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers });
        return;
      }
      if (request.method() === 'GET' && fileList) {
        await route.fulfill({
          json: {
            files: files.filter(
              (file) =>
                file.brand_id === fileList[1] &&
                file.archived === (url.searchParams.get('archived') === 'true'),
            ),
          },
          headers,
        });
        return;
      }
      if (request.method() === 'GET' && download) {
        await route.fulfill({
          json: { download_url: 'http://storage.test/logo.png?signature=mock', expires_in: 300 },
          headers,
        });
        return;
      }
      await route.fallback();
      return;
    }
    if (
      options?.facts &&
      request.method() === 'GET' &&
      /^\/brands\/[^/]+\/facts$/.test(url.pathname)
    ) {
      await route.fulfill({ json: { facts }, headers: { 'access-control-allow-origin': '*' } });
      return;
    }
    if (!url.pathname.includes('/strategy/') && url.pathname !== '/strategy/questions') {
      await route.fallback();
      return;
    }
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (url.pathname === '/strategy/questions') {
      await route.fulfill({ json: catalog, headers });
      return;
    }
    if (url.pathname.endsWith('/strategy/suggestions')) {
      await route.fulfill({ json: { suggestions: [] }, headers });
      return;
    }
    const analysisQuestion = /\/strategy\/answers\/([^/]+)\/analysis$/.exec(url.pathname)?.[1];
    if (analysisQuestion) {
      await route.fulfill({
        json: {
          question_id: analysisQuestion,
          answer_revision: answers.get(analysisQuestion)?.revision ?? 0,
          analysis: null,
        },
        headers,
      });
      return;
    }
    if (request.method() === 'GET' && url.pathname.endsWith('/strategy/export.md')) {
      const hasContent =
        versions.length > 0 || [...answers.values()].some((answer) => answer.state === 'answered');
      if (exportError || !hasContent) {
        await route.fulfill({
          status: exportError ? 500 : 409,
          json: {
            error: {
              code: exportError ? 'INTERNAL_SERVER_ERROR' : 'NOTHING_TO_EXPORT',
              message: exportError
                ? 'Export unavailable.'
                : 'Add a strategy answer before exporting.',
              request_id: 'export',
            },
          },
          headers,
        });
        exportError = false;
      } else {
        await route.fulfill({
          body: strategyMarkdown,
          contentType: 'text/markdown; charset=utf-8',
          headers: {
            ...headers,
            'access-control-expose-headers': 'Content-Disposition',
            'content-disposition': 'attachment; filename="brand-strategy.md"',
          },
        });
      }
      return;
    }
    if (url.pathname.endsWith('/strategy/package')) {
      await route.fulfill({ json: packageStatus(), headers });
      return;
    }
    const sectionId = sectionIds.find((id) => url.pathname.endsWith(`/sections/${id}/review`));
    if (request.method() === 'POST' && sectionId) {
      if (!ready(sectionId)) {
        await route.fulfill({
          status: 409,
          json: {
            error: {
              code: 'SECTION_NOT_READY',
              message: 'Answer or defer every question first.',
              request_id: 'mock-review',
            },
          },
          headers,
        });
        return;
      }
      const body: unknown = request.postDataJSON();
      if (
        typeof body !== 'object' ||
        body === null ||
        !('answer_revisions' in body) ||
        typeof body.answer_revisions !== 'object' ||
        body.answer_revisions === null
      )
        throw new Error('Invalid review');
      const pinned = Object.fromEntries(
        Object.entries(body.answer_revisions).map(([id, revision]) => {
          if (typeof revision !== 'number') throw new Error('Invalid revision');
          return [id, revision];
        }),
      );
      const review: SectionReview = {
        section_id: sectionId,
        review_id: `019a8f00-0000-7000-8000-${sectionId.slice(1).padStart(12, '0')}`,
        reviewed_at: timestamp,
        answer_revisions: pinned,
        status: questionsFor(sectionId).some(
          (question) => answers.get(question.id)?.state === 'decide_later',
        )
          ? 'reviewed_with_gaps'
          : 'reviewed',
      };
      reviews.set(sectionId, review);
      await route.fulfill({ json: review, headers });
      return;
    }
    if (url.pathname.endsWith('/strategy/versions')) {
      if (request.method() === 'POST') {
        if (!packageStatus().can_publish) {
          await route.fulfill({
            status: 409,
            json: {
              error: {
                code: 'PUBLISH_BLOCKED',
                message: 'Publishing is blocked.',
                request_id: 'mock-publish',
              },
            },
            headers,
          });
          return;
        }
        const number = versions.length + 1;
        const sections: StrategyVersion['sections'] = (['basics', ...sectionIds] as const).map(
          (section_id) => {
            const review = reviews.get(section_id);
            return {
              section_id,
              review: review
                ? {
                    review_id: review.review_id,
                    reviewed_at: review.reviewed_at,
                    with_gaps: review.status === 'reviewed_with_gaps',
                  }
                : null,
              questions: questionsFor(section_id).map((question) => {
                const saved = answers.get(question.id);
                if (!saved) throw new Error('Missing mock answer');
                return {
                  question_id: question.id,
                  revision: saved.revision,
                  state: saved.state,
                  value: structuredClone(saved.value),
                };
              }),
            };
          },
        );
        const version: StrategyVersion = {
          id: `019a8f01-0000-7000-8000-${String(number).padStart(12, '0')}`,
          number,
          published_at: timestamp,
          sections,
          assets: frozenFiles(),
          facts: facts
            .filter((fact) => fact.status === 'confirmed')
            .map((fact) => ({
              fact_id: fact.id,
              revision: fact.revision,
              statement: fact.statement,
              type: fact.type,
              source: fact.source,
              public_use: fact.public_use,
              condition: fact.condition,
              valid_from: fact.valid_from,
              valid_to: fact.valid_to,
              support_level: fact.support_level,
              evidence_id: fact.evidence_id,
              needs_recheck: fact.needs_recheck,
            })),
          gaps: sections.flatMap((section) =>
            section.questions
              .filter((question) => question.state === 'decide_later')
              .map((question) => question.question_id),
          ),
        };
        versions.push(version);
        await route.fulfill({ status: 201, json: version, headers });
        return;
      }
      await route.fulfill({
        json: {
          versions: [...versions].reverse().map((version) => ({
            id: version.id,
            number: version.number,
            published_at: version.published_at,
            gap_count: version.gaps.length,
          })),
        },
        headers,
      });
      return;
    }
    if (url.pathname.includes('/strategy/versions/')) {
      const version = versions.find(
        (version) => String(version.number) === url.pathname.split('/').at(-1),
      );
      await route.fulfill(
        version
          ? { json: version, headers }
          : {
              status: 404,
              json: {
                error: {
                  code: 'NOT_FOUND',
                  message: 'Version not found.',
                  request_id: 'mock-version',
                },
              },
              headers,
            },
      );
      return;
    }
    if (request.method() === 'PUT') {
      const body: unknown = request.postDataJSON();
      if (
        typeof body !== 'object' ||
        body === null ||
        !('value' in body) ||
        typeof body.value !== 'object' ||
        body.value === null ||
        !('expected_revision' in body) ||
        typeof body.expected_revision !== 'number' ||
        !('decide_later' in body)
      )
        throw new Error('Invalid save');
      const questionId = url.pathname.split('/').at(-1) ?? '';
      if (
        fileLinks(body.value).some((id) => files.some((file) => file.id === id && file.archived))
      ) {
        await route.fulfill({
          status: 400,
          json: {
            error: { code: 'BAD_REQUEST', message: 'File is archived', request_id: 'mock-save' },
          },
          headers,
        });
        return;
      }
      const saved: StrategyAnswer = {
        question_id: questionId,
        revision: body.expected_revision + 1,
        state: body.decide_later ? 'decide_later' : 'answered',
        value: Object.fromEntries(Object.entries(body.value)),
        updated_at: '2026-11-23T00:00:00Z',
      };
      answers.set(questionId, saved);
      await route.fulfill({ json: saved, headers });
      return;
    }
    await route.fulfill({ json: { answers: [...answers.values()] }, headers });
  });
  return answers;
}

export async function mockSettings(
  page: Page,
  initial: WorkspaceSettings = {
    timezone: 'Europe/London',
    default_customer_action: 'message',
    revision: 1,
    updated_at: '2026-11-24T10:00:00Z',
  },
  options?: { conflictOnce?: WorkspaceSettings },
) {
  let current = { ...initial };
  let conflicted = false;
  await page.route('http://localhost:3000/settings', async (route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, PUT',
      'access-control-allow-headers': 'content-type',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.method() === 'GET') {
      await route.fulfill({ json: current, headers });
      return;
    }
    const body = request.postDataJSON() as SettingsUpdate;
    if (options?.conflictOnce && !conflicted) {
      current = { ...options.conflictOnce };
      conflicted = true;
    } else if (body.expected_revision === current.revision) {
      current = {
        timezone: body.timezone,
        default_customer_action: body.default_customer_action,
        revision: current.revision + 1,
        updated_at: '2026-11-24T10:01:00Z',
      };
      await route.fulfill({ json: current, headers });
      return;
    }
    await route.fulfill({
      status: 409,
      headers,
      json: {
        error: {
          code: 'REVISION_CONFLICT',
          message: 'The settings have changed since they were loaded.',
          request_id: 'settings-conflict',
        },
      },
    });
  });
}
