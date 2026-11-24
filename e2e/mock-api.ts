import type { Page } from '@playwright/test';
import catalog from './strategy-catalog.json' with { type: 'json' };
import type { StrategyAnswer } from '../src/api/strategy';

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
  await page.route('http://localhost:3000/brands', (route) =>
    route.fulfill({ json: { brands: items }, headers: { 'access-control-allow-origin': '*' } }),
  );
}

export async function mockStrategy(page: Page) {
  const answers = new Map<string, StrategyAnswer>(
    catalog.sections.flatMap((section) =>
      section.questions.map(
        (question) =>
          [
            question.id,
            { question_id: question.id, state: 'empty', revision: 0, value: {}, updated_at: null },
          ] as const,
      ),
    ),
  );
  await page.route('http://localhost:3000/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.includes('/strategy/') && url.pathname !== '/strategy/questions') {
      await route.fallback();
      return;
    }
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, PUT',
      'access-control-allow-headers': 'content-type',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (url.pathname === '/strategy/questions') {
      await route.fulfill({ json: catalog, headers });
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
}
