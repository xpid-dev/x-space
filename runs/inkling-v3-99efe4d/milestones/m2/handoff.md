# Milestone 2 handoff — Core Economy & Upgrades (final)

## Architecture map
- `src/lib/engine/` — pure TS, zero Svelte/DOM. `types.ts` (Space/Player/GameState/MoveRecord/SpaceOwnership/LogEntry), `board.ts` (28-space ring; corners 0/7/14/21), `rng.ts` (mulberry32), `game.ts` (`createGame` + `rollDiceAndMove`/fuel/`endTurn`), `economy.ts` (buy/rent/upgrade/liquidate/mortgage/bankrupt), `turn-order.ts` (skips/winner). All immutable; `createGame` uses `opts.credits`.
- `src/lib/stores/game.svelte.ts` — rune class `gameStore`; `seed`/`credits` seams; `buyLastSpace()`/`upgradeLastSpace()`/`payLandingRent()`/`sellAllUpgradesAt()`/`mortgageAt()`/`declareBankruptcy()`; `settleLanding()` derives buy/upgrade/rent/unaffordable.
- `src/lib/components/board/` — `board.svelte` (WAAPI mover + dialogs always mounted), `space-tile.svelte` (ownership chip, pips), `center-hud.svelte` (shadcn Card/Button/Badge + ScrollArea log), `geometry.ts`; arch tests: center-hud, mobile-tiles, corner-tiles, hud-log.
- `src/lib/components/dialogs/` — shared shell (`action-dialog-shell.svelte`, bits-ui, `preventDismissal`) + `buy-dialog`/`upgrade-dialog`/`liquidation-dialog`/`victory-dialog`. `setup-screen.svelte` — count picker + start; `+page.svelte` — shell; `?seed=` + `?credits=` seams.
- `src/styles/*.css` — barrel-imported cascade (tokens → setup → board → hud → dialogs); `board.css` holds tiles + mobile corner/tile block.
- Tests: `tests/e2e/helpers.ts` (`replay(seed,count,script,credits?)`), `movement`/`economy`/`board-tiles`/`smoke` specs (2 viewports). `defects.json`: rev-1…rev-4.
- Remediation (this session): `LogEntry` + `logSeq` in GameState (log capped 12, ids unique); center-hud keys on `entry.id`, renders `entry.text`; mobile corner-glyph in flow; hint/tag reserve 1.2rem; token grid bottom 0.14rem; no `:global()` in plain CSS; `.tile-name` plain block (no anonymous flex item).

## Invariants & gotchas
- Engine purity: zero Svelte/DOM/Math.random; `?seed=` + `?credits=` (credits only alongside seed; 2–4 entries; 0..<1_000_000).
- M2 economy not persisted; `version: 2`. Dialog fulfillment is single-shot via `settleLanding()` (guard on move identity). Landing flow locks controls via derived `dialogOpen`; bankruptcy + End Turn are the only forced-choice flows. Victory = last non-bankrupt player (`resolveWinner`).
- View-layer motion only (WAAPI mover, dialog presence, reduced-motion safe). Cards/trading/help screen/persistence = M3+.
- Mobile (≤560px): HUD docks below board; names un-rotated ≥8px `overflow-wrap: anywhere`; hint/tag ≥7px, index ≥7px; tokens 0.54rem; buttons stacked ≥46px; header New-game ≥44px; corner glyph static 0.6rem; hint/tag reserve 1.2rem; token grid ≥0.14rem from border; `.tile-name` plain block.
- Log contract (new): `GameState.log: LogEntry[]` (never strings); content text repeats legitimately — uniqueness via `logSeq`, never the text; never key a `{#each}` on entry text.
- Plain `src/styles/*.css`: no `:global()` (invalid, silently dropped); use plain selectors. Biome double-quotes/tabs; `npm run format` after editing.

## Test / verification seams
- Unit: `npx vitest run` (108 tests; incl. log-uniqueness + duplicate-text replay + hud-log/corner-tiles arch tests).
- E2E: `npx playwright test` (both viewport projects; full suite 25 passed).
- Screenshots: `npm run build && npm run screenshot` (title screens; m2 captures intentionally not committed).
- Full gate: `npm run verify` bare (never piped).

## Starting points for next session (M3)
- Cards: deck files + engine hooks in `economy.ts`/`game.ts`; card dialogs; add `deck` assertions.
- Setup screen: names/ship colors/icons/speed modifiers; Help screen; Help link from header.
- Persistence: in-memory → localStorage (version 2+), load/save per game; keep reset semantics.
- Do not regress: engine purity, M1/M2 invariants, mobile legibility floor (arch tests), `?seed=` replay determinism.
