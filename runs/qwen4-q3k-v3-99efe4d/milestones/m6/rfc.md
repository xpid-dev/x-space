# RFC — Milestone 6: Autonomous AI Opponents & Save Migration (v1→v2)

## Goal
Per-seat Human/AI config (2 profiles, mixed + All-AI spectator), pure `engine/ai.ts` decisions,
paced view-layer AI controller with persisted speed + reduced-motion + leak-free cleanup,
lossless localStorage `v1→v2` migration (legacy seats default Human), Help copy, Vitest + E2E.

## Non-Goals
No engine rule changes, no new dependencies, no touch to graphics/effects/palette code, no change
to dice/card/setup seams' contracts, no new dialogs.

## Key Types & Contracts
- `types.ts`: `export type AiProfile = "conservative" | "aggressive"`. Extend `StartOptions` with
  `readonly controllers?: readonly ("human"|"ai")[]` and `readonly aiProfiles?: readonly AiProfile[]`
  (pure data — rides the existing `#lastOptions` rematch replay, REV-1 contract intact).
- `engine/ai.ts` (pure; imports only engine modules, zero Svelte/DOM/localStorage, no `Math.random`
  default — RNG injected):
  `chooseAiAction(state: GameState, opts: { profile: AiProfile; rng: Rng }): AiDecision` where
  `AiDecision` is a discriminated union mirroring store verbs:
  `roll | fuel | end-turn | { buy } | { pass } | { upgrade } | { declineUpgrade } | { continueCard }`
  `| { takeover: "accept" | "decline" } | { liquidate: { sell?: number; mortgage?: number } } | { settle } | { bankrupt }`.
  Policy shape: buy when `credits − price ≥ reserve(profile)` (+ pair-completion / Galaxy / rent-exposure
  bonuses); upgrade when buffer stays safe after cost; fuel escape when buffer safe & thrusters absent;
  takeover accept when it completes a pair or price ≤ cash−reserve (aggressive-only bias);
  liquidation: sell top tier of lowest-refund-value asset first, then mortgage cheapest non-pair
  property; bankrupt only when unpayable. Profiles must diverge on identical states (test-pinned).
- `stores/persistence.ts`: `SAVE_VERSION = 2`, `SAVE_KEY = x-space/save/v2`. New exported pure
  `migrateSaveV1(raw: unknown): SaveEnvelope | null` (validate as v1 shape → re-stamp `v: 2`, inject
  `controllers: all "human"` + `aiProfiles` defaults). `loadSave`: try v2 key; on miss, try legacy
  `x-space/save/v1`, migrate, write v2, remove v1. Corrupt/truncated/future-v still drop silently.
  v2 `SaveEnvelope.startOptions` validation extends to the new fields. New side key
  `AI_SPEED_KEY = x-space/ai-speed/v1` (`"normal"|"fast"`), read/write like mute/graphics.
- AI controller: **new** `src/lib/stores/ai.svelte.ts` (keeps `game.svelte.ts` 727 LOC under the
  776 ceiling; only a thin `aiTurn`/`aiBusy` seam added there). Exposes `aiBusy`, `aiActive`,
  `setSpeed`, `speed`, and `sync(game)` — a `$effect`-driven loop: when active seat is AI, phase is
  playing, `prompt`/`debt`/`animations` settled → wait pacing delay → `chooseAiAction` → dispatch to
  the existing `game.*` methods → repeat. **Generation token** invalidated by every
  `game.start/quit/resume/loadSaved/victory`; all `setTimeout`s owned by one cancelable handle
  (no `setInterval` loops). Speed: normal ≈ 900ms/action, fast ≈ 300ms; `prefers-reduced-motion`
  → 0ms instant steps (media query read via guarded listener, graphics-store pattern).

