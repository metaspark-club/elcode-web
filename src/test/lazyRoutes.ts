/**
 * The post page and the design editor are lazy routes. Importing them once before a file's
 * tests keeps the first test from waiting on a cold module import, which can take longer
 * than Testing Library's one-second wait when the suite runs in parallel.
 */
export async function preloadPostRoutes() {
  await Promise.all([
    import('../features/content/PostPage'),
    import('../features/canvas/DesignEditor'),
  ]);
}
