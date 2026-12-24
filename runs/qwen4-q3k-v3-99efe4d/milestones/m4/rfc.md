# RFC — Milestone 4: Persistence, Polish & Audio

## Goal & Non-Goals
**Goal:** (1) auto-save/resume via versioned `localStorage`, (2) cohesive dark sci-fi polish + responsive layout on every screen/dialog, (3) Property Inspector on tile click, (4) synthesized Web Audio SFX with persistent mute, (5) deterministic headless balance sim (50+ seeded standard matches) + E2E for reload/inspector/mute.
**Non-Goals:** no new gameplay rules beyond a possible transparent escalation mechanic; no server/network; engine stays pure (no DOM imports); don't break REV-1 rematch contract, dialog-exit helper rule, or the four defects.json checks.

## Key Types & Contracts
- **Save envelope** (`src/lib/stores/persistence.ts`, pure + unit-testable with an injected `Storage`-like interface):
  `{ v: 1, playerCount, startOptions, state: GameState, prompt: PendingPrompt | null, log: string[] }` — persisted after every transition. `GameState`/`DeckState` are already serializable; **events never persist** (handoff rule). `prompt` persists because a drawn `card` prompt's cardId lives only there. RNG streams are *not* persisted (`#diceRng` derives from forced faces or Math.random per call — resume needs no stream state).
  Key: `x-space/save/v1`. Load = try/catch parse + shape validation (version, BOARD_SIZE, phase, player count); corrupt/incompatible ⇒ delete key, no Resume offer. Save cleared on victory, quit, and Start New Game. Storage access fully try/catch'd (private-mode safe).
- **Resume flow:** store exposes `savedMatch` (loaded once at init) + `resume()` / `discardSave()`; SetupScreen shows a Resume dialog when `savedMatch` is valid and `phase === "playing"`.
- **`src/lib/audio/sfx.ts`:** lazy singleton `AudioContext` created/resumed on first user gesture; `play(name)` for `dice | step | warp | blackhole | credits | outpost`, built from oscillators + noise buffers (no assets). Pure synthesis-parameter tables exported for tests; a fake-context unit test asserts wiring. Mute flag persisted at `x-space/mute/v1`; HUD toggle drives it; muted ⇒ no-op, no context creation.
- **PropertyInspector:** view-only popover/sheet from `Tile` click — rent table (all tiers), upgrade cost, owner name/ship swatch, mortgage state, corner/card space descriptions. Reads store state; mutates nothing, so turns are undisturbed.

## Files to Create / Modify
- Create: `src/lib/stores/persistence.ts` (+ `persistence.test.ts`), `src/lib/audio/sfx.ts` (+ `sfx.test.ts`), `src/lib/components/hud/PropertyInspector.svelte`, `src/lib/engine/simulation.test.ts` (mulberry32 seeded bot: always buy/build when affordable, settle debt, declare bankruptcy when forced), `tests/e2e/{persistence,inspector,audio}.spec.ts`.
- Modify: `stores/game.svelte.ts` (save hook after every transition, `savedMatch`/`resume()`/`discardSave()`, fire SFX from roll/rent/warp/card events), `Tile.svelte`/`Board.svelte` (click → inspector), `Hud.svelte` (mute toggle), `VictoryModal.svelte` (clear save on victory), `SetupScreen.svelte` (resume dialog + QA touch-floor fixes), `HelpScreen.svelte` (document escalation if added), `economy.css` for all new styles (**app.css is at the ratchet ceiling**).

## Invariants & Edge Cases
- Save only while `phase === "playing"`; never persist mid-`?setup=`-seam garbage (seams remain E2E-only; resume ignores them).
- Corrupt JSON, wrong `v`, tampered fields ⇒ graceful reset, no crash, no console error leakage.
- bits-ui Switch drops `data-testid` — assert inner `[role=switch]`; dialogs matched via `[data-state="open"]` only.
- QA minors to fold in: ≥44px touch targets (setup swatches/icons/switch, Mortgage), dialog scrims, `¢`→`CR` copy per docs, orphan-row swatch wrap, raw wormhole ring indices in subtitles.
- Tile typography stays container-driven; dice clamp untouched.
- **Balance:** run the sim first; if standard matches stall from Mission Grant inflation, add a transparent escalation (e.g., Mission Grant decays with round — copy documented in Help), never a silent cap or default Turn Limit. Sim must assert: all 100 matches end by elimination, zero crashes, generous turn ceiling far below any hidden limit.
- Audio must survive autoplay policy: nothing plays before first gesture; toggle state honored across reloads.

## Verification Plan
- **Unit (vitest):** persistence round-trip + corrupt/version-mismatch/malformed shapes + save/clear lifecycle; store tests for resume restoring exact state incl. pending card prompt and rematch options cache; sfx fake-context wiring + mute no-op; simulation suite (50×2P + 50×4P seeded, modifiers OFF) with pass/fail turn-range stats.
- **E2E (Playwright):** persistence.spec — mid-turn reload restores positions/credits/ownership/open dialog; discard-save path clears storage. inspector.spec — tile click opens inspector with rent table/owner on desktop+mobile, turn state unchanged after close. audio.spec — mute toggle persists across reload and gates `AudioContext` creation.
- Existing 116 unit / 74 E2E tests + 4 defects.json checks must stay green. Then bare `npm run verify`, screenshot review via readonly subagent against DESIGN-BRIEF, one fix pass if needed, commit.