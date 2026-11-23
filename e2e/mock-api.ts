import type { Page } from '@playwright/test';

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
