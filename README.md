# ELCODE Marketing Intelligence web

The React and Vite single-page app currently serves a design-token sample. It shows the colour palettes, local typography, button states and empty-state component used by the workspace.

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
| `pnpm lint`                             | Run ESLint and Prettier checks                                   |
| `pnpm format`                           | Apply Prettier formatting                                        |
| `pnpm typecheck`                        | Check strict TypeScript types                                    |
| `pnpm test`                             | Run Vitest and Testing Library tests once                        |
| `pnpm test:e2e`                         | Build and serve the production bundle on loopback for Playwright |
| `pnpm build`                            | Type-check and write the production bundle to `dist/`            |
| `pnpm preview`                          | Serve an existing production build locally                       |

Playwright writes its local report to `playwright-report/`. The E2E command starts its own production preview server on port 4173.

## Layout

| Path                          | Purpose                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| `src/main.tsx`, `src/App.tsx` | App entry point and design-token sample                            |
| `src/styles/`                 | Design tokens, global styles, font faces and stylesheet tests      |
| `src/components/`             | Button, PageHeader and EmptyState, with CSS Modules and unit tests |
| `src/assets/fonts/`           | Local TrueType files and their licences                            |
| `src/test/`                   | Vitest setup                                                       |
| `e2e/`                        | Chromium tests against the production build                        |
| `.github/workflows/ci.yml`    | Install, lint, type-check, test and build jobs                     |

The look and feel follows `../Design System/DESIGN_SYSTEM.md` in the planning repository.

## Fonts and licences

The local TrueType files come from the prototype. The suffixes `-0`, `-1`, `-2` and `-3` map to weights 400, 500, 600 and 700.

The production bundle includes both licence files. The sample footer links to the bundled copies.

| Family              | Files in `src/assets/fonts/`                                                                                       | Licence                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| DM Sans             | `dm-sans-0.ttf`, `dm-sans-1.ttf`, `dm-sans-2.ttf`, `dm-sans-3.ttf`                                                 | [SIL Open Font License 1.1](src/assets/fonts/OFL-DMSans.txt)             |
| Bricolage Grotesque | `bricolage-grotesque-0.ttf`, `bricolage-grotesque-1.ttf`, `bricolage-grotesque-2.ttf`, `bricolage-grotesque-3.ttf` | [SIL Open Font License 1.1](src/assets/fonts/OFL-BricolageGrotesque.txt) |
