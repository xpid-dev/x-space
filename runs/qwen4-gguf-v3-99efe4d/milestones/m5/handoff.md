# M5 Handoff — Space Monopoly

## Architecture (M5 additions on the M4 base)
- `src/lib/stores/graphics.ts` (pure: `GraphicsMode`, `detectGraphicsDefault(env)`, `MIN_CORES_FOR_ENHANCED=4`) + `graphics.svelte.ts` (`createGraphicsStore(deps)` factory + singleton). Persistence: `GRAPHICS_KEY="x-space.graphics.v1"` in `persistence.ts` (corrupt ⇒ null ⇒ capability default; save envelope v:1 untouched).
- RM model: effective mode = classic under `prefers-reduced-motion`, preference RETAINED, toggle `disabled` + title annotation; live matchMedia listener demotes/promotes. Backdrop/effects never mount under RM.
- View: `SpaceBackdrop.svelte` (1 canvas, 3 parallax star layers + pre-rendered nebula, rAF paused on visibilitychange, one `$effect` owns full teardown); `EffectsLayer.svelte` (WAAPI DOM effects off `gameStore.movement`: warp streak+flash, vortex, `+200 CR` badge; `seenId` guard never replays pre-mount moves); `movement.ts` (`moveDurationMs`/`walkEndMs` — Board + EffectsLayer share ONE timing formula); `animation-stats.ts`; `src/m5.css` (app.css frozen at 815).
- `Board.svelte`: `enhanced` derived flag gates backdrop (negative-z inside `.board--enhanced { isolation: isolate }`) + EffectsLayer + comet-tail `spawnTrails`; teardown `$effect` depends on `enhanced` (`void enhanced`) so mid-game toggles cancel flights/trails and re-snap.
- Seam: `getGraphicsMode()` → {mode, preference, detectedDefault, reducedMotion}; `getAnimationStats()` → {rafLive, rafStarts, rafCancels, waapiLive}. Semantics: rafLive 1 enhanced / 0 classic+RM; `rafStarts === rafCancels` whenever rafLive 0; waapiLive 0 after settle/unmount. HUD toggle: `graphics-toggle` + `data-mode`/`data-reduced-motion`.

## Invariants & gotchas
- **Stats are live-count with baseline** — never assert rafLive 0 while enhanced; E2E polls the seam (`expect.poll`), never sleeps.
- **Boot default is machine-dependent** — E2E asserts `mode === detectedDefault` when preference null; specs needing enhanced use `ensureEnhanced()` (support.ts). It's a NO-OP when default is already enhanced — preference-setting tests must flip the toggle explicitly (≤2 flips).
- Flyby badge renders in `.effects-overlay` (z-60, ABOVE z-50 dialogs — reward notification); streak/vortex stay in `.effects-layer` (z-10). Both pointer-events:none.
- Trail ghosts strip `data-testid`/`data-player`/`data-position`/`data-trapped` (clones break `tokenEl` + strict-mode locators).
- **Touch floor**: header toggles need `flex: none` under `@media (pointer: coarse)` — flex-shrink compressed 44px buttons to ~38px on the 390px header row (fixed; permanent check `qa-m5-header-toggle-touch-floor` in defects.json + responsive-layout.spec).
- M4 carryovers: phone-portrait overlays belong in the board center void (QA-8); dialogs (z-50) block HUD clicks — dismiss via `endTurn()` first; reload races autosave — `waitForAutosave()`; restart `vite preview` after every build; ratchet: ts-escapes 0, rot-markers 0, max-file-loc 815, lint-warnings 0; `npm run format` before committing.

## Verification seams
- `window.__spaceMonopoly`: M4 hooks + `getGraphicsMode()`, `getAnimationStats()`.
- Helpers (tests/e2e/support.ts): `startMatch`, `roll`, `endTurn`, `waitForAutosave`, `ensureEnhanced`, `getGraphicsMode`, `getAnimationStats`, `collectErrors`.
- Gates: 231 unit tests, 104 E2E (1 desktop skip = coarse-pointer-conditional touch-floor test), `npm run verify` **bare, never piped**.
- Effect staging: warp = setPosition(0,5)+[1,1]→21; vortex = setPosition(0,12)+[1,1]→14; badge = setPosition(0,26)+[2,2]→2 (+200₡ → 1700₡).

## Starting points
- `tests/e2e/graphics.spec.ts` = M5 suite (default/RM/toggle-state-loss/persistence/teardown/effects); `defects.json` = 4 permanent checks (3× M4 QA + M5 touch floor).
- Graphics preference survives New Game (independent key, like mute); `resetToSetup` never touches it.
- HelpDialog documents gameplay; resume prompt on Setup; `TileInspector` reads `game` only.