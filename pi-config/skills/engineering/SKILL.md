---
name: engineering
description: "Use when planning, implementing, testing, or verifying any milestone in Space Monopoly. Enforces headless TypeScript engine separation, Svelte 5 runes, deterministic Vitest TDD, Playwright verification against the production build, and clean git commits."
---

# Engineering Standards Workflow

Read `docs/ENGINEERING.md` in the workspace root before implementing changes.

## Execution Loop
1. **Inspect current state:** Check `git log --oneline -n 10`, `package.json`, existing files under `src/`, `docs/DESIGN-BRIEF.md`, and the target milestone doc.
2. **Design & deliver in small increments:** Keep all game rules, math, board definitions, and card decks in pure TypeScript under `src/lib/engine/` (zero Svelte/DOM imports). Keep modules cohesive, verify (`npm run check` / `npm test`) after each module, and patch surgically with `edit` instead of rewriting whole files. Keep motion in the view layer: animate toward already-settled engine state (CSS transitions / Web Animations API / View Transitions API) and respect `prefers-reduced-motion`. For unspecified minor details, make a clean documented two-way-door choice — never silently flip optional modifiers ON or add undocumented rule caps.
3. **Write failing-first behavioral tests (TDD):**
   - Inject deterministic dice/RNG and clock helpers into engine functions so Vitest suites are instant and deterministic (never flaky, never using wall-clock sleeps).
   - For Playwright E2E determinism, expose a narrow typed test seam rather than monkey-patching global `Math.random`.
   - Test every rule, payout, boundary wrap-around, upgrade limit, bankruptcy transition, and speed modifier explicitly.
4. **Use Svelte 5 idioms:** `$state`, `$derived`, `$props`, `$bindable` (only when needed), snippets (`{@render ...}`), and `$effect` with cleanup functions. Avoid legacy Svelte 4 syntax (`export let`, `$:`, `<slot>`, `createEventDispatcher`).
5. **Run Svelte MCP proactively:** Before finishing a milestone, run Svelte MCP's `svelte-autofixer` on newly authored or non-trivial `.svelte` components and use `get-documentation` for Svelte 5 directives/runes rather than guessing.
6. **Verify bare (never pipe exit codes):** Run `npm run verify` — it runs `check → lint → test → build → e2e → screenshot` in order, stops at the first failure, and prints a summary table. Use `npm run format` first if Biome reports formatting drift. Then inspect `.impeccable/review/desktop.png`, `tablet.png`, and `mobile.png` once against `docs/DESIGN-BRIEF.md`.
7. **Commit cleanly:** Commit verified work for the milestone locally with `git add` + `git commit` before finishing.
