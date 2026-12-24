# Handoff — Milestone 2 (Core Economy & Upgrades) + Remediation R1

## Architecture map
- `src/lib/engine/` — pure TS: `types.ts` (ring 0–27, corners 0/7/14/21; `UpgradeLevel 0|1|2|3|"starbase"`; `PropertyRecord`/`Ownership`; `GameEvent` union; `phase`/`winnerId`/`bankrupt`; `rent` is a **5-tuple** [base,5×,15×,25×,starbase]), `board.ts`, `game.ts` (M1 movement + economy transitions returning `TransitionResult{state,events}` — events are NOT on GameState), `economy.ts` (computeRent, upgradeCost/sellValue, mortgageValue, color-pair & galaxy helpers — canonical math, never duplicated in UI).
- `src/lib/stores/game.svelte.ts` — runes store: `game.state/log/animations` + `prompt` (PendingPrompt derived post-roll AND post-rent), buy/pass/build/skip/sell/mortgage/settle/bankruptcy actions; LOG_LIMIT 100; `?dice=` + `?setup={credits,positions,own}` test seams.
- `src/lib/components/hud/` — Hud, ActivityLog, GameDialogs (all four dialogs stay mounted; ActionDialog = bits-ui shell with `data-state` + presence-layer enter/exit transitions). `board/Tile.svelte` renders ownership (`data-owner`/`data-upgrades`, owner badge, outpost/starbase icons).
- `src/economy.css` — dialog motion + ownership styles. **app.css sits at the ratchet ceiling (775/779 LOC) — new styles go in economy.css.**

## Invariants & gotchas
- **Tile typography floor is container-driven**: every tile <120px wide computes letter-spacing 0 + font-weight ≥700 (phones <60px → 7.5px); ≥120px tiles restore spaced/semibold type inside `@container (min-width:120px)`. NEVER gate legibility fixes on viewport media queries — tablet ~91px tiles slipped past the old ≤480px gate (QA-1). Dice padding stays absolute `clamp()`, never %.
- **Dialog exit contention**: bits-ui keeps a declined dialog mounted ~240ms after close (`data-state="closed"` + `data-ending-style`) and Playwright counts it visible. E2E must match only `[data-testid=…][data-state="open"]` (both endTurn helpers); bare-testid `.or()` assertions strict-mode-violate against End Turn.
- Engine stays synchronous; animation is cosmetic. Warp never re-checked; trapped turn-3 auto-pay routes through bankruptcy. Never name a component local `state`; matchMedia/WAAPI only in onMount/$effect.
- `vite preview` serves STALE assets after a rebuild — restart it per build (`.harness/qa-scratch/with-server.sh` kills by port; `pkill -f` matches your own shell). Never leave background servers: Playwright reuses port 4173.

## Test / verification seams
- Unit: `npx vitest run` (71). E2E: `npx playwright test` (42) — settled `data-*` assertions, no timers; `legibility.spec.ts` guards dice render + tile-name regime (desktop/mobile + tablet describe block @768×1024).
- `defects.json` (root, git-tracked): 3 permanent settle checks — dice padding, tile-label garble (tablet-inclusive), dialog-exit contention. `npm run verify` bare (never piped) before commit; captures via `npm run screenshot` → `.impeccable/review/`.

## Starting points for next session
- Non-blocking QA minors still open: Mortgage button 34px < 44px touch floor (economy.css `.liq-actions`); dialogs have no scrim/dim; wormhole subtitles show raw ring indices (`palette.ts`); ~10px upgrade icons make tier-counting hard; UI uses ¢ while docs say "CR".
- M3: cards/speed modes + Help screen. M4 localStorage: keep events off GameState (TransitionResult only) so nothing stale persists.