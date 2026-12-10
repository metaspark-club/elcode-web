import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './e2e-stack',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: origin, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  timeout: 60_000,
  expect: { timeout: 30_000 },
  workers: 1,
  globalSetup: './e2e-stack/global-setup.ts',
  webServer: {
    // `vite build`, not `pnpm build`: lint and typecheck gate the code, not the browser tests.
    command: 'pnpm exec vite build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort',
    url: origin,
    reuseExistingServer: false,
    timeout: 120_000,
    ...(process.env.VITE_API_BASE_URL === undefined
      ? { env: { VITE_API_BASE_URL: 'http://127.0.0.1:3000' } }
      : {}),
  },
});
