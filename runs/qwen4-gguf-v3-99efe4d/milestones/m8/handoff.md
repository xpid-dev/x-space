# M8 Handoff — Space Monopoly (v1.0 hardening COMPLETE)

## Architecture
- **Engine (pure — rule `engine-purity`)**: `game.ts` (turn loop; EARTH_GRANT, BLACK_HOLE_FUEL_COST, TURN_LIMIT_ROUNDS, wormhole/black-hole indices), `economy.ts` (GALAXY_PRICE, GALAXY_RENT=[25,50,100,200], LIQUIDATION_RATE=0.5, netWorth), `auction.ts`, `trade.ts`, `ai.ts`, `cards.ts`, `simulation.ts` (runAiMatch, SIM_TURN_BUDGET). Zero Svelte/DOM.
- **Stores**: `game.svelte.ts` (752), `negotiation.svelte.ts` (createNegotiation factory over injected accessors — no cycle), `ai-controller.svelte.ts` (injectable schedule/cancel, single owned handle), `persistence.ts` (SAVE_VERSION=3, v1/v2→v3 lossless), `save-keys.ts` (ZERO imports — E2E imports keys relatively).
- **Styles (M8 split)**: `app.css` (72: tokens/@theme/base) + `src/styles/{shell,tiles,hud,setup,reduced-motion}.css` (extracted from the old 815-line app.css; concatenation byte-identical) + milestone `m2`–`m7.css`. Import order in `+layout.svelte` preserved.
- **View dedup (M8)**: HelpDialog + BuyDialog import engine constants into copy (e.g. `{EARTH_GRANT}₡`, `{GALAXY_RENT.join("₡ / ")}₡`) — render-identical, single source of truth.

## Invariants & gotchas
- **Ratchet (LOCKED)**: ts-escapes 0 · rot-markers 0 · lint-warnings 0 · **max-file-loc 769** (economy.test.ts; the app.css split dropped it from 815). `check-ratchet.mjs update .` only tightens — commit the lowered baseline. It covers ALL of `src/**` incl. tests (only `ui/` excluded), so new test files count.
- Dialog action Buttons need class **`sm-action`** (m2.css min-height 44px); dialog-geometry tests must wait for `sm-panel-in` (260ms) to settle. 44px touch floor under `pointer:coarse` (touch-floor specs `test.skip` on fine-pointer chromium).
- **Determinism gate** bans setTimeout/setInterval/sleep/waitForTimeout in `tests/**` + `src/**/*.test.ts` — use settled-state polls (support.ts) or fake schedulers.
- **Gotchas**: (a) Hyperjump (moveTo→27) ⇒ a Cosmic Anomaly landing ≠ the final roll position in tests; (b) mute-toggle tick (`playSfx("click")` on unmute) is a game-state-free audio trigger; (c) `loadSave` is NOT idempotent across legacy keys — capture value+throw in ONE try/catch (a TS assignment inside an `expect(()=>{})` callback narrows to `never`); (d) runAiMatch `eliminations===players-1` holds for every modifier combo EXCEPT turnLimit.
- `npm run verify` **BARE** (never pipe — masks exit code); `npm run format` before committing. Completion gates check-ratchet / check-test-determinism / check-arch-boundaries live in `/opt/bench-scripts` (add to PATH).

## Verification seams
- `window.__spaceMonopoly`: getState/getAi/getAuction/getTrade/getGraphicsMode/getAnimationStats/setDice/setOwner/setCredits/setDeck/setTrapped/resetToSetup/setAiSpeed. rAF/WAAPI accounting via `animation-stats.ts` (rafLive, rafStarts===rafCancels).
- **511 unit tests / 15 files** + **152 E2E** (16 specs × chromium+mobile-chromium; 4 desktop skips = touch-floor).
- M8 additions: `engine/stress.test.ts` (108-match parameterized sweep — mixed Human/AI × all Speed-Modifier combos, auctions+trades coverage, determinism replay); `persistence.test.ts` "M8 save recovery matrix" (v3/v1/v2/future-version/truncated/corrupt — migrate-or-recover, never throw); `e2e/hardening.spec.ts` (AudioContext reuse across reset+toggles, rapid-toggle/reset zero-orphan-loops); `responsive-layout.spec.ts` "horizontal-overflow sweep" (Setup/Board/Help × 1440/768/390).

## Starting points
- `defects.json` = 9 permanent checks (ALL green — never rename a matched test title; the checks are `-g` greps).
- Every DoD item met: `npm run verify` bare all-pass, ratchet/determinism/arch exit 0, screenshots clean (zero overflow + zero console/page errors at all 3 viewports). Further decomposition of `game.svelte.ts` (752) / `economy.test.ts` (769) is OPTIONAL — only with a clear seam (RFC: "do not refactor for its own sake").