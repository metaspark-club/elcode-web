# Claude Code instructions

<!-- Template: copy into the root of each code repo next to its AGENTS.md. -->

`AGENTS.md` holds the rules for this repository and points to the shared rules in the planning repo (`../AGENTS.md`). Codex reads it directly; Claude Code loads it here. Do not add rules to this file.

@AGENTS.md
@../AGENTS.md

- Keep task state in the planning repo's `.agents/progress.md`, not in Claude Code's own task tools or memory.
- For a final review use `/code-review`, and `/simplify` for cleanups.
