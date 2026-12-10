import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './e2e',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: origin, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  // Tests mock the API per page, so they can share the 2-core CI runner; Playwright would use 1.
  workers: process.env.CI ? 2 : undefined,
  webServer: {
    // `vite build`, not `pnpm build`: lint and typecheck gate the code, not the browser tests.
    command: 'pnpm exec vite build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort',
    url: origin,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
