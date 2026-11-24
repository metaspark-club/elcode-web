# ELCODE Marketing Intelligence web

The React and Vite app provides the workspace shell and a System check panel in Settings that follows a test request through the API, worker and AI service.

Every brand’s screens use `/b/<slug>/…` URLs; the sidebar switcher selects a brand, and System check uses that selected brand.

## Prerequisites

- Node.js 24 LTS and pnpm 11. The repository pins the pnpm version in `package.json`.
- A GitHub personal access token (classic) with `read:packages` and access to `@elcode-org/contracts`.

Add this line to your **user-level** `~/.npmrc` and set `NODE_AUTH_TOKEN` to the personal access token in your shell environment. pnpm 11 ignores registry credentials in the project `.npmrc`. The project file already maps `@elcode-org` to GitHub Packages.

```ini
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

CI uses the repository's `GITHUB_TOKEN` with `packages: read`. The contracts package must grant this repository read access under **Manage Actions access**.

## Setup

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm dev
```

Open the local URL printed by Vite. On a Linux host that also needs Chromium's system dependencies, run `pnpm exec playwright install --with-deps chromium`.

## Commands

| Command                                 | What it does                                                     |
| --------------------------------------- | ---------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`        | Install dependencies from the committed lockfile                 |
| `pnpm exec playwright install chromium` | Install Playwright's Chromium for browser tests                  |
| `pnpm dev`                              | Start Vite with hot updates                                      |
| `pnpm api:generate`                     | Generate API types from the API's committed description          |
| `pnpm lint`                             | Run ESLint and Prettier checks                                   |
| `pnpm format`                           | Apply Prettier formatting                                        |
| `pnpm typecheck`                        | Check strict TypeScript types                                    |
| `pnpm test`                             | Run Vitest and Testing Library tests once                        |
| `pnpm test:e2e`                         | Build and serve the production bundle on loopback for Playwright |
| `pnpm test:e2e:stack`                   | Run the browser checks against the real API stack                |
| `pnpm build`                            | Type-check and write the production bundle to `dist/`            |
| `pnpm preview`                          | Serve an existing production build locally                       |

Playwright writes its local report to `playwright-report/`. The E2E command starts its own production preview server on port 4173.

## API connection

Vite reads these optional environment variables at dev-server startup or build time:

| Variable            | Default                 | Purpose               |
| ------------------- | ----------------------- | --------------------- |
| `VITE_API_BASE_URL` | `http://localhost:3000` | Absolute API base URL |

The API must list the web origin in `CORS_ORIGINS`, for example `http://localhost:5173` for Vite dev or `http://127.0.0.1:4173` for Playwright preview. Origins must match exactly, without a trailing slash. `src/api/schema.gen.ts` is generated from the API's committed description, `openapi/elcode-api.openapi.json` in `elcode-api` (D-28). `pnpm api:generate` and the unit test that checks it for drift read `../elcode-api/openapi/elcode-api.openapi.json`, so check out `elcode-api` next to this repository, or set `ELCODE_API_DESCRIPTION` to the file's path (relative to this repository). Regenerate after the API adds or changes a route, and commit the result. CI's unit job checks out the description from `elcode-api` `main` with the `ELCODE_API_READ_TOKEN` secret, so an API change must be merged before the web change that uses it. After an API route change merges, every web PR fails this test until a web PR regenerates `schema.gen.ts`; open that PR right after the API one.

## Full-stack tests

Start the API, worker, mock AI and their dependencies as described in the planning repository's [RUNNING.md](../RUNNING.md), then run:

```sh
pnpm test:e2e:stack
```

This suite checks readiness first and drives success and AI failure through the real stack. Its preview build defaults to `http://127.0.0.1:3000` unless `VITE_API_BASE_URL` is set. The existing `pnpm test:e2e` shell smoke suite runs independently of the API.

The full-stack CI job needs the `ELCODE_API_READ_TOKEN` secret, a read-only token for checking out the private `ELCODE-org/elcode-api` repository at `main`. The API's MI-011 changes must be available there before that job can pass.

Strategy screens: `/b/<slug>/brand-strategy` shows the package home; `/b/<slug>/brand-strategy/<sectionId>` edits a section with an explicit Save per question.

## Layout

| Path                       | Purpose                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| `src/main.tsx`, `src/app/` | App entry point, routing and workspace shell                       |
| `src/api/`                 | Generated API types, typed client, provider and polling hooks      |
| `src/features/`            | Feature panels, including System check                             |
| `src/styles/`              | Design tokens, global styles, font faces and stylesheet tests      |
| `src/components/`          | Button, PageHeader and EmptyState, with CSS Modules and unit tests |
| `src/assets/fonts/`        | Local TrueType files and their licences                            |
| `src/test/`                | Vitest setup                                                       |
| `e2e/`                     | Chromium tests against the production build                        |
| `e2e-stack/`               | Chromium tests against the web app and real API stack              |
| `.github/workflows/ci.yml` | Install, lint, type-check, test and build jobs                     |

The look and feel follows `../Design System/DESIGN_SYSTEM.md` in the planning repository.

## Fonts and licences

The local TrueType files come from the prototype. The suffixes `-0`, `-1`, `-2` and `-3` map to weights 400, 500, 600 and 700.

The production bundle includes both licence files. The sample footer links to the bundled copies.

| Family              | Files in `src/assets/fonts/`                                                                                       | Licence                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| DM Sans             | `dm-sans-0.ttf`, `dm-sans-1.ttf`, `dm-sans-2.ttf`, `dm-sans-3.ttf`                                                 | [SIL Open Font License 1.1](src/assets/fonts/OFL-DMSans.txt)             |
| Bricolage Grotesque | `bricolage-grotesque-0.ttf`, `bricolage-grotesque-1.ttf`, `bricolage-grotesque-2.ttf`, `bricolage-grotesque-3.ttf` | [SIL Open Font License 1.1](src/assets/fonts/OFL-BricolageGrotesque.txt) |
