# Milestone 8 RFC — Architectural Hardening, Refactor & Polish

## Baseline (verified, read-only)
`check-arch-boundaries`, `check-test-determinism`, `check-ratchet check` all exit 0 today; `ts-escapes=0`, `rot-markers=0`, `lint-warnings=0`. M8 is therefore *regression-proofing*, not fixing existing violations. Worst files: `persistence.test.ts` 449, `+page.svelte` 447, `persistence.ts` 442, `economy.ts` 431, `simulation.test.ts` 422, `cards.ts` 404. Playwright covers desktop + mobile only; tablet (768×1024) is screenshot-only.

## Goal & Non-Goals
- **Goal:** Decompose files >286 LOC (current baseline ceiling), de-duplicate engine helpers, prove leak-free teardown, expand deterministic stress to 120+ seeded matches with per-step invariants, pin v1/v2/v3/future/corrupt save recovery, audit all 11 screens/dialogs at 3 viewports incl. `prefers-reduced-motion`, keep all 12 `defects.json` checks green.
- **Non-goals:** No new game rules, modifiers stay OFF by default, no new deps, no server/network, no `harness-policy.json` edits (incl. `max-file-loc` `softFloor: 450`), no weakening/loosening any test.

## Key Types & Contracts (preserve verbatim)
- Engine purity: `src/lib/engine/` imports no Svelte/`$app`/DOM globals; all rules stay pure/synchronous. View animates already-settled state only.
- `SAVE_VERSION=3`; `loadSave` fallback `v3→v2→v1`; `parsePlayer` lenient for v1, strict for v2; `parsePendingAuction`/`parsePendingTrade` rebuild structurally (never cast), reject current-bidder==high-bidder and terminal (≤1 non-dropped) auctions; `parseSave` try/catches market parsers; save `$effect` gated on `loaded && !busy`.
- Dialogs: controlled `open={…}` + `onOpenChange→onDismiss`; Liquidation/Victory ignore Escape/overlay; `dialog-content.svelte` must keep **no** `-translate-*` (double-centering bug). `Market`/`AiSession` methods arrow-wrapped at prop sites (`(a)=>market.handleAuctionBid(a)`).
- Single sources: `calculateRent`, `netWorth`, `prospectiveRent`, `tradeValue`, `nextNonBankruptIndex` — UI copy must call these, never re-derive.

## Files to Create / Modify
- **Create** `src/lib/engine/players.ts`: extract duplicated `withPlayer` (economy+game) and `activePlayer` (economy+ai); re-export/use from both, delete local copies.
- **Split** `economy.ts` → `economy.ts` (guards/landing) + `rent.ts` + `bankruptcy.ts` (or `economy/rent.ts`, `economy/bankruptcy.ts` — decide one nesting, keep all exports re-exported from `economy.ts` for zero call-site churn); `cards.ts` → deck data vs `drawCard`/deck-state; `persistence.ts` → `parsePlayer(s)/parseGame` helpers in `src/lib/stores/parse.ts`; `+page.svelte` → extract roll/animation + dialog handlers into `src/lib/view/rollController.ts` / `dialogHost` following `market.svelte.ts` precedent; `simulation.test.ts` → split by matrix (standard/AI/market) sharing `src/lib/engine/simHarness.ts`; `persistence.test.ts` → split by version/market fixtures sharing `saveFixtures.ts`.
- **Modify (audit only, fix if found):** `src/lib/audio/sfx.ts` (module-singleton `AudioContext`: decide + test single-instance / suspend-vs-close on unmount — never create per-call), `src/lib/view/{aiTurn,graphics,fx,market,aiSession}.svelte.ts`, `SpaceBackdrop.svelte`, `TurnHandoff.svelte`, all `hud/*Dialog.svelte` + `ui/button` mobile sizing, `app.css` reduced-motion blocks, `playwright.config.ts` (add tablet project or reduced-motion context).

## Invariants & Edge Cases
- **Ratchet trap:** `max-file-loc` cannot be 0; baseline is 286 but `softFloor:450` masks growth (lastObserved 449 passes). Target: every `src/**` file ≤286 LOC, then `check-ratchet.mjs update .` and confirm baseline tightens (update only ever lowers via `min`). Do not "fix" by raising the soft floor.
- **Teardown (verify, don't assume — most already clean):** `SpaceBackdrop` rAF + `visibilitychange` + `ResizeObserver` cleanup; `AiTurnController` generation guard; `EffectsState` seq guard; `TurnHandoff` nested timers; `+page` `onMount` listener cleanup + `onDestroy` clearing `animationTimer`/`aiSession`/`market`/`graphics`/`fx`. Traps: `animationTimer` must also be cancelled on New Game / resume / mode switch (not only unmount); mid-AI-turn unmount must not fire stale callbacks.
- **Persistence:** future version (`v4`), truncated JSON, throwing/quota `StorageLike`, co-present `pendingAction`+`pendingDebt`+`pendingCard`+auction+trade, out-of-range trade indices — all return `null`/fall back, never throw (M7-REV-1/2 classes).
- **No regressions:** setup draft owned by `+page` `$bindable` (QA-1-SETUP-STATE), board placement style on `PopoverTrigger` button (REV-1-BOARD-GEOMETRY), `!busy` save gate (REV-2-MID-ANIMATION-SAVE), canvas per-mode fresh-canvas probe (REV-1-SHARED-CANVAS-PROBE).

## Verification Plan
- **Gates (bare, unpiped):** `check-test-determinism.mjs .`, `check-arch-boundaries.mjs .`, `check-ratchet.mjs check .`, then one final `npm run verify` (check→lint→test→build→e2e→screenshot). Iterate with `verify:fast` only.
- **Stress:** 120+ seeded matches (mulberry32, injected dice/deck RNG only): 2/3/4 players × mixed Human/AI profiles × modifiers on/off × forced pass→auction and valid/invalid trades. Assert after *every* transition: credits finite & ≥0, positions ∈ [0,27], valid owner ids, deck indices in range, exactly one winner / no deadlock at `MAX_ROLLS=5000`. Split seed ranges so each Vitest test stays ≤5s (existing `30_000` timeouts on simulation tests must be eliminated by chunking, not widened). No literal `setTimeout`/`waitForTimeout` in tests — use `vi.useFakeTimers` / injected seams.
- **Persistence:** table-driven fixtures: literal v1, v2, v3, v4-future, truncated, corrupt JSON, corrupt `pendingTrade`/`pendingAuction` (out-of-range, current==high, terminal, co-presence), throwing storage. Unit + E2E tamper-reload→Setup with zero `pageerror`/`console.error`.
- **Viewport/A11y:** new tablet project (768×1024) + reduced-motion context; for each dialog: no horizontal overflow, primary actions ≥44px on touch, focus trapped/returned, Escape semantics per contract above. Screenshot-compare `desktop/tablet/mobile.png` once against `DESIGN-BRIEF.md` via readonly subagent (batches ≤10).
- **Defects:** run every `defects.json` `checkCommand` verbatim; all must stay green.
