# Milestone 5 RFC — Optional Enhanced Graphics

## Goal & Non-Goals
Deliver: (1) capability detection + persisted **Graphics Mode** toggle (`Classic HUD` ↔ `Enhanced Visuals`, seamless mid-game switch, no state reset); (2) lightweight `<canvas>` parallax-starfield/nebula backdrop that pauses on `visibilitychange` and tears down cleanly; (3) enhanced tile-by-tile stepping built on the baseline M1 mover + dedicated effects for Wormhole Warp / Black Hole Pull / Earth Flyby (`+200 CR` badge); (4) prefers-reduced-motion → Classic default + heavy-animation kill-switch; (5) expanded unit + E2E coverage.

Non-goals: engine changes (stays pure), new npm deps (canvas/WAAPI/CSS cover it), WebGL shader pipelines, trading/M7.

## Key Types & Contracts
- `GraphicsMode = "classic" | "enhanced"` in `src/lib/graphics/mode.ts`. Storage key `space-monopoly:graphics-mode` (localStorage, independent of match save). `readGraphicsMode(storage?)` / `writeGraphicsMode(mode, storage?)` — total validation, never throws (save.ts pattern).
- `CapabilityReport = { reducedMotion, hardwareConcurrency, canvas2d, webgl }` in `src/lib/graphics/capabilities.ts`. `detectCapabilities(env)` pure + injectable (`{ matchMedia, hardwareConcurrency, canvas2d, webgl }`) so tests inject fakes. `defaultMode(caps)`: `enhanced` iff `!reducedMotion && canvas2d-or-webgl && hardwareConcurrency >= 4`, else `classic`.
- Reactive store `src/lib/stores/graphics.svelte.ts` (class like audio.svelte.ts): `mode`, `toggle()`, `effectiveMode` = `mode === "enhanced" && !reducedMotion ? "enhanced" : "classic"`, plus `reducedMotion` signal refreshed on matchMedia change. Persisted on toggle.
- `src/lib/graphics/starfield.ts` (pure): `generateStars(seed, area) → Star[]` (deterministic, seeded PRNG — view-layer, no engine import needed, replicate tiny mulberry32 to keep boundary clean), `twinkle(t, period)`. Testable in node.
- `src/lib/components/board/effects.ts` (view-layer): `fireEffects(move, ctx)` — pure selector `effectsForMove(move): Array<"warp-flash" | "black-hole-vortex" | "earth-flyby">` + DOM seeders. Warp iff `move.warped`; vortex iff `move.trapped || final pos 14 && warped-landed`; flyby iff `move.earthCredits > 0`. All no-op under reduced motion. Return handles (`cancel()`).
- `Starfield` component: `<canvas>` absolute layer behind `.board` in the board-shell. Mount → size/DPR setup, seed stars, rAF loop. `visibilitychange` → pause (cancel pending frame); visible → resume. Unmount/toggle-off → cancel rAF + listeners (complete cleanup). Reduced-motion → static render once (one frame) or absent.

## Files
Create: `src/lib/graphics/{capabilities,mode,starfield}.ts` (+ vitest tests), `src/lib/stores/graphics.svelte.ts`, `src/lib/components/board/starfield.svelte`, `src/lib/components/board/effects.ts`, `src/lib/components/graphics-toggle.svelte`, `src/styles/graphics.css` (backdrop/effects keyframes; ratchet: ≤474 lines/file), `tests/e2e/graphics.spec.ts`.
Modify: `src/lib/components/board/mover.ts` (optional `enhanced` flag — stepwise glow + motion-trail pass along path, reuse baseline keyframes), `src/lib/components/board/board.svelte` (render `<Starfield/>` when effective enhanced; dispatch `fireEffects` per settled move; pass `enhanced` to animateMover), `src/routes/+page.svelte` (header `GraphicsToggle`), `src/lib/components/setup-screen.svelte` (same toggle under mute), `+layout`/styles imports, maybe Help bullet. No engine/save changes; `defects.json` untouched; no `:global()` in plain CSS; no ts-escapes.

## Invariants & Edge Cases
- Reduced motion: forces classic effective mode regardless of stored pref; all heavy anims off; toggle still persists and shows a hint.
- Mid-game toggle: only affects view layer; gameStore untouched; backdrop unmounts/remounts cleanly (no orphan rAF/listeners) — test with rapid toggles + reset.
- Starfield cleanup: exactly one rAF per mount; `cancelAnimationFrame` on destroy; `visibilitychange` listener removed.
- Effects fire once per move (keyed by move identity), never block gameplay (gameplay never waits on animation); badge uses `+{credits} CR`; reduced motion → no-ops.
- Architecture: pure modules injected/pure (no svelte/dom in `graphics/*.ts` except the component/effects files); storage/matchMedia injectable for node tests; zero deps added.
- Backwards compat: `graphics-mode` absent → default by caps (no forced classic migration); corrupt value → discarded → default.
- Prior defect classes: no each_key_duplicate (not list-keyed), no mobile clipping (toggle uses same ≥44px touch floor as mute toggle — arch test), no ratchets exceeded, no warnings.

## Verification Plan
- Unit (node, pure): capabilities default logic (reduced motion / low concurrency / no canvas / no webgl / re-check thresholds), mode read/write validation (corrupt → null), starfield determinism (same seed → same stars; area fan-out; twinkle range), `effectsForMove` selector (warp/trapped/earth/none).
- E2E (`graphics.spec.ts`, desktop+mobile projects): default-classic under reduced-motion emulation; mid-game toggle on → canvas+`data-testid="starfield"` present, state unchanged (seed badge, token positions, credits, log), toggle off → canvas gone; enhanced warp effect present after seeded warp move; reduced-motion toggling attempt → canvas absent + no effects; zero console/page errors everywhere; new-game reset → canvas torn down.
- Gates: `npx vitest run src/lib/graphics` + `npx playwright test tests/e2e/graphics.spec.ts` → `npm run verify` bare → inspect `.impeccable/review/{desktop,tablet,mobile}.png` → commit.
