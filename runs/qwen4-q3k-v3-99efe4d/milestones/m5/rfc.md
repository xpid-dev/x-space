# RFC — Milestone 5: Optional Enhanced Graphics

## Goal & Non-Goals
**Goal:** Opt-in `Enhanced Visuals` layer: capability detection → sensible default; persisted `Classic HUD` ⇄ `Enhanced Visuals` toggle (mid-game, no state loss); `<canvas>` parallax starfield + nebula backdrop with visibilitychange pause; tile-by-tile ship stepping; Wormhole Warp / Black Hole Pull / Earth Flyby effects; clean rAF/listener teardown; tests + polish per DESIGN-BRIEF.

**Non-Goals:** No engine changes (view-only). No save-envelope schema change (graphics mode is a separate settings key like `mute`, not part of `SaveEnvelope`). No new runtime deps needed (platform Canvas 2D + WAAPI suffice; avoid WebGL complexity for a subtle backdrop). No changes to turn resolution, prompts, persistence envelope shape, or Setup/Help screens.

## Key Types & Contracts
- `src/lib/stores/graphics.svelte.ts` (new):
  - `type GraphicsMode = "classic" | "enhanced"`
  - `GraphicsStore`: `mode = $state<GraphicsMode>`, `effective = $derived(reducedMotion ? "classic" : mode)` (prefers-reduced-motion wins), `reducedMotion = $state` kept fresh via `matchMedia("(prefers-reduced-motion: reduce)")` change listener; `defaultMode()` reads `reducedMotion`, `navigator.hardwareConcurrency` (≥4 → enhanced), WebGL support (`canvas.getContext("webgl")` probe, try/catch); `toggle()` flips and persists; export singleton `graphics`.
- `src/lib/stores/persistence.ts` (modify): add `GRAPHICS_KEY = "x-space/graphics/v1"` + load/save/parse helpers (reuse `StorageLike` seam). Save envelope untouched; corrupt value → default.
- `src/lib/components/board/motion.ts` (new, pure): `stepPath(from, to)` → ordered tile indices along the ring (handles wrap; 28-step max); `effectFor(move)` → `"warp" | "flyby" | null` derived from `MoveRecord` (`warped`, `grant > 0`) — no engine types change.
- `MoveRecord` already carries `{from, to, warped, grant, nonce}` — sufficient to drive all three effects without engine edits. Black Hole Pull triggers off the mover's `inBlackHole` state + landing tile 14 (`game.lastMove.to === 14 && player.inBlackHole`).

## Files to Create / Modify
- **New:** `stores/graphics.svelte.ts`, `stores/graphics.test.ts`, `components/board/Starfield.svelte` (canvas backdrop), `components/board/motion.ts` (+ `motion.test.ts`), `components/board/effects/` — keep it flat instead: `components/board/EffectsLayer.svelte` (warp streak, vortex ring, floating `+200 CR` badge, keyed by `lastMove.nonce`).
- **Modify:** `persistence.ts` (graphics key), `components/board/Token.svelte` (branch: enhanced → per-tile chained WAAPI steps via `stepPath`; classic → existing FLIP; both gated by `graphics.effective`), `components/board/Board.svelte` (mount `Starfield` + `EffectsLayer` only when enhanced; `data-graphics` attr for tests), `components/hud/Hud.svelte` (Graphics toggle beside mute), `src/cockpit.css` (all new styles — app.css 775 / economy.css 707 are at the 776-LOC ratchet ceiling), `src/routes/+page.svelte` only if mounting needs a seam (prefer mounting inside Board/Hud).
- **Tests:** `graphics.test.ts` (default detection, persistence round-trip, reduced-motion override, mid-game toggle purity), `motion.test.ts`, `tests/e2e/graphics.spec.ts`, extend existing suites only if seams require.

## Invariants & Edge Cases
- **No state reset:** toggle touches only `graphics.mode`; never `game.state`/save. Verify save envelope unchanged (persist tests stay green).
- **prefers-reduced-motion:** defaults to Classic, and `effective` collapses Enhanced → Classic even if user opted in; all WAAPI/canvas effects no-op (mirror Token.svelte's existing gate pattern).
- **Teardown:** `Starfield` owns its rAF id + `visibilitychange` listener; `onDestroy`/`$effect` cleanup cancels rAF, removes listener; toggle off unmounts canvas (assert zero rAF handles via stubbed counter in E2E or unit). Token per-step animations: cancel in-flight chain on new `nonce` (extend existing `getAnimations().cancel()` guard) and always `game.beginAnimation()/endAnimation()` paired — a dropped chain must not leak `animations > 0` and wedge the `data-animating` gate.
- **Wormhole nuance:** warp Alpha (7→21) passes no Earth (`grant` 0); Beta (21→7) passes Earth (`grant` ≥ 200) — flyby badge and warp streak can co-fire; sequence warp first, badge after.
- **Canvas perf:** cap DPR at 1–1.5, star count scaled by viewport area, pause (not cancel) on hidden, resume on visible; ResizeObserver for re-layout.
- **Backwards compat:** no save migration; graphics key absent → capability default.

## Verification Plan
- **Unit:** `motion.test.ts` (wrap paths, 28-step, no-op when from===to); `graphics.test.ts` (detection matrix incl. low concurrency/no-WebGL → classic; persist/load; reduced-motion override; toggle doesn't touch game state).
- **E2E (`graphics.spec.ts`, desktop+mobile):** (1) mid-game toggle: roll → toggle Enhanced → verify `data-graphics` flips, state/credits/log unchanged, toggle back; (2) reload preserves graphics pref; (3) `prefers-reduced-motion: reduce` emulation → default Classic, effects suppressed; (4) teardown: stub `requestAnimationFrame` counter via init script → toggle off → no live loops, zero console/pageerror events; (5) Enhanced movement steps tile-by-tile (sample token transform positions mid-animation or expose a test hook).
- **Gates:** `npx vitest run` (152 existing must stay green), `npx playwright test`, `npm run verify` bare; screenshot desktop/tablet/mobile → `.impeccable/review/`, readonly subagent review vs DESIGN-BRIEF once; `verify:fast` during iteration.