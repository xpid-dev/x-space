# RFC — Milestone 5: Optional Enhanced Graphics

## Goal & Non-Goals
**Goal:** Opt-in `Enhanced Visuals` layer — animated canvas space backdrop, tile-by-tile enhanced ship stepping, and Wormhole/Black Hole/Earth-Flyby effects — with a persisted `Classic HUD ⇄ Enhanced Visuals` toggle that switches mid-game with zero state loss, capability-based defaulting, `prefers-reduced-motion` compliance, and provably clean rAF teardown.

**Non-Goals:** No engine changes (all triggers already exist in `MovementEvent`: `warp`, `grant`, `trapped`, and `player.inBlackHole`); no save-schema bump (graphics pref is a separate key, like mute); no board geometry/layout changes (QA-1/2/8 locked); no animation libraries (platform APIs only per DESIGN-BRIEF §4).

## Key Types & Contracts
- `type GraphicsMode = "classic" | "enhanced"` in new **`src/lib/stores/graphics.svelte.ts`** (runes store, mirrors `mute.svelte.ts`):
  - `graphicsMode` ($state), `setMode()`, `toggle()`; persists to `x-space.graphics.v1` via `persistGraphicsMode`/`loadGraphicsMode` in `persistence.ts` (injectable `KeyValueStorage`, best-effort try/catch — pattern already proven for mute).
- `detectGraphicsDefault(env): GraphicsMode` — **pure, unit-tested**: returns `"classic"` if `prefers-reduced-motion: reduce` OR `navigator.hardwareConcurrency < 4` OR no WebGL **and** no 2D canvas context; else `"enhanced"`. Takes an injected env object so tests never touch `window`.
- Reduced motion is authoritative: a live `matchMedia` listener in the store forces `classic` when RM turns on (explicit user override while RM is on stays classic; no heavy animation ever runs under RM).
- Effects are keyed off existing data: warp streak on `ev.warp` (7↔21), vortex ring on landing `trapped` (tile 14), `+200 CR` floating badge when `ev.grant > 0` (EARTH_GRANT).

## Files to Create / Modify
- **Create:** `src/lib/stores/graphics.svelte.ts` (+ `graphics.test.ts`), `src/lib/components/board/SpaceBackdrop.svelte` (parallax starfield: 3 drift layers + nebula radial gradients on one `<canvas>`, `pointer-events:none`, `aria-hidden`, paused on `visibilitychange`, own rAF with full teardown), `src/lib/components/board/EffectsLayer.svelte` (overlay canvas/DOM for trails, warp streak, vortex, flyby badge; all WAAPI/`animate()` with per-effect cancel), `src/m5.css` (all new styles — `app.css` frozen at 815), `tests/e2e/graphics.spec.ts`.
- **Modify:** `src/lib/stores/persistence.ts` (graphics key + load/persist), `src/lib/components/hud/HudPanel.svelte` (graphics toggle button next to mute — DESIGN-BRIEF §3 explicitly anticipates "graphics/audio toggles" in the header), `src/lib/components/board/Board.svelte` (mount backdrop/effects behind grid when enhanced; enhanced `animateMove` variant with trail; cancel+re-snap tokens on mode change), `src/lib/stores/test-seam.ts` (`getGraphicsMode()`, `getAnimationStats()` → live rAF/animation counts), `src/routes/+layout.svelte` (import m5.css).

## Invariants & Edge Cases
- **Zero leaks (DoD):** every rAF cancel + listener removal lives in a single `$effect` teardown per component; mode toggle unmounts `SpaceBackdrop`/`EffectsLayer` outright; test-seam counter must read 0 after toggle-off and after `newGame`.
- **Toggle mid-game:** view-only; `gameStore` untouched — E2E proves position/credits/turn unchanged. In-flight WAAPI animations are cancelled and tokens re-snapped on switch (no half-finished flights).
- **Never intercept input:** backdrop and effects are `pointer-events:none` and sit under the token layer/overlays — must not re-trigger QA-8-style pointer interception on side-column tiles.
- **RM behavior:** RM on ⇒ default classic, backdrop unmounted, `animateMove` falls back to baseline skip (existing reducedMotion guard stays); live RM change mid-enhanced-game demotes to classic immediately.
- **Persistence decay:** corrupt/missing graphics key ⇒ capability default; never crashes boot; save envelope `v:1` untouched so M4 saves resume fine.
- Ratchet: max-file-loc 815, ts-escapes 0, zero lint warnings; `npm run format` before commit. Restart `vite preview` after every build (stale-hash trap from handoff).

## Verification Plan
- **Unit (Vitest):** `detectGraphicsDefault` truth table (RM / low cores / no-GL / all-capable); graphics persistence round-trip + corrupt-value decay (injected storage); toggle independence from match save.
- **E2E (`graphics.spec.ts`, 2 viewports):** default mode per capability; toggle mid-match ⇒ DOM state identical (position/credits/turn via `getState()`), mode persists across reload; `emulateMedia({ reducedMotion: "reduce" })` ⇒ classic + no canvas backdrop; toggle enhanced→classic→enhanced and assert `getAnimationStats()` returns to 0 (no runaway rAF); console/page error listener fails on any error.
- **Gates:** `npx vitest run`, `npx playwright test`, then `npm run verify` bare once; inspect the 3 screenshots once via readonly subagent against DESIGN-BRIEF (backdrop must not wash out tile legibility or HUD contrast); commit locally.
