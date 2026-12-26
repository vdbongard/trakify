# Trakify — Agent Guide

Single-page Angular 22 app for tracking TV shows via Trakt + TMDB APIs. Deploy branch is `main` (Firebase Hosting on merge).

## References

- **Coding standards** (TypeScript, Angular 22, naming, file-size limits & split-before-growing policy, state, HTTP, forms, styling, testing; read before writing code and during code review): `CODING_STANDARDS.md`.
- **Lint & formatting rationale** (comment policy, size/complexity rules, `naming-convention` Trakt/TMDB field allowlist): `docs/adr/0014-lint-and-formatting-policy.md`.
- **Domain language & ADRs** (exact terms — Show, Season, Episode, Watchlist, History, Play, Favorite, Hidden, Show Progress, Sync, Trakt, TMDB — plus branch-indexed ADRs for view transitions, overlays, loading states, query persistence, E2E, and CSP): `GLOSSARY.md`, `docs/adr/README.md`, and `docs/agents/domain.md`.
- **Sync flow** (hydration wait, gate, bookkeeping, cache buster, traps): `docs/agents/sync-flow.md`.
- **Trakt OAuth** (auth code flow, custom refresh timer): `docs/agents/trakt-oauth.md`.
- **Issue tracker** (GitHub issues in `vdbongard/trakify` via `gh`): `docs/agents/issue-tracker.md`.
- **Triage labels** (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`): `docs/agents/triage-labels.md`.

## Verification

See `package.json` for scripts. CI runs `pnpm format:check`, `pnpm lint:check`, `pnpm test:coverage`, and `pnpm e2e`.

- Single-file runs during iteration: `pnpm test --include='src/path/to.spec.ts'`, `pnpm e2e e2e/name.spec.ts`.
- Run the full `pnpm e2e` before finishing (pre-commit and after any app or e2e change).

## Git

- Use Conventional Commits: `type(scope): description` (e.g. `fix(episode): calm seen button pulse`).
- Reserve `style` for formatting with no code meaning change (whitespace, formatting, semicolons); use `fix(scope)` for visual polish/bugs and `feat(scope)` for new UI.
- Always commit afterwards: after completing a task, stage and commit the changes without asking.
- When passing PR/issue bodies to `gh` on PowerShell, always use `--body-file <path>` (or a single-quoted `@'...'@` here-string); never use `--body "..."` or `@"..."@`, which interpret backticks as escape characters.
