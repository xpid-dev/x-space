# Milestone 4 Handoff — Persistence, Audio, Inspector & Balance

## Architecture map
- **Persistence** (`src/lib/stores/`): `persistence.ts` (`SAVE_KEY = "x-space:save"`, safe storage wrappers), `saveFields.ts` / `saveEvent.ts` / `saveSchema.ts` (strict `SAVE_SCHEMA_VERSION = 1` validators; phase/event/deck/log invariants), `restore.ts` (log-id renumbering, config fallback, resume summary), `storeTypes.ts` (types re-exported by `game.svelte.ts`).
- **Store** (`game.svelte.ts`, 445 LOC): hydrate-on-boot → `resumePrompt` / `resumeGame()` / `discardSavedGame()`; persists on every transition; `newGame()` clears save; terminal saves cleared on hydrate; view-only `inspectedSpace` / `inspectSpace` / `closeInspector`; SFX via `emitTransitionSfx`.
- **Audio** (`src/lib/audio/sfx.ts`): zero-asset oscillator cues (`dice`, `step`, `warp`, `black-hole`, `credit`, `build`), lazy `AudioContext` unlocked from a user gesture in `+page.svelte`, `x-space:muted` (`"1"`/`"0"`) persisted; `transitionSfx.ts` maps snapshot deltas to delayed cues (delay units are **seconds**) and respects reduced motion.
- **UI**: `PropertyInspector.svelte` + `InspectorContent.svelte` (view-only sheet/dialog, canonical rent helpers + surge, focus return, Escape/backdrop close); `ResumePrompt.svelte`; `SpaceTile` interactive `role="button"` with `tileInfo.ts`; `BoardScreen` header Mute/Unmute + Inspector; Help adds Market Surge + Inspector/Sound/Auto-Save copy, scrollspy active chip, scroll fade; Buy/Upgrade show surged rents.
- **Balance**: `engine/escalation.ts` (`RENT_SURGE_START_ROUND = 3`, `RENT_SURGE_INTERVAL = 2`, multiplier ×1 rounds 1–2, ×2 rounds 3–4…); `economy.ts` exposes `baseRentForSpace` and surged `rentForSpace`; `engine/simulation.ts` deterministic headless bot (`simulateMatch(seed, count, onState?)`).

## Invariants & gotchas
- Ratchet ceilings: keep `ts-escapes 0`, `rot-markers 0`, lint warnings 0, all `src/` files ≤448 LOC (`cards.ts` 447, `game.svelte.ts` 445, `HelpScreen` 442). Split before growing near-ceiling files.
- Save validation is strict for state; `lastConfig` is lenient (null), logs filtered/truncated to 60; restored log ids are renumbered 1..n; `loadSave` clears corrupt/incompatible saves.
- All stochastic engine paths take seeded `rng` (dice, decks, liquidation fuel release). Never add hidden round caps or default-ON modifiers.
- SFX delay units are seconds; first play before gesture is silent; `resume()` flushes queued cues; mute stops active voices immediately and persists.
- `TurnBanner` invariants unchanged: `.turn-banner-slot` always mounted, `data-turn-player`, idle transparent. QA-1/QA-2/REV-1/REV-2 must keep passing.
- E2E touch-target check inspects `<button>` only; board tiles therefore use `div role="button" tabindex="0"` with Enter/Space handling. No `waitForTimeout`/sleep in Playwright specs.

## Test seams & gates
- Unit: 12 files / 142 tests; new `simulation.test.ts` (55 seeds each 2p/4p, elimination, determinism), `persistence.test.ts` (all phases + simulated-state roundtrip, corrupt/incompatible handling, log truncation, restore helpers), `escalation.test.ts`, `sfx.test.ts` (fake AudioContext + mute persistence + reduced motion).
- E2E: `tests/e2e/milestone4.spec.ts` covers reload auto-save/resume, Start New Game + corrupt/incompatible/terminal cleanup, inspector tables/surge/pair/keyboard/all sector kinds, mute persistence, mid-decision reload.
- `window.__xSpaceTest`: `forceDice`, `clearDice`, `loadState`. Build first, then final gate: `npm run verify` bare.
- Next session: run final `npm run verify`, inspect `.impeccable/review/*.png` if visual changes occur, and continue from Milestone 5/hardening docs.
