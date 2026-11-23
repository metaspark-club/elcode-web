# elcode-web — agent instructions

This repository is part of **ELCODE Marketing Intelligence**. The rules, plans and task state live in the **planning repository**, `ELCODE-org/elcode-marketing-intelligence`. Locally it's the parent folder of this checkout (`../`).

## Read first

1. `../AGENTS.md` for the shared rules, including permission, Git and task completion.
2. `../.agents/project-context.md` for the product and its boundaries.
3. For a task, read its planning branch's `.agents/progress.md`, its brief in `.agents/tasks/`, and `../.agents/architecture-rules.md` and `../.agents/engineering-standards.md`.

If the planning repo isn't next to this checkout, clone it as the parent folder before starting a task. Use the task's planning worktree when the parent checkout is on a different task branch.

## This repository

- **Purpose** ELCODE Marketing Intelligence web app and canvas.
- **Owner** Abdo.
- **Runtime** Node 24 LTS and pnpm 11.
- **Layout** `src/styles/` holds global tokens, font declarations and base styles. `src/components/` holds the base components, CSS Modules and component tests. `src/assets/fonts/` holds local font files and licences. `e2e/` holds Chromium checks.

## Commands

| Command                          | What it does                                               |
| -------------------------------- | ---------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | Install the pinned dependencies                            |
| `pnpm dev`                       | Start the Vite development server                          |
| `pnpm lint`                      | Run ESLint and check formatting                            |
| `pnpm format`                    | Apply Prettier formatting                                  |
| `pnpm typecheck`                 | Check TypeScript types                                     |
| `pnpm test`                      | Run unit tests                                             |
| `pnpm test:e2e`                  | Build the app and test it in Chromium through Vite preview |
| `pnpm build`                     | Type-check and build the production bundle                 |
| `pnpm preview`                   | Serve the production bundle locally                        |

## Repository-specific rules

- Tokens come from `../Design System/DESIGN_SYSTEM.md`. Use the global CSS custom properties and each component's CSS Module for visual styles.
- Consume shared definitions through the pinned `@elcode-org/contracts` package. The web app communicates with the API; its API types are generated from the API's committed description (`pnpm api:generate`, D-28), never from the contracts package.

Keep task state and handoffs in the planning repo on the same `task/MI-XXX-…` branch.
