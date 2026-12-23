# M2 Handoff — Space Monopoly

## Architecture
- `src/lib/engine/economy.ts` — pure economy: `resolveLanding`, `computeRent` (pair ×2, outpost tiers, galaxy 25/50/100/200), `buyProperty/payRent/buildUpgrade/sellUpgradeAt/mortgageAt/declareBankruptcy/checkVictory`, `assertPlayable`. `GALAXY_PRICE=200` lives here (board.ts frozen). Starbase = level 4, costs full price, collects `rentTiers[3]`.
- `src/lib/stores/game.svelte.ts` — `phase` ("awaitingRoll"|"resolving"|"awaitingEndTurn"), `pendingDecision` derived ONCE per roll (no re-prompt after Pass), getters `buyDecision/upgradeDecision/liquidation/winner/dialog`, actions `buy/pass/build/declineUpgrade/sellUpgradeAt/mortgageAt/declareBankruptcy/resetToSetup` + debug seams.
- `src/lib/components/hud/dialogs/` — `ActionDialog` (shared motion; built DIRECTLY on bits-ui primitives, NOT the shadcn wrapper — the wrapper hard-codes its own Portal+Overlay and would double the backdrop) + Buy/Upgrade/Liquidation/Victory dialogs mounted once by `GameDialogs.svelte` in Board.svelte.
- `src/lib/components/hud/ActivityLog.svelte` — bits-ui ScrollArea, newest-last auto-scroll, center-HUD (8.75rem) / dock (5.9rem).
- `src/m2.css` — all M2 styles, imported in `+layout.svelte` AFTER app.css (app.css is at the 815-line ratchet ceiling — never grow it).

## Invariants & gotchas
- **Tailwind v4 hazard:** `-translate-x-1/2` compiles to the native `translate` property which COMPOSES with `transform` (v3 overrode it). Panel keyframes animate scale/translate DELTAS only; centering comes from utility classes, once.
- Dialog content lags one step behind the store (`shown` mirror in `$effect`) so panels keep content during bits-ui's exit animation; the mirror effect is self-terminating (`resolved` flag) — don't "simplify" it to `$derived`.
- Tile ownership overrides use double-class specificity (`.tile.tile--owned`) — m2.css loads after app.css.
- Mortgaged siblings still count toward pair bonus + Starbase unlock; mortgaged property collects no rent; upgrades sell before mortgage. Fuel debt = liquidation with `creditorId: null` (bank); settling frees the ship.
- `endTurn()` E2E helper resolves landing dialogs via the `getDialog` seam (deterministic, no sleeps) — M1 specs pass/skip automatically.
- Ratchets: max-file-loc ≤ 815 (app.css 815, m2.css ~440), ts-escapes/rot/lint-warnings 0. `npx biome check --write` before committing; `npm run check` never raw svelte-check.

## Verification seams
- Seam (`window.__spaceMonopoly`): `setDice/getState/setCredits/setPosition/getDialog` (test-seam.ts; `DialogKind` type re-exported for tests).
- E2E ids: `buy-dialog`+`-title/-price/-button`, `pass-button`, `upgrade-dialog`+`build-outpost-button/build-starbase-button/skip-upgrade-button`, `liquidation-dialog`+`liquidation-assets/liquidation-owed/sell-asset-button/mortgage-asset-button/bankrupt-button`, `victory-modal`+`victory-name/new-game-button`, `activity-log`+`log-entry-{n}`, `hud-out-{id}`, tile `data-owner/data-upgrades/data-mortgaged`.
- `tests/e2e/economy.spec.ts` — 6 tests × 2 viewports; unit: 95 tests (economy.test.ts 53).
- Gate: `npm run verify` bare; screenshots land in `.impeccable/review/` (gitignored). Scratch capture scripts must be deleted before verify (lint+determinism gate).

## Next session (M3)
- Start: `docs/4-milestone-*.md` + git log. Card decks (Cosmic Anomaly / Subspace Transmission draws at spaces 4/11/18/25 — `resolveLanding` already returns kind "card"), persistence, help screen, names/colors/speed modifiers. Engine stays pure; motion view-layer only.