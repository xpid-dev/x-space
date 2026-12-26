# RFC — Milestone 6: Autonomous AI Opponents & Save Migration

## Goal
Per-seat Human/AI configuration (2–4 seats), deterministic pure AI engine, view-layer AI turn
controller with pacing + persisted AI Speed, lossless v1→v2 save migration, Help screen + tests.

## Non-Goals (untouched)
- `GameState` schema stays `version: 3` — no engine state migration. Engine rules/prices unchanged.
- M2/M3/M4 gameplay flows, dialogs, and the human turn UX — AI reuses the same engine transitions, not copies.
- Ratchet ceilings: max-file-loc 474, ts-escapes 0, rot-markers 0, lint-warnings 0; engine purity.

## Key Types & Contracts (new)
**Engine — `src/lib/engine/ai.ts` (pure: no Svelte/DOM/localStorage):**
- `type AiProfileId = "conservative" | "aggressive"`; `AI_PROFILES` (label, blurb, tooltip).
- `type SeatConfig = { kind: "human" } | { kind: "ai"; profile: AiProfileId }` (2–4 entries, index-aligned; persisted in v2 save).
- `type AiAction` — discriminated union: `roll` | `dismissCard` | `buy` | `skipBuy` | `upgrade(kind)` | `skipUpgrade`
  | `takeover` | `skipTakeover` | `thrusters` | `payFuel` | `sellUpgrades(index)` | `mortgage(index)`
  | `payRent` | `bankrupt` | `endTurn` (+ internal `roll` covers normal & trapped rolls — engine owns trapped semantics).
- `interface AiMemory { move: MoveRecord | null; buyDeclined; upgradeSkipped; takeoverDeclined; }` (caller-owned, reset on move change).
- `decideAiAction(state, seat, memory): AiAction | null` — pure decision tree:
  1. winner → null · 2. lastCard → dismissCard · 3. active bankrupt → endTurn · 4. human seat → null
  5. fresh turn (lastMove null or player !== current) → roll
  6. trapped (player.inBlackHole, source of truth, not move.trapped): thrusters→thrusters; turns≥AUTO_PAUSE_TURN→roll; conservative&affordable→payFuel; aggressive→roll; else→roll
  7. else landing resolution via shared `decideLanding(state, !memory.takeoverDeclined)`:
     buy → conservative buys only if post-buy credits ≥ 300 & space not a galaxy **or** pair-completing/galaxy; aggressive always if affordable.
     upgrade → conservative: affordable AND post-spend ≥ 300 CR; aggressive: always.
     hostile → conservative: pair-completing only; aggressive: always.
     paid → endTurn · none → endTurn · unaffordable → liquidation steps: sell upgrades (max-refund first) → pay rent if affordable → mortgage(s) (aggressive: keep mortgaging best-first until affordable; conservative: only if single mortgage closes gap) → bankrupt.
- Simulate extras (simulate.ts, optional `seats` param): `runAiTurn` applies actions via canonical engine transitions, bounded by a 64-iteration guard; legacy All-Human path unchanged.

**Stores:**
- `game.svelte.ts` — `seats` `$state`, carried in `GameSetup`; `startGame()` sets it; `#persist()` writes v2 (`seats` top-level); `#restoreFromPayload` restores it (v1→human via save.ts migration); `reset()` clears it. Unused by engine.
- `save.ts` — `SAVE_VERSION=2`; `SavePayload{ saveVersion: 2; savedAt; seed; rngState; state; seats; playerColors; playerIcons }`. `loadSave()`: parse → v2 → validate (total) → return; v1 → `isValidV1Payload` (existing shape rules, version check dropped) → migrate to v2 (seats = `human` per player) → re-persist → return v2. Corrupt/future/unknown versions → clear key → null.
- `ai.svelte.ts` (new store) — `AiController` singleton: subscribes via `$effect` (board), cancels one pending timer per sync, dispatches actions to `gameStore` methods (same API, no duplicate transitions), owns `AiMemory` (reset on move change), reduced-motion → 0ms steppers, else Normal 900–1400ms steps / Fast ~200ms. `.cancel()` on reset/unmount.
- `ai-speed.svelte.ts` (new) — `mode: "normal"|"fast"`, persisted `space-monopoly:ai-speed`, validator enum, reduced-motion read live separately (never persisted).

**View:**
- `setup-screen.svelte` — per-seat segmented Human/AI control (≥44px targets); AI seats reveal profile radio (Conservative / Aggressive); default profile `aggressive`; existing name/color/icon/modifier UI untouched. All-AI allowed (no human seat required); mixed allowed.
- `board.svelte` + `center-hud.svelte` — show AI chip while seat is AI ("AI Pilot acting · round N"); disable Roll/End/fuel/thrusters via `controlsLocked`; `aiBusy` derived from controller.
- board header — persisted AI Speed toggle (compact, mirrors mute/graphics toggle pattern, `data-testid="ai-speed-toggle"`).
- `help-screen.svelte` — AI Pilots section: seats, profiles, pacing/AI Speed, mixed matches + spectator All-AI.

## Files to Create / Modify
- Create: `src/lib/engine/ai.ts`, `src/lib/engine/ai.test.ts`, `src/lib/stores/ai.svelte.ts`, `src/lib/stores/ai-speed.svelte.ts`, AI E2E spec (+helpers seat param).
- Modify: `src/lib/engine/simulate.ts` (+ tests), `src/lib/stores/save.ts` (+ v1 fixture tests), `src/lib/stores/game.svelte.ts`, setup/board/center-hud/help screens + board header.
- Untouched: `types.ts`, `game.ts` engine rules, `.impeccable/`, ratchets.

## Invariants & Edge Cases
- No engine changes except new ai.ts/simulate.ts extension — v1 saves stay valid; seats never in GameState (view-layer/meta only, like colors).
- AI decisions apply only via existing exported engine transitions (buy/upgrade/takeover/fuel/thrusters/sell/mortgage/bankrupt/endTurn/settleRent); no duplicated pricing formulas.
- `memory.move !== state.lastMove` → reset memory (fresh move, not same move).
- buy/upgrade/takeover declines recorded per move so the same move never re-opens the same dialog in an AI loop; takeoverMemory never lets the AI resolve "paid" rent as "hostile".
- Timer cleanup: controller cancels on every sync/reset/unmount; `ai-speed` toggle never touches match state; no double-scheduling.
- Resume validates migrated seats; winner clears save (winners never persisted) — unchanged.

## Verification Plan
- Vitest: ai.test.ts (all branches: buy divergence, upgrades, hostile, black-hole thrusters/fuel/roll, liquidation aggressive-multi-mortgage vs conservative-single-close, determinism, memory/skip transitions); save.test.ts (v1 fixture round-trip → v2 seats all-human; v1 corrupt → null + cleared; v2 round-trip; v1 with mismatched player count → rejected).
- Sim: extend simulate.test.ts — Human-vs-AI 2p & All-AI 2p/3p/4p (seeds, standard match) complete to winner, zero stalls, deterministic across reruns; report rounds/winner.
- E2E (desktop + mobile): ai-seat setup (Human/AI segmented + profile picker), mixed match with AI seat takes real turns (log shows AI), All-AI spectator completes, AI speed toggle persists across reload, v1 save injected via localStorage → reload → Resume → board + human seats (no console errors). Extend helpers `startGame(page, seed, count, { seats })`.
- `npm run verify` bare; inspect 3 PNGs once; commit.
