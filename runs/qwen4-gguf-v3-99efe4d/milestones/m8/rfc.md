# RFC — Milestone 8: Hardening, Refactor & Polish (v1.0 prep)

## Goal & Non-Goals
**Goal:** Pre-v1.0 stabilization. (1) Zero ratchet metrics (ts-escapes, rot-markers, lint-warnings, and pull max-file-loc well below the 815 baseline), (2) full screen/dialog a11y + responsive audit at 1440×900 / 768×1024 / 390×844-touch, (3) leak-free teardown proof, (4) 100+ seeded stress matches + v1/v2/v3/corrupt/truncated/future save recovery, (5) all 9 defects.json checks permanently green.
**Non-Goals:** No new game rules/features, no engine rule changes, no visual redesign beyond defect fixes, no new runtime dependencies, no remote pushes. `app.css` stays frozen (815-line rule); CSS additions go to a new `src/m8.css` only if truly needed.

## Key Types & Contracts (unchanged — this milestone adds none)
- `GameState`, save ENVELOPE (`save-keys.ts` v3; v1/v2 legacy), `pendingTrade` on envelope, `auction` on GameState. No schema changes ⇒ no migration work, only migration *coverage*.
- `window.__spaceMonopoly` test seam: extend only additively if needed (e.g. a counters probe for leaked timers/rAF). Never change existing helpers — E2E specs depend on them.
- Ratchet baseline `.harness/ratchet-baseline.json`: commit the lowered baseline after the debt paydown so it can only ratchet down.

## Files to Create / Modify
- **Create:** `tests/e2e/hardening.spec.ts` (teardown + console/pageerror audit across rapid mode toggles / reset / mid-AI-turn unmount); possibly `src/lib/engine/stress.test.ts` (or extend `simulation.test.ts`) for the 100+ match sweep; `tests/fixtures/` future-version + truncated-v3 save fixtures if missing.
- **Modify (likely):** `src/lib/stores/game.svelte.ts` (752 loc — top decomposition candidate: extract action handlers into cohesive modules, e.g. per-concern helper files under `src/lib/stores/`), `src/lib/stores/persistence.ts` (600 — verify future-version rejection path exists), `src/lib/engine/economy.ts` / `cards.ts` if duplicated formulas surface; any dialog component failing the a11y/touch audit; `defects.json` (append new entries only if QA finds new bugs, each with a reproducible Playwright check).
- **Do not touch:** `src/lib/components/ui/*` (pre-installed primitives), engine rule semantics, existing test titles matched by defects.json checks (a renamed test breaks its permanent check grep).

## Invariants & Edge Cases (must not regress)
- **Engine purity:** no Svelte/DOM imports in `src/lib/engine/` (arch-boundary gate).
- **Save safety:** every corrupt/truncated/foreign-version payload decays silently to fresh state; v1/v2→v3 lossless; legacy keys pruned at boot. `save-keys.ts` must keep ZERO imports (E2E imports it relatively).
- **Trade lifecycle:** valid offers never auto-voided except elimination/match end; mortgage/upgraded holdings untradeable; bids never paid before settlement.
- **Teardown:** single-timer AI controller, rAF cleanup in Board/EffectsLayer/SpaceBackdrop, AudioContext is lazily created and reused (never closed per-voice; verify no orphan timers across reset/mode-switch/mid-animation unmount).
- **Dialog geometry tests** must wait for `sm-panel-in` settle (opacity + finished animations) — mid-entrance under-reports heights (M4/M7 lesson).
- **Dialog action buttons need `sm-action`** for the 44px floor; check new controls don't repeat the dead-selector trap (m7 chip defect).
- **Playwright specs cannot resolve `$lib`** — import save keys via relative path.
- Determinism: stress sims use mulberry32 seeded RNG; no Date/Math.random in engine or tests (determinism gate).

## Verification Plan
1. `check-test-determinism.mjs .`, `check-arch-boundaries.mjs .`, `check-ratchet.mjs check .` — all exit 0 (scripts are harness-provided; run from repo root).
2. New unit tests: 100+ seeded mixed Human/AI matches (standard + Fast Pace + auctions + trades) asserting zero crashes/NaN/negative balances/deadlocks and seed-replay determinism; parameterized save matrix (v1, v2, v3, corrupt, truncated, future-version) → clean migrate-or-recover.
3. New E2E `hardening.spec.ts`: rapid Setup↔game toggles, New Game reset, unmount mid-AI-turn/mid-animation, then assert stable `performance.now()`-free invariants (no growing timer/rAF counts via probe) and zero `pageerror`/`console.error`.
4. Responsive audit: reuse `responsive-layout.spec.ts` patterns (touch emulation, panel-settle waits) to sweep Setup/Board/all dialogs at the 3 viewports for overflow/clipping/44px/ARIA; fix findings, re-verify each defects.json check by its exact `-g` grep.
5. Iteration: `npm run verify:fast` while looping; then ONE bare `npm run verify` (check→lint→test→build→e2e→screenshot); inspect the three PNGs once via readonly subagent against DESIGN-BRIEF; `npm run format`; commit milestone locally.
