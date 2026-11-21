import { request } from '@playwright/test';

export default async function globalSetup() {
  const baseUrl = (process.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const url = `${baseUrl}/health/ready`;
  const context = await request.newContext();
  try {
    const response = await context.get(url);
    if (response.status() === 200) return;
  } catch {
    // Give the same actionable message for an unavailable or unready API.
  } finally {
    await context.dispose();
  }
  throw new Error(
    `The API stack isn't ready at ${url}. Start it as RUNNING.md describes, then run pnpm test:e2e:stack again.`,
  );
}
