# Milestone 5 Handoff — Optional Enhanced Graphics

## Architecture map
- **Graphics prefs**: `stores/graphicsPrefs.ts` (`GraphicsMode`, `GRAPHICS_KEY = "x-space:graphics"`, pure capability probe/resolver with WebGL `WEBGL_lose_context` release, storage roundtrip), `stores/graphics.svelte.ts` (`GraphicsStore` singleton, `effectiveMode`, `toggle/setMode`, idempotent `attach()` live reduced-motion listener). `+page.svelte` calls `graphicsStore.attach()`.
- **Backdrop**: `board/backdropField.ts` (deterministic normalized stars/nebula, parallax helpers), `board/SpaceBackdrop.svelte` (single rAF loop, DPR cap 2, cached nebula canvas, pointer parallax, `visibilitychange` pause, `data-paused`, full cleanup). Mounted as sibling behind `.board` only in effective enhanced mode.
- **Motion**: `board/tokenMotion.ts` (shared `buildMoveTiming` + classic/enhanced WAAPI keyframes + trail stops; classic frames unchanged); `board/TokenLayer.svelte` uses it, spawns `.ship-trail` ghosts only enhanced, settles active move on mode/reduced-motion change, cleans trails/animations on unmount/resize.
- **Effects**: `board/effectPlan.ts` (pure `planEffects` + moveId watermark, vortex across trapped states incl. `black-hole-choice` / `lastMove null`), `board/EventEffects.svelte` (persistent grid-placed `black-hole-vortex`; one-shot `wormhole-warp`, `black-hole-pull`, `earth-flyby` badge from canonical `EARTH_GRANT` rendered via bits-ui `Portal` to a fixed `.effect-cue-layer` at z-70 so modal scrims z-50 never occlude them; tile-rect anchoring clamps badge inside viewport; WAAPI onfinish removal, no timers).
- **UI**: `hud/GraphicsToggle.svelte` (≥44px, `data-testid="graphics-toggle"`, disabled under reduced motion/no canvas, labels shown ≥md, setup `showLabel="always"`); BoardScreen header responsive layout; SetupScreen header adds toggle; Help controls extracted to `HelpControlsSection.svelte` to keep HelpScreen under cap.

## Invariants & gotchas
- Toggle must never mutate `gameStore`; `EventEffects` watermark initialized to current `moveId` and advances even in classic/reduced, so restore and Classic→Enhanced never replay prior warp/earth cues.
- One-shot event cues must portal above modal chrome (`.effect-cue-layer` z-index 70 > `.action-overlay`/dialog z-50) and re-anchor to `[data-tile-index]` rects; never move them back inside `.board` stacking context (`z-index: 1`). Do not drop the earth badge viewport clamp (mobile Earth tile touches right edge).
- Reduced motion always forces effective classic via `resolveEffectiveMode` + live `matchMedia`; explicit stored mode preserved and restored when preference clears.
- Backdrop owns exactly one rAF while visible; `document.hidden || visibilityState === "hidden"` pauses/cancels synchronously; cleanup cancels rAF, observer, listeners.
- Never put `enhanced` inside TokenLayer's measure `$effect`; separate effect settles on prop change. Imperatively created trail nodes use `data-trail-for` (not `data-player-id`, which collides with token E2E locator) and global CSS selector.
- Header mobile: brand-sub hidden <768, status ≥1160, Help/Graphics labels ≥md, compact icons <md; touch targets need ≥44px (`GraphicsToggle` uses `min-h-12` to survive setup entry scaling).
- Ratchet ceilings: ts-escapes 0, rot-markers 0, lint warnings 0, max-file-loc ≤450 (`cards.ts` 447, `game.svelte.ts` 445).

## Test seams & gates
- Unit: 17 files / 166 tests. New `graphicsPrefs.test.ts`, `graphicsStore.test.ts`, `backdropField.test.ts`, `tokenMotion.test.ts`, `effectPlan.test.ts`.
- E2E: `tests/e2e/graphics.spec.ts` (reduced default + live clear, mid-game toggle persistence/state preservation + header collision, rAF probe visibility pause/toggle/New Game teardown, enhanced warp/vortex/burst/Earth badge self-clean vs classic suppression, Earth badge above Buy modal scrim + in-viewport anchoring across all 3 viewports). defects.json includes permanent `QA-3-earth-flyby-modal-occlusion` check.
- Screenshot alternative: `npm run screenshot -- --click '[data-testid="start-game"]' --out .impeccable/review/board`.
- Final gate run bare `npm run verify`; all 129 E2E + screenshots passed. Current HEAD should be M5 commit.

## Starting points for next session
- Inspect `git log -n 2`, read Milestone 6 doc, extend stores/engine/tests on top of current HEAD.