## Files to Create / Modify
- Create: `src/lib/engine/ai.ts`, `src/lib/engine/ai.test.ts`, `src/lib/engine/ai-sim.test.ts`
  (Human-vs-AI + All-AI seeded sims, reuse `mulberry32`/invariant style from `simulation.test.ts`),
  `src/lib/stores/ai.svelte.ts`, `src/lib/stores/ai.test.ts`, `tests/e2e/ai.spec.ts`.
- Modify: `src/lib/engine/types.ts`, `src/lib/stores/persistence.ts` (+ `persistence.test.ts` v1
  fixture), `src/lib/stores/game.svelte.ts` (controllers/profiles on start/rematch/resume; minimal
  `aiBusy` gating — store methods for the *active AI seat* stay callable by the controller only via
  its dispatch; human-facing `canRoll`/`canEnd` getters get an `!aiBusy` guard),
  `src/lib/components/setup/SetupScreen.svelte` (per-seat Human/AI toggle + profile picker with
  tooltips; All-AI → "Spectator Mission" copy), `src/lib/components/hud/Hud.svelte` (AI Speed toggle
  beside mute/graphics; input disabled + `aria-disabled` while `aiBusy`),
  `src/lib/components/help/HelpScreen.svelte` (AI Pilots/profiles/speed, rule copy derived from
  engine constants per the help-drift defect class), new CSS in a fresh stylesheet if app/economy/
  cockpit hit their ratchet ceilings (precedent: `src/graphics.css`), `tests/e2e/persistence.spec.ts`
  (v1→v2 E2E), `tests/e2e/setup.spec.ts` (AI seat config), `tests/e2e/helpers.ts` if needed.

## Invariants & Edge Cases
- Engine purity: `ai.ts` imports nothing outside `src/lib/engine/`; decisions never mutate state —
  store methods remain the only transitions (no formula duplication).
- Timer hygiene (defect class: leaked loops): one controller instance; generation token bumps on
  start/quit/resume/victory; `$effect` cleanup clears the pending timeout; E2E mid-turn New Game
  asserts zero console errors and no further AI actions after reset.
- Migration: v1 save loads losslessly (all seats Human, progress/ownership/log/prompt intact);
  v1 key removed post-migrate; corrupt v2 or v3+ dropped gracefully (existing feedback path);
  rematch replays controllers via cached StartOptions (REV-1); resumed mid-AI-turn save re-arms the
  controller on the AI seat.
- All-AI: no hidden pass-device overlay blocking; handoff banner still readable (banner rest-transform
  fix must not regress); `?dice=` seam exhaustion falls to Math.random — E2E AI determinism uses
  reduced-motion instant stepping + settled-state assertions, never timing.
- Dialog exits: E2E matches only `[data-state="open"]` dialogs (dialog-exit-transition-contention).
- No blind `waitForTimeout`; assert observable settled state (`data-testid`, log lines, credits).
- Ratchets: ts-escapes 0, lint warnings 0, max-file-loc ≤ 776 — new `ai.svelte.ts`/`ai.ts` stay ≤ ~300.

## Verification Plan
- Vitest: every `AiDecision` branch per profile; profile divergence on identical states; liquidation
  order (sell→mortgage→bankrupt, never bankrupt while payable); Black Hole escape policy; seeded
  Human-vs-AI and All-AI sims finish by elimination, zero crashes/deadlocks (no hidden round cap).
- Persistence: concrete v1 fixture (hand-built envelope) migrates losslessly; corrupt/truncated/
  future-version drop; v2 round-trip; AI speed parse/persist.
- Playwright (`ai.spec.ts` + persistence/setup extensions), desktop 1440×900 & mobile 390×844:
  configure AI seats, All-AI match runs to first prompt with zero console/pageerror, speed toggle
  persists across reload, mid-AI-turn reset leaves no orphan actions, legacy v1 save seeded via
  `addInitScript` resumes losslessly into v2 (all seats Human).
- `npm run verify` bare once; screenshots inspected once vs DESIGN-BRIEF; commit.