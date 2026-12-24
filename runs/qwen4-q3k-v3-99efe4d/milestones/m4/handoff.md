# Handoff — Milestone 4 (Persistence, Polish, Inspector & Audio)

## Architecture
- `engine/` pure TS: `turn.ts` (shared resolveRoll/resolveLanding/deriveLandingPrompt — the sim drives the real code path; `RollResolution.grant` = Earth grant measured right after `rollDiceAndMove`, BEFORE takeover/rent); `economy.ts` Sector Pressure (`pressureMultiplier` = 1.25^(round−9) from round 10); types add StartOptions + LandingPrompt. Events never on GameState.
- `stores/`: `persistence.ts` (SAVE_VERSION=1, deep `validateEnvelope`, keys `x-space/save/v1` + `x-space/mute/v1`, StorageLike seam); `game.svelte.ts` auto-saves every transition, `savedMatch`/`resume()`/`discardSave()`, `muted`/`toggleMuted()`, `#sfx()` on observable diffs (consumes `resolved.grant`); `log.ts` bounded log formatting.
- `audio/sfx.ts`: zero-asset WebAudio synthesis (peaks ≤0.3), lazy context, resume-on-gesture, muted = no context; `createSfx(host)` seam + browser singleton.
- UI: `hud/PropertyInspector.svelte` (tile click/Enter → read-only survey; blocked while a prompt is pending); tiles role=button; HUD mute + Sector badge; Setup resume panel; Help pressure copy renders from engine constants. Styles: **app.css (775) / economy.css (~707) at ratchet ceiling — new styles go in `src/cockpit.css`**.

## Invariants & gotchas
- Save envelope = {v, savedAt, playerCount, startOptions, state, prompt, log} — no events/RNG; victory/quit clears; corrupt/tampered saves dropped. Match only `[data-state="open"]` dialogs.
- **The Earth grant is a property of the move, never a credits diff**: diffing after resolveRoll records grant−rent (M4 R1 REV-1). `RollResolution.grant` is the only sanctioned source (log line + `grant > 0` SFX gate).
- **Help copy derives from the engine** (PRESSURE_START_ROUND/PRESSURE_GROWTH/pressureMultiplier) — never hard-code rule values in UI text.
- **Setup column is viewport-capped**: `.setup-inner` width:100% + min-width:0 (defeats the grid-item automatic min-content floor), `.setup` is flex + `margin:auto` safe centering (top-aligns when tall — grid `place-items:center` clipped the top above the scroll origin), resume actions stack full-width ≤620px (M4 R1 QA-1). Keep Launch/How to Play side-by-side (`flex-wrap:nowrap`).
- `.turn-banner` base `transform: translate(-50%,0)` is load-bearing. `.dialog-overlay` needs `position:fixed; inset:0; z-index:40`. 44px touch floor (cockpit.css). Setup seam `?setup=` also accepts `round`.
- `roll-grant.test.ts` gotcha: the `?dice=` seam is read ONCE per store instance — it stubs `window` + mocks `$lib/audio/sfx` (vi.hoisted spy) and lives in its own file for a fresh registry.

## Tests
- Unit `npx vitest run` (152: +turn.test 3 grant-accounting, +roll-grant.test 1 store-level; +persistence 14, +sfx 10, +store resume 5; simulation 50×2P/50×4P unchanged — 2P median 126/p90 143, 4P 243/277). E2E `npx playwright test` (104, desktop+mobile; +help Sector-Pressure-copy, +persistence resume-viewport-fit). defects.json = 8 entries (+`earth-grant-net-of-rent`, +`help-pressure-copy-drift`, +`mobile-resume-setup-overflow`). `npm run verify` bare before commit; screenshots → `.impeccable/review/` (+ `m4/` via `.impeccable/scratch/m4-shots.mjs`).

## Next session
- M4 R1 remediation done (REV-1 grant, REV-2 help copy, QA-1 mobile resume overflow — all root-caused + guarded). QA minors (non-blocking): pre-roll dice read blank (a "?" placeholder would be nicer); emblem watermark shows through the translucent HUD card; mobile tiles hide the CR price line (<60px container query — price lives in the Inspector).
- M4 visually reviewed PASS at 1440×900 / 768×1024 / 390×844. No dependency changes.
