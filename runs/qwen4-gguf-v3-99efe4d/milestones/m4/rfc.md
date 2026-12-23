# RFC — Milestone 4: Persistence, Polish & Audio

## Goal & Non-Goals
**Goal:** (1) auto-save + resume with versioned saves, (2) full dark sci-fi polish on every screen/dialog + responsive, (3) Property Inspector, (4) synthesized Web Audio SFX + persistent mute, (5) deterministic balance-sim suite + E2E for persistence/inspector/mute.
**Non-Goals:** no engine rule changes except a documented economy escalation if sims stall; no server/network; board.ts and `app.css` stay frozen (ratchet: max-file-loc 815); no new screens beyond a resume prompt on Setup.

## Key Types & Contracts
- **Save envelope** (`src/lib/stores/persistence.ts`): `{ v: SAVE_VERSION, savedAt: number, game: GameState, phase: TurnPhase, pendingDecision: LandingDecision | null, pendingCard: DrawnCard | null, message: string }`. `SAVE_VERSION = 1` bumped on any shape change; mismatch or failed structural validation → discard key silently.
- **localStorage keys:** `x-space.save.v1` (match) and `x-space.mute` (independent, survives save resets).
- **Restore semantics:** rehydrate store fields verbatim (game, phase, pendingDecision/Card, resumePhase reset to `awaitingEndTurn`), so a mid-card or mid-buy refresh resumes exactly. Rebuild handoff banner from `game.players[game.currentPlayerIndex]`. Winner persisted → VictoryDialog re-opens.
- **`src/lib/audio/sfx.ts`:** zero-asset WebAudio synthesis; `AudioContext` created lazily on first user gesture; exported `playSfx(kind)` with kinds `dice | step | warp | blackhole | credits | outpost | click`; all nodes stop+disconnect (no leaks). Mute state in `src/lib/audio/mute.svelte.ts` (persisted via the `x-space.mute` key); store actions call `playSfx` at the right transition points (roll → dice; movement animation legs → step; warp/trap/grant/build outcomes → respective).
- **Inspector:** `inspected` (tile index | null) in game store; Tile click opens a Popover/sheet (non-modal, turn-safe — reads `game` only, never touches phase). Content: rent table (4 tiers), upgrade cost/tier, owner + mortgaged flag; corner/card/wormhole tiles get their own info panels.

## Files to Create / Modify
- **Create:** `src/lib/stores/persistence.ts` (+ `.test.ts`), `src/lib/audio/sfx.ts`, `src/lib/audio/mute.svelte.ts`, `src/lib/engine/simulation.ts` (seeded PRNG + headless match policy) and `src/lib/engine/simulation.test.ts`, `src/lib/components/board/TileInspector.svelte`, `src/m4.css` (all M4 styles; app.css untouched), `tests/e2e/persistence.spec.ts`, `tests/e2e/inspector.spec.ts`, `tests/e2e/audio.spec.ts`.
- **Modify:** `game.svelte.ts` (persist-after-transition hook, resume/reset actions, mute wiring, inspector state), `+page.svelte` / `+layout.svelte` (resume prompt on Setup), `Tile.svelte` (click → inspector), `HudPanel.svelte` (mute toggle), Setup/Help/Victory dialogs + `Board.svelte` polish, `support.ts` (seams for reload/inspector tests), HelpDialog copy documenting any economy escalation.

## Invariants & Edge Cases
- Engine stays pure: persistence/audio live in stores/audio layers; sim harness drives `rollDiceAndMove(state, injectedRoll)` — no `Math.random` in tests.
- Corrupt/incompatible save (bad JSON, wrong `v`, missing fields) must never crash boot: catch, remove key, land on Setup with no resume offer.
- Autosave writes must not run during SSR/prerender (`+layout.ts` is static/prerender — guard `localStorage` access).
- QuotaExceeded on save → swallow (game continues in-memory).
- Audio must respect autoplay policy (context only after gesture) and `prefers-reduced-motion` is irrelevant but mute is persistent across reloads.
- Inspector must never alter phase/dialogs; opening it during an open dialog is suppressed or layered safely.
- Simulation: liquidation resolved deterministically (auto liquidate cheapest-first, else bankruptcy); assert elimination victory, no throw from `endTurn`, turn budget (target 10–20 human minutes ⇒ cap ~600 turns as a *test assertion*, not engine behavior). If Mission Grant inflation stalls matches, add transparent late-round rent escalation (documented in Help) rather than a silent turn cap; keep all existing unit tests green.
- Ratchets: ts-escapes 0, rot-markers 0, lint-warnings 0, every new file ≤815 LOC (split simulation/persistence if needed).

## Verification Plan
- **Unit:** `persistence.test.ts` (round-trip, version mismatch discard, corrupt JSON recovery, mute key independence); `simulation.test.ts` (≥50 seeded matches: 2p and 4p, modifiers OFF — all complete by elimination, no crashes, turn counts within budget; report median/max turns). Existing 142 tests must stay green.
- **E2E (Playwright):** reload mid-turn restores exact state (credits/owners/log via `window.__spaceMonopoly` seam); resume vs. new-game prompt; corrupt save → clean Setup; tile click opens inspector with correct rent/owner; mute toggle persists across reload and silences (spy on AudioContext); all run at desktop + mobile.
- **Gates:** `npx vitest run`, `npm run verify:fast` while iterating; final bare `npm run verify`; one screenshot pass inspected against `docs/DESIGN-BRIEF.md` on all three viewports; then commit.
