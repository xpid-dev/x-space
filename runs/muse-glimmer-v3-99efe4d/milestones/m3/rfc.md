# RFC — Milestone 3: Space Twists, Cards & Speed Modes

## Goal & Non-Goals

**Goal:** Card decks with real engine effects + `Dialog` presentation; Setup with custom names/colors/icons and 3 Fast-Pace Modifiers (all default **off**); Help screen from Setup and HUD; hotseat turn-handoff banner; unit + E2E coverage, prior gates green.

**Non-goals:** Persistence/`localStorage` (M4), audio (M4), AI/trading (M6–7), new board geometry, trading. No new npm deps (Bits UI `Switch`/`Dialog` already present). Engine stays pure/synchronous; all motion view-layer.

## Key Types & Contracts

- `src/lib/engine/cards.ts` (new): `CardDefinition { id, deck, title, flavor, summary, keepable?, effect }`; effect discriminated union: `{kind:"moveTo",spaceIndex} | {kind:"moveForward",spaces} | {kind:"collect",amount} | {kind:"pay",amount} | {kind:"payPerOutpost",amountPer} | {kind:"keepable"}`. 14 Anomaly + 14 Transmission cards (12–16 spec). `DeckState { draw: CardId[]; discard: CardId[] }`, `GameState.decks: Record<"anomaly"|"transmission", DeckState>`. `createDeckState(rng?)` Fisher–Yates over a copy. `drawCard(state, playerId, deck, rng?): { state, card }` — pops draw pile; if empty, reshuffles **discard** into draw first (non-repeating cycle, no replacement). Keepable cards go to `Player.heldCards` and are **not** discarded.
- Effect rules (pin in tests): money effects clamp at 0 credits (no card-driven liquidation/bankruptcy); `payPerOutpost` charges per total development tier across owned, unmortgaged properties; card moves set position only — **no Earth payout, no chain** (no wormhole/card retrigger, no buy/upgrade offer; result landing = `none`). `moveTo 14` traps (`inBlackHole`, turns=0) unless player holds `escape-thrusters`, which is consumed instead. `computeLanding` gains `{kind:"card", spaceIndex, deck}`; `+page` draws **after** animation settles, opens `CardDialog`, blocks Roll/End Turn while `pendingCard` non-null.
- `src/lib/engine/setup.ts` (new): `ShipIcon` union, color/icon palettes, `PlayerConfig { name, color, icon }`, `GameOptions { players?: PlayerConfig[]; modifiers?: { quickStart?, turnLimit?, hostileTakeover? }; rng?: () => number }`, `normalizePlayerConfigs()` (trim, ≤16 chars, empty→default, dedupe by numeric suffix, unknown color/icon→default). `createGame(count, startingCredits?, options?)` — 2-arg calls unchanged. `Player` gains `icon`, `heldCards: string[]`; `GameState` gains `modifiers`, `round` (starts 1), `decks`.
- Modifiers: **Quick Start** — shuffled priced spaces, first 2 unowned per player dealt **free** (no credit check). **Turn Limit** — `endTurn` increments `round` on wrap to player 0; after 20 full rounds `turnLimitWinner(state)` = highest `netWorth` (credits + Σ owned price, mortgaged at half price; tie → lowest index); `winnerId()` (last-standing) untouched — HUD picks `winnerId ?? turnLimitWinner`. **Hostile Takeover** — `computeLanding` returns `{kind:"takeover", spaceIndex, ownerId, price}` for opponent-owned, **un-upgraded (tier 0), unmortgaged** priced space when affordable at 2× base; else falls back to normal rent. New `takeoverProperty()` transfers ownership (tier stays 0) and pays owner 2× price.

## Files to Create / Modify

- Create: `engine/cards.ts`, `engine/cards.test.ts`, `engine/setup.ts` (+`setup.test.ts`), `hud/CardDialog.svelte`, `hud/TurnHandoff.svelte`, `components/HelpScreen.svelte`, `tests/e2e/twists.spec.ts`.
- Modify: `engine/{types,game,economy}.ts` (state fields, `computeLanding`, `takeoverProperty`, `netWorth`, `turnLimitWinner`, `endTurn` round, Black Hole thruster-consume in `movePlayer` path); `routes/+page.svelte` (config state, `pendingCard`, help screen, handoff trigger, turn-limit victory); `components/SetupScreen.svelte` (per-player editors, modifier `Switch`es, Help button); `hud/CenterHud.svelte` (Help button); `app.css` (handoff keyframes, reusing dialog motion language).

## Invariants & Edge Cases

- **Dialog contract (REV-1-DIALOG):** `CardDialog` controlled `open={pendingCard !== null}` + `onOpenChange → onDismiss` (clears only the pending flag — effect already applied, never re-draw). Effect applies once, at draw, before the dialog opens.
- **Deck:** draw order is a permutation; reshuffle only from discard; keepable cards never enter discard; both piles empty is impossible (deck always complete across draw+discard+held).
- **No regressions:** `winnerId() === 0` is falsy — always `!== null` checks. Roll/End Turn disabled while `busy || pendingAction || pendingDebt || pendingCard`. Manual `GameState` literals in tests must be audited for new required fields. All prior `defects.json` checks stay pinned.
- **Handoff:** shown on match start, `endTurn`, and bankruptcy advance; keyed by turn sequence; timer cleaned on unmount; `prefers-reduced-motion` → instant show/hide, no slide. Help from HUD preserves `game`/`pending*` state untouched (screen switch only).

## Verification Plan

- **Vitest:** `cards.test.ts` — deck sizes 12–16, unique ids, seeded-rng shuffle is a permutation, full cycle then reshuffle, keepable held/not discarded, each effect (collect, pay clamp, payPerOutpost, moveTo/trap, thruster consume, no-chain). `setup.test.ts` — normalization (trim/cap/dedupe/fallback), Quick Start (2 distinct unowned/player, free), Turn Limit (round wraps, winner incl. mortgaged half-price, tie-break), Hostile Takeover (eligible/transfer, tier>0/mortgaged→rent, unaffordable→rent).
- **E2E:** `twists.spec.ts` (both viewports, zero `pageerror`/`console.error`) — setup custom name/color + modifier toggles persist into match; Help opens from Setup and HUD and returns without losing the turn; `?dice=2,2` lands on space 4 → `[role="dialog"][data-state="open"]` card dialog; End Turn shows handoff banner naming next player.
- **Gate:** `npm run verify` bare once; inspect desktop/tablet/mobile screenshots for Setup/Help legibility and overflow.
