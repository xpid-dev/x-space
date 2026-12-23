# RFC — Milestone 3: Cards, Speed Modifiers, Setup, Help, Handoff

## Goal
Card decks (Cosmic Anomaly / Subspace Transmission) drawn at spaces 4/11/18/25 with full
engine effects + Dialog presentation; extended Setup (names, ship colors/icons, three
Fast-Pace Modifiers); Help screen reachable from Setup + board HUD; animated hotseat
turn-handoff banner; expanded unit/E2E tests.

## Non-Goals
- Persistence (no localStorage exists today; spec doesn't require it).
- Milestone 4+ (AI, trading, graphics); board.ts stays frozen; app.css stays at 815 lines
  (new styles go in `src/m3.css`, imported after m2.css).

## Key Types & Contracts
- `types.ts`: add `CardId`, `CardEffect` (discriminated union: `credits±`, `payPerUpgrade`,
  `moveTo(index)`, `moveBy(±n)`, `trapAtBlackHole`, `gainKeepable("escapeThrusters")`),
  `DeckState { drawPile, discardPile }`, `PendingCard { deck, card, playerId }`;
  `GameState.decks: { cosmicAnomaly: DeckState; subspaceTransmission: DeckState }`,
  `GameState.round` (1-based completed-round counter), `GameState.modifiers`,
  `Player.heldCards: readonly CardId[]`, `Player.color/icon` (view data on the model is fine —
  engine ignores them), `PlayerSetup` input type.
- `cards.ts` (new): 14 cards per deck; `shuffleWith(rng)` (Fisher–Yates, injectable
  `rng?: () => number` for determinism, mirrors the injected-roll pattern); `drawCard(state,
  deck)` pops from drawPile, reshuffles discard when exhausted (never repeats until both
  piles drain — testable), applies effect purely, appends log. Effects that move/trap the
  player (Gravity Surge → 14 trapped, Hyperjump → 27) do NOT pay Earth grant and do not
  chain-warp; the store re-derives `resolveLanding` at the FINAL position afterward, so
  Hyperjump naturally buys/pays rent on The Moon.
- `economy.ts`: `netWorth(state, id)` = credits + Σ price (mortgaged counts at 50%);
  `resolveLanding` gains hostile-takeover branch → new decision kind `"takeover"`
  {index, price: 2×base, owner} (only when modifier on, property un-upgraded, not
  mortgaged); new `acceptTakeover(state, index)` (pay 2× price TO the opponent owner;
  ownership flips; upgrades stay 0 by rule). Rent decision unchanged otherwise.
- `game.ts`: `createGame(setup: PlayerSetup | PlayerCount)` — Quick Start deals 2 unowned
  properties per player (shuffled pool via rng, dealt round-robin, logged); Escape Thrusters
  consumed for free release in `payFuelAndRelease` AND auto-pay/doubles-escape (card
  discarded on use); `endTurn` increments `round` on wraparound and, when Turn Limit is on,
  sets winner by `netWorth` at round 20 (ties → lowest index; logged).
- Store: new DialogKind `"card"` + `"takeover"`; `pendingCard` shown once per draw;
  `startMatch(setup)`; `helpOpen` flag; banner driven by `currentPlayerIndex` change.

## Files
- Engine: `cards.ts` (new), `types.ts`, `game.ts`, `economy.ts` (+tests: `cards.test.ts` new).
- Store: `game.svelte.ts`, `test-seam.ts` (extend `getDialog` kinds, `setInjectedRng`? no —
  deck order injected via debug seam `debugSetDecks` or seeded rng in startMatch for E2E).
- Setup: `SetupScreen.svelte` (names inputs, color swatches from SHIP_COLORS, icon picker,
  three `Switch` modifier toggles); `startMatch` signature change (keep overload compat).
- Board/HUD: `dialogs/CardDialog.svelte`, `dialogs/TakeoverDialog.svelte` (or one Claim
  dialog w/ dual actions), `HelpDialog.svelte` (full-screen overlay, same bits-ui motion —
  built on bits-ui primitives, NOT the shadcn wrapper, per M2 lesson), `TurnBanner.svelte`,
  HUD help button; mount once in `GameDialogs.svelte`/`Board.svelte`.
- Styles: `src/m3.css`; E2E: `cards.spec.ts`, `setup.spec.ts` (or extend smoke/economy).

## Invariants & Edge Cases
- Decks: no card repeats within a full cycle; reshuffle when draw pile empties; held
  Escape Thrusters excluded from discard while kept; two decks are fully independent.
- Card draw happens INSIDE `rollDiceAndMove` (pure engine) before landing resolution; a
  card that traps the player must not also re-trigger card logic (Black Hole isn't a card
  space, fine). Liquidation from a card payment (Solar Flare/Hull Repair while broke)
  reuses the existing debt→resume-phase machinery (`resumePhase = "awaitingEndTurn"`).
- Hostile takeover: never on upgraded/mortgaged/own properties; buyer needs 2× price or
  enters the existing liquidation flow (creditor = seller); seller's pair bonus re-checks
  automatically since it derives from `owners`.
- Turn Limit wins mid-liquidation: winner check runs only in endTurn (match over blocks
  endTurn — acceptable, document).
- Backcompat: `createGame(n)` overload keeps M1/M2 tests green; existing seam ids/flow
  untouched; no regression in `getDialog` sequencing (M2 "resolve once" invariant).
- Reduced motion respected for banner/dialogs; banner is aria-live polite, non-blocking.

## Verification Plan
- Unit (`cards.test.ts`): seeded shuffle determinism, 14-card cycle w/o repeats, reshuffle
  from discard, every card effect applied to state + log, Escape Thruster free-escape in
  all three release paths, keepable not discarded until used.
- Unit: Quick Start deals (deterministic rng, 2–4 players), Turn Limit round-20 winner by
  net worth (mortgaged 50%, ties), Hostile Takeover decision gating + accept/rent paths,
  `netWorth` math.
- E2E: draw-card dialog appears on space 4/11/18/25 with effect applied (seeded deck via
  seam), takeover dialog flow, setup→names/colors/modifiers→match start, help opens from
  both entry points without breaking turn phase, turn banner shows next pilot; run full
  existing suite (95 unit + all specs) — zero regressions.
- Gates: `npm run verify:fast` while iterating; bare `npm run verify` once; inspect the
  three screenshots via readonly subagent against DESIGN-BRIEF; commit.