# M4 Handoff — Space Monopoly

## Architecture
- `src/lib/engine/game.ts` — `rollDice(rng?)` / `rollDiceAndMove(state, injected?, rng?)` thread an injectable rng through resolve → `drawCard` (default `Math.random`). Exported `settleTurn(state)` + `SettledTurn`: open-debt wins, else `resolveLanding` + auto-rent — **store and headless sim share this one settlement sequence**; never fork it.
- `src/lib/engine/economy.ts` — Sector Pressure: `PRESSURE_START_ROUND = 6`, `PRESSURE_STEP = 0.75`; `computeRent` multiplies (planets + galaxies) and rounds; `pressureMultiplier(state)`. Breaks the mortgage-freeze stalemate.
- `src/lib/engine/simulation.ts` — pure headless driver: `createRng` (mulberry32), `SIM_TURN_BUDGET = 150`, `runMatch(seed, players)`; policies replay the exact store order. Seeded suite: 25×2P + 25×4P + determinism replay + economy-curve aggregate.
- `src/lib/stores/persistence.ts` — `SAVE_VERSION = 1`, keys `x-space.save.v1` / `x-space.mute`; `SaveEnvelope` carries `resumePhase`; deep `validateSave()`; injectable `KeyValueStorage`. Audio: lazy AudioContext recipes (`src/lib/audio/`) + runes mute store.
- View: **phone-portrait (≤480px wide)**: `.board` is a two-row grid (`1fr` board / `auto` dock, m4.css QA-8); `TileInspector` is a scan card centered in the board cell (≤70% of it) — confined to the center void: never compresses the board, covers no tile, never reaches the dock. **Tablet portrait**: inspector is a flow child (frame shrinks). **Landscape**: fixed right side panel. `TurnBanner` is a grid item in `.board-grid`'s center void (rows/cols 2–7). `src/m4.css` holds M4 styles (**app.css frozen at 815**); autosave is one `$effect` in `+page.svelte`.

## Invariants & gotchas
- **Phone-portrait board overlays belong in the center void** (QA-8): a full-width floating panel intercepts pointer events on side-column tiles → Playwright "intercepts pointer events", re-click-to-close breaks. The void is ~74.6% of each board dimension; cards cap at 70%.
- Dialog overlays (z-50) block HUD clicks — E2E must dismiss dialogs (via `endTurn()`) before touching the mute toggle.
- Reload races the persist effect: E2E uses `waitForAutosave()`, never blind sleeps.
- Tailwind v4 `-translate-x-1/2` composes with `transform`; column flex `flex: 1` collapses children (use `align-self: stretch`); card-trap must set `lastRoll.trapped`; coarse-pointer floor ≥44px.
- Ratchet: ts-escapes 0 (`as unknown as X` sanctioned), rot-markers 0, max-file-loc 815, lint-warnings 0. `npm run format` before committing — biome also formats `defects.json`.
- **Stale preview server**: after every `npm run build`, restart `vite preview` on :4173 (stale asset hashes → blank page). Playwright `reuseExistingServer:!CI` reuses it; kill with `pkill -f "vite [p]review"` from a shell whose cmdline lacks the literal string.
- Layout regressions locked by `tests/e2e/responsive-layout.spec.ts` + `defects.json` (3 checks: qa-1 inspector sliver @664, qa-2 banner covers tiles, qa-8 inspector compresses board @844). Don't re-pin the banner, let the inspector compress the phone board, or cover tiles with phone-portrait overlays.

## Verification seams
- `window.__spaceMonopoly`: `setDice/setState/setCredits/setPosition/setDeck/setHeldCards/setTrapped/setOwner/getDialog`.
- E2E helpers (`tests/e2e/support.ts`): `startMatch`, `roll`, `endTurn`, `waitForAutosave`, `getAudioStats`.
- Gates: 214 unit tests, 86 E2E (2 viewports), `npm run verify` **bare, never piped**; harness checks in `/usr/local/bin/check-*.mjs`.
- QA-8 repro: `.harness/qa-scratch/repro-qa8.mjs` (W/H env vars) — clipping, board height, dock overlap.

## Starting points
- `responsive-layout.spec.ts` = layout regression suite (QA-1/2/8); `defects.json` = permanent check registry run at settle — add an entry per defect class fixed.
- HelpDialog documents Sector Pressure; resume prompt on Setup (`+page.svelte`); `TileInspector` reads `game` only — never touches phase.