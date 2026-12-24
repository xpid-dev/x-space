# Handoff — Milestone 6 (AI Opponents & Save Migration v2)

## Architecture
- **Engine (pure):** `engine/ai.ts` — `chooseAiAction(state, opts)` → discriminated `AiDecision` union; deterministic via injected rng; source-scan purity test. `AI_PROFILES` drives Setup + Help copy. `normalizeSeatConfig` reused by start/resume/migration.
- **Stores:** `game.svelte.ts` (controllers/aiProfiles state, `activeIsAi`/`hasAi`, `generation` token bumped on start/quit/resume/loadSaved/victory; rematch replays `#lastOptions`). `?setup=` seam in `setup-seam.ts`. `ai.svelte.ts` — `AiController.follow(game)` paced effect driver (900ms/320ms, 0 under reduced motion), stall guard, dispatches via the same `game.*` verbs. `AiDirector.svelte` in `+page.svelte`.
- **Persistence:** save v2 envelope `{v:2,…}`; v1 migrates losslessly (seats → Human), legacy key removed on every path. AI speed at `x-space/ai-speed/v1`. `validStartOptions` cross-checks seat metadata vs `playerCount`.
- **View locking:** engine stays AI-agnostic; HUD + dialog buttons disable when `game.activeIsAi`, `dialog-ai-note`, "AI pilot engaged" banner, `ai-indicator` + `ai-speed` gauge. Styles in `src/ai.css` (other CSS at ratchet).

## Remediation R1 (QA-1, fixed this session)
- AI strategy chips overflowed ship cards ~55px on desktop/tablet: `.setup-profiles` `1fr 1fr` tracks forced the unbreakable "CONSERVATIVE" word (~129px min-content) past the ~190px card. Fix: `.setup-player` is now `container-type: inline-size`; chips stack 1-per-row by default, side-by-side only via `@container (min-width: 290px)` (mobile cards ~330px keep two columns).
- Invariant: any chip/label inside `.setup-player` must fit the card's ~190px content width at desktop/tablet; new wide layouts need a container-query threshold, not `1fr` tracks with unbreakable content.
- Regression: `ai.spec.ts` "AI profile chips never overflow their ship card" measures chip vs card edges at 1440/768/390; defects.json entry `ai-profile-chip-overflow`.

## Invariants & gotchas
- Match `[data-state="open"]` dialogs only; no `setTimeout`/`waitForTimeout` in tests.
- `warped` alone untrustworthy (M5); warp needs `move.from !== move.to`. Hull colors unique via `normalizeShips()`.
- Purity test reads `ai.ts` via Vite `?raw` (no `node:fs`). Board indices: Ceres 8, Vesta 9, Earth 0, Alpha 7, Black Hole 14, Beta 21.
- Profile reserves: conservative buy 200/upgrade 250/takeover 300/fuel 100; aggressive 60/80/120/600.
- `vite preview` serves a stale manifest after rebuilds — restart it; playwright `webServer` reuses a live 4173.

## Tests & verification
- vitest 238 (15 files): ai 24, ai-simulation 6, persistence 25, game 19, ai store 7. Playwright 140 (138 + 2 new chip tests × projects). Balance: 2P median 126/p90 143; All-AI 4P 278/295.
- Ratchet: game.svelte.ts 753 ≤ 776, ts-escapes 0, rot-markers 0, lint-warnings 0. defects.json now 12 classes.

## Next session
- M6 complete; QA-1 remediated + guarded. Optional polish: AI "thinking" micro-animation in locked dialog, spectate camera focus, per-profile reserve tuning from sim stats.