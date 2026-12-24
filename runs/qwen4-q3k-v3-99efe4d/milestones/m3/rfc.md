# RFC — Milestone 3: Space Twists, Cards & Speed Modes

## Goal & Non-Goals
**Goal:** Two working card decks with styled draw dialogs; expanded Setup (names, ship colors/icons, 3 Fast-Pace Modifiers); Help screen from Setup + HUD; hotseat turn-handoff banner; expanded unit + E2E tests.
**Non-Goals:** localStorage persistence (M4), AI, trading/auctions, board geometry changes, app.css edits (at ratchet ceiling 775/779 — all new styles go in `src/economy.css`).

## Key Types & Contracts (`src/lib/engine/types.ts`)
- `CardId` union (12 anomaly + 12 transmission ids; each card = `{ id, deck, title, icon, text, effect }`).
- `DeckState { drawPile: CardId[]; discardPile: CardId[] }` — both decks live on `GameState.decks` (serializable; fine for M4).
- `Player` gains `ship: { color: string; icon: string }` and `kept: readonly CardId[]` (Escape Thrusters).
- `GameState` gains `decks: Record<DeckKind, DeckState>`, `round: number` (starts 1; incremented in `endTurn` when index wraps to first solvent player).
- `Modifiers { quickStart: boolean; turnLimit: boolean; hostileTakeover: boolean }` — stored on `GameState.modifiers` (persist-safe).
- New `GameEvent`s: `card-drawn {playerId, deck, cardId}`, `card-effect {…summary}`, `thruster-used`, `properties-dealt`, `round-limit`, plus existing union extended.
- New prompt kinds: `PendingPrompt = … | { kind: "card"; cardId; deck } | { kind: "takeover"; spaceIndex; price }`.

## Engine (`src/lib/engine/cards.ts`, `game.ts`)
- `createDeck(ids, rng)` Fisher–Yates; `draw(deck)` pops drawPile → moves to discard; when empty, reshuffle discard (copy + shuffle) — never repeat within a cycle; deterministic under injected `Rng`.
- `createGame(playerCount, opts?: { names?, ships?, modifiers? })` — Quick Start deals 2 random unowned properties per player from `propertyIndices()` via one shuffled rng pass (skip galaxies/corners; ownership unbuilt/unmortgaged).
- `drawCard(state, rng): TransitionResult` — pure; applies effects: credits ±, move to ring index (Hyperjump → 27, Gravity Surge → 14 trap), rent collection, Solar Flare = 25 × own upgrade-tier count, Escape Thruster → push to `player.kept` (discard on match end).
- Black Hole entry (`applyMove` landing 14 or card-sent): if `kept` contains thruster → consume it, ship is **not** trapped (`thruster-used` event).
- `hostileTakeover(state): TransitionResult` — opponent-owned, `upgrades === 0`, unmortgaged property space; pay `2 × space.price` to owner, transfer ownership; only offered when affordable (else fall through to normal rent/debt path).
- `endTurn`: round wrap → if turnLimit and `round > 20`, set `phase: "victory"`, winner = highest **net worth** (credits + Σ unmortgaged prices + Σ upgrade sell values, via `economy.ts` helpers — add `netWorth()` there).
- Store (`game.svelte.ts`): `roll()` derives `card` prompt when landing on a card space; dialog "Continue" applies the drawn effect (draw happens at prompt time so the dialog is the reveal). `#derivePrompt` adds `takeover` branch. `advance()` bumps a `handoffNonce` for the banner. New `?cards=` query-param rng seam (float list, same lazy pattern as `?dice=`) for deterministic card E2E.

## Files to Create / Modify
- **Create:** `src/lib/engine/cards.ts` (+ `cards.test.ts`), `src/lib/components/hud/CardDialog.svelte` (reuse `ActionDialog` shell), `src/lib/components/hud/HandoffBanner.svelte`, `src/lib/components/help/HelpScreen.svelte`, `src/tests` seams as needed, `tests/e2e/cards.spec.ts`, `setup.spec.ts`, `help.spec.ts`, `handoff.spec.ts`.
- **Modify:** `engine/types.ts`, `engine/game.ts`, `engine/economy.ts` (+ `netWorth`), `stores/game.svelte.ts` (config-aware `start`, new prompts/actions), `components/setup/SetupScreen.svelte` (name inputs, color/icon pickers from `SHIPS`/lucide, `ui/switch` modifier toggles), `hud/Hud.svelte` (Help button), `hud/GameDialogs.svelte`, `hud/Tile.svelte` (per-player ship color/icon), `routes/+page.svelte` (view switch: setup | board | help), `economy.css` (all new styles), `docs` untouched.

## Invariants & Edge Cases
- Engine stays pure/synchronous; rng injected everywhere nondeterminism touches (dice + cards + quick start). Events never on `GameState`.
- Deck exhaustion: reshuffle from discard mid-game must not lose cards; Escape Thruster stays in hand, never re-drawn, auto-consumed on Black Hole entry only.
- Never name a component local `state`; matchMedia/WAAPI only in onMount/$effect; honor `prefers-reduced-motion` via existing global collapse.
- **Dialog-exit contention (defect #3):** card dialog and all E2E endTurn helpers match `[data-testid=…][data-state="open"]` only.
- Tile typography floor (defects #1/#2) untouched — no dice/tile style changes; help screen uses Scroll-area, never blocks board state.
- Turn Limit ties: lowest player id wins (document in Help copy). Victory modal reused for round-limit wins.
- Setup with `?setup=`/`?dice=` seams must keep working (existing E2E must not regress).
- Handoff banner: `aria-live="polite"`, auto-dismiss, never covers Roll/End Turn buttons; suppressed when victory or debt dialog open.

## Verification Plan
- **Unit (`cards.test.ts` + extend `game.test.ts`):** seeded-rng shuffle determinism; draw → discard → reshuffle cycle (all 12 cards seen before repeat); each anomaly/transmission effect applied to state (credits, position, trap); thruster keep + free Black Hole exit; Quick Start deals exactly 2 unique unowned properties/player; Turn Limit triggers victory at round 20 with correct net-worth winner (tie → lowest id); Hostile Takeover transfers ownership at 2× price, blocked when upgraded/affordable-fail.
- **E2E:** `cards.spec.ts` — deterministic `?dice=`+`?cards=` seam: land on card, dialog opens (`data-state="open"`), Continue applies effect, exit-transition back-to-back; `setup.spec.ts` — names/colors/modifiers configure, match starts; `help.spec.ts` — opens from Setup and HUD mid-match, turn state intact after close; `handoff.spec.ts` — banner appears after End Turn with correct player name.
- **Gates:** `npm run verify:fast` while iterating; bare `npm run verify` once; inspect `.impeccable/review/*.png` once via readonly subagent against DESIGN-BRIEF.