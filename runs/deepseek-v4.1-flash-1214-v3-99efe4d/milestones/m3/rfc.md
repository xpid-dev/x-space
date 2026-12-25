# RFC — Milestone 3: Space Twists, Cards & Speed Modes

## Goal & Non-Goals
- **Goal:** Ship complete engine-driven card decks, configurable setup (names/colors/icons + 3 optional modifiers), Help screen, and hotseat turn-handoff banner, all responsive and motion-polished.
- **Non-goals:** No persistence/schema migration or audio (M4), no AI/trading (M6–M7), no rule-change to M1/M2 movement/economy/liquidation outside explicit modifier/card hooks. Modifiers default **all OFF** and are never silently enabled.

## Key Types & Contracts
- `types.ts` additions:
  - `ShipColor`, `ShipIcon`, `PlayerSetup { name; color; icon }`; `Player` gains `color` / `icon`.
  - `GameModifiers { quickStart; turnLimit; hostileTakeover }`; `GameState` gains `modifiers`, `round` (starts 1), `decks: Record<CardDeck, DeckState>`, `pendingCard`, `lastCard`, `takenOver?` metadata as needed.
  - `CardDefinition`/`CardEffect` discriminated union: `credits` (±), `fee` (flat), `per-upgrade-fee`, `move-to` (with Earth-grant flag; e.g. Moon), `trap-black-hole`, `grant-thruster`. 16 unique cards per deck (within 12–16). Card metadata is the single source of truth for dialog copy and Help.
  - `DeckState { drawPile: readonly CardId[]; discardPile: readonly CardId[] }`; Fisher–Yates shuffle with injectable `rng`. Draw pops top, discards after use; empty draw pile reshuffles discard (never repeats before exhaustion). Kept Escape Thrusters leave the deck cycle into `Player.heldThrusters` and return to discard when spent.
  - New phases: `card-draw` (dialog open; effect applies on `resolveCard(state, choice)` so landing economy/debt resolves after acknowledge) and `takeover-decision`; `BlackHoleAction` adds `"thruster"`; `DebtReason` adds `"card"`.
  - `GameEvent` adds `card`, `card-kept`, `takeover`, `time-limit`; `LogTone` adds card/turn variants.
- `createGame(playerCount, options?)` stays backward-compatible; `options` accepts `{ players?, modifiers?, rng? }`. Store mirrors `startGame(playerCount, options?)` and retains last setup for Rematch.
- **Modifier rules:** Quick Start deals each player 2 random unowned *properties* (no galaxies, no cost, level 0). Turn Limit ends after 20 completed rounds (round increments when turn wraps past the last active player); winner = highest `credits + sum(owned property/galaxy base price)` (tie-break credits, then lowest id). Hostile Takeover offers 2× base price on an opponent's level-0, unmortgaged property before rent: accept transfers title and price, no rent; decline/unaffordable falls through to normal rent.
- **Card effects:** Card fee shortfalls follow existing liquidation protocol (full debt, never clamp credits); fuel-only resume logic remains guarded. Card movement resolves landing economy/trap after acknowledge.

## Files to Create / Modify
- **Create:** `src/lib/engine/cards.ts`, `src/lib/engine/modifiers.ts` (quick start/net worth/turn-limit helpers to keep `game.ts` under LOC ceiling), `src/lib/engine/cards.test.ts`, `src/lib/engine/modifiers.test.ts`.
- **Modify engine:** `types.ts`, `game.ts` (wire createGame/decks/card phase/turn limit/thruster escape, pass rng), `economy.ts` (card-space landing → `card-draw`, hostile takeover prompt/resolution), `liquidation.ts` only as needed for `"card"` debt.
- **Modify store/UI:** `stores/game.svelte.ts` (config, resolveCard, resolveTakeover, help open/close, banner key, logs); `SetupScreen.svelte` + `setup.css`; new `HelpScreen.svelte` (overlay/dialog preserving board state), `CardDialog.svelte`, `TakeoverDialog.svelte`, `TurnBanner.svelte`; `BoardScreen.svelte` (Help button in visible game header, banner in flow, dialogs); `GameHud.svelte` (thruster action, modifier/round status, Help affordance); `TokenLayer.svelte`/`colors.ts`/`SpaceTile.svelte`/`VictoryModal.svelte` for custom colors/icons and turn-limit copy/standings; `SpaceTile` must keep QA-2 label/token-grid geometry untouched.
- **Tests:** extend `game.test.ts`; new E2E specs (`cards.spec.ts`, `modifiers.spec.ts`, `help-handoff.spec.ts`), update `helpers.ts` only additively; keep `defects.json` checks valid.

## Invariants & Edge Cases
- **QA-1 trap:** preserve `.roster-preview-item` / `.preview-name` with default text exactly `Commander 1..4`, full width/no ellipsis for 2–4. Custom names are edited via inputs whose value updates the preview label; blank trims to default; max length safe. All new buttons/inputs ≥44px touch target.
- **REV-1 trap:** unaffordable fuel fee still enters liquidation for full 50 CR; `"card"` debt must not trigger `continueFuelDebtRelease`. Bankruptcy/elimination skips inactive players and releases assets as before.
- **Deck invariants:** no card repeats until deck exhaustion; keep/discard accounting preserves every card; empty deck/limbo handled gracefully; held thrusters cannot be drawn; deterministic `rng` tests never touch `Math.random`.
- **Modifier guards:** all existing scenarios with default options behave identically (existing tests must pass unchanged). Turn-limit only finalizes from `awaiting-end-turn`, never overrides bankruptcy winner. Hostile Takeover only on `phase` landing when eligible and affordable; does not fire for own/mortgaged/upgraded/galaxy spaces.
- **Motion/accessibility:** Card/Takeover use `ActionDialog` motion language (opacity/scale/filter, reduced-motion disabled); Help is scrollable and fits `100dvh−1.5rem`; handoff banner sits in layout flow (never overlays header/tiles/controls) and respects reduced motion; timers/listeners cleaned up.
- **Architecture:** zero Svelte/DOM imports in `engine`; no `any`/TODO; respect file LOC ratchet. Help copy mirrors exact implemented numbers/rules.

## Verification Plan
- **Unit:** deck size/unique ids/no-repeat cycling/reshuffle/keep-thruster/return-on-use; every card effect (credits, flat/per-upgrade fee, move-to Moon + Earth grant, Gravity Surge trap, thruster escape, fee shortfall → liquidation/settle/bankrupt); quick start; hostile takeover all branches; turn limit 20-round winner/net-worth/tie-break; default options parity.
- **E2E:** setup custom names/colors/icons + modifier toggles reflected in game; Help opens from Setup and board HUD, closes without changing active turn/phase; card dialog transition + acknowledge effect + Escape Thruster keep/use; hostile takeover accept/decline; turn-limit victory; handoff banner appears/animates on turn change and clears; all new dialogs fit viewport with ≥44px targets; zero console/page errors. Re-run QA-1/QA-2/REV-1 checks.
- **Gate:** `npm run verify` bare once, inspect `.impeccable/review/{desktop,tablet,mobile}.png` via readonly subagent, fix any visual/copy regression, re-verify if changed, commit locally.
