# RFC — Milestone 5: Optional Enhanced Graphics

## Goal & Non-Goals
**Deliver:** capability-based default Graphics Mode, a persisted `Classic HUD` / `Enhanced Visuals` toggle that switches live without touching match state, a cleanly tear-downable 2D `<canvas>` space backdrop, enhanced tile-by-tile ship motion, and dedicated Wormhole Warp / Black Hole Pull / Earth Flyby effects — all respecting `prefers-reduced-motion`.
**Non-goals:** no engine rule/state changes, no save-schema change, no WebGL renderer requirement, no new animation library, no layout/board geometry redesign or changes to baseline classic movement.

## Key Types & Contracts
- `GraphicsMode = "classic" | "enhanced"`; persisted preference key `x-space:graphics` holds `"classic" | "enhanced"`; missing/invalid/throw => auto default. Separate from the game save (UI setting survives New Game / reload).
- `Capabilities { reducedMotion, hardwareConcurrency, hasCanvas2d, hasWebgl }`; `detectCapabilities(env)` is pure/injectable. Probe WebGL on a throwaway canvas and release via `WEBGL_lose_context` (do not leak contexts).
- Default rule: `reducedMotion || !hasCanvas2d` => `"classic"`; otherwise enhanced only when WebGL is present and `hardwareConcurrency >= 4`, else classic. Explicit `"enhanced"` is honored whenever canvas 2D exists and reduced motion is off (opt-in on slow-but-capable devices); reduced motion always forces effective `"classic"` regardless of stored preference, live via `matchMedia` change listener.
- `graphicsStore` exposes `stored`, `capabilities`, `effectiveMode`, `canEnhance`, `toggle()/setMode()`, `attach() => cleanup`. Toggling never mutates `gameStore`, `sessionKey`, `moveId`, log, inspector, or turn banner.
- `effectPlan(lastMove, phase, mode, reduced)` pure planner returns ordered cues: `wormhole-warp` when `lastMove.warp`; `black-hole-pull` on `trappedByBlackHole` / active Event Horizon hold; `earth-flyby` when `earthGrants > 0` with label from canonical `EARTH_GRANT` (`+200 CR` for one grant). Returns `[]` for classic or reduced motion. Effects are enhanced-only feedback; log/HUD remain source of truth.

## Files to Create / Modify
- Create `src/lib/stores/graphicsPrefs.ts` (pure detection/storage/effective-mode resolver) + `graphicsPrefs.test.ts`.
- Create `src/lib/stores/graphics.svelte.ts` (reactive singleton, media listener, persistence).
- Create `src/lib/components/board/backdropField.ts` (deterministic seeded star/nebula field + paint helpers, DPR/ResizeObserver-free pure core) + `SpaceBackdrop.svelte` (single lazy rAF loop, DPR cap 2, cached nebula layer, `visibilitychange` pause/resume, full cleanup, `data-paused` state).
- Create `src/lib/components/board/effectPlan.ts` + tests, `EventEffects.svelte` (absolute `pointer-events:none` overlay anchored to tile rects; WAAPI one-shot cues with finish/cancel cleanup, no `setTimeout`; persistent Black Hole vortex while phase is `black-hole-choice`).
- Create `src/lib/components/hud/GraphicsToggle.svelte` (accessible ≥44px toggle, `data-testid="graphics-toggle"`, `aria-pressed`, compact icon on mobile with label/title; disabled + explanatory text under reduced motion).
- Modify `src/lib/components/board/Board.svelte` (mount backdrop/effects only when effective enhanced; expose `data-graphics-mode`; pass `enhanced` to `TokenLayer`; overlays must not alter grid/tile geometry).
- Modify `src/lib/components/board/TokenLayer.svelte` (classic keyframes unchanged; enhanced per-step perimeter keyframes with glow/trail/scale accent, bounded duration; settle active animation on mode/reduced-motion change; cancel all WAAPI/trail animations on teardown).
- Modify `src/lib/components/board/BoardScreen.svelte` (header GraphicsToggle between Mute and Help, responsive no-overflow), `SetupScreen.svelte` (optional same compact toggle in header/footer), `HelpScreen.svelte` (document toggle/effects/reduced motion), `+page.svelte` (`$effect` calls `graphicsStore.attach()` with cleanup).
- Extend `tests/e2e/graphics.spec.ts` and `src/lib/test-hook.ts` only if a typed read-only graphics seam is needed; no new dependencies expected.

## Invariants & Edge Cases
- Mid-game toggle must preserve credits, positions, phase, active player, log, inspector, and in-flight move semantics: settle active token animation onto its target, remove effects, swap canvas synchronously; never reset the session or remount `Board` via `sessionKey`.
- Teardown: cancel every `requestAnimationFrame`, remove `visibilitychange`/`matchMedia`/`ResizeObserver` listeners, cancel WAAPI animations and remove trail nodes on unmount, mode toggle, reduced-motion change, and New Game. Hidden tab must stop rAF entirely (no background loop), then resume cleanly.
- `prefers-reduced-motion`: default classic, no `<canvas>`/backdrop, no enhanced keyframes, no event effects, zero token animations; existing movement test contract (`data-space`, `data-moving`, `getAnimations().length === 0`) must pass.
- Preserve prior defects/tests: tile label/2×2 slot spacing (QA-2), Event Horizon fuel liquidation (REV-1), constant-slot turn banner (REV-2), full Commander labels (QA-1), touch targets ≥44px, no horizontal overflow, and board grid untouched by absolute overlays.
- Performance: single rAF loop, transforms/opacity only, DPR capped at 2, star field sized from viewport; avoid per-frame allocations; capability probe releases WebGL context. Ratchet ceilings: no `any`, no todos, keep all files under the 448-LOC cap (split helpers rather than growing near-ceiling files), zero lint warnings.
- Persistence/restore paths must stay silent (no effects/SFX replay on hydrate); corrupt graphics storage never throws.

## Verification Plan
- Vitest `graphicsPrefs.test.ts`: default matrix (reduced motion, low cores, missing canvas, missing WebGL => classic; capable => enhanced); explicit persistence roundtrip, invalid values, throwing storage; reduced-motion override wins live; WebGL probe cleanup.
- Vitest `effectPlan.test.ts`: warp/earth/black-hole cues derived from `MoveResult`; classic and reduced return `[]`; badge uses canonical `EARTH_GRANT`; no cue for ordinary moves or replayed state.
- Playwright `graphics.spec.ts`: (1) reduced-motion context defaults Classic, toggle disabled, zero canvas and zero animations; (2) mid-game toggle on/off preserves token position, credits, active player, phase and log, persists across reload; (3) instrumented `requestAnimationFrame`/`cancelAnimationFrame` + `visibilitychange` proves pause/resume and zero outstanding frames after toggle-off/unmount/New Game, no console/page errors; (4) enhanced routes assert Wormhole Warp cue, Black Hole vortex/burst, Earth `+200 CR` badge appear and self-clean; classic emits none; (5) screenshots at all three viewports show no overlap/overflow.
- Run existing full gate bare (`npm run verify`), inspect `.impeccable/review/{desktop,tablet,mobile}.png` once against `docs/DESIGN-BRIEF.md`, and commit locally.
