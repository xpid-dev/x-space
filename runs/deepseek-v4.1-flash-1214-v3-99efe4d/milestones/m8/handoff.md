# Milestone 8 Handoff — Hardening, Refactor & v1.0 Polish

## Architecture map
- **Engine split (pure, barrels re-export):** `cardCatalog.ts` ← `cards.ts`; `economyPricing.ts` ← `economy.ts`; `aiTypes.ts` + `aiChoices.ts` ← `ai.ts`; `simulation.ts`/`aiSimulation.ts` keep `onState` 3rd arg and add `options` 4th (`modifiers` merged via `mergeModifiers`).
- **Store split:** `logTypes.ts`/`logEvents.ts` ← `log.ts`; `actionGuard.ts` (`ActionBridge`, `createActionBridge`, `isAiTurnLocked`, shared by trading/actions); `gameActions.ts` ← roll/resolve/buy/upgrade/takeover/card/liquidation/endTurn wrappers; `game.svelte.ts` delegates (315 LOC). Resets call `resetAudioSession()`; `+page.svelte` teardown calls `shutdownAudio()` (single idempotent `closeContext()` path).
- **Component split:** `TileBadges.svelte` ← `SpaceTile.svelte`; `cueMotion.ts` ← `EventEffects.svelte`; `tokenTrail.ts` ← `TokenLayer.svelte`; `SetupRosterSeat.svelte` + `setup-roster.css` ← Setup; `HelpBody.svelte` ← Help. Help nav wraps (no mask/horizontal scroll); HUD roster uses auto-fit grid (`minmax(min(7.5rem,100%),1fr)`) → 2×2 on mobile.
- **A11y/motion:** Property Inspector + Resume Prompt trap Tab/Shift+Tab and restore focus; Resume Prompt focuses via mount action (`setTimeout(0)` so it wins SvelteKit navigation `reset_focus`); global `prefers-reduced-motion` reset in `app.css` disables animations/transitions everywhere; all pages/dialogs have role/aria-modal/labelled titles.

## Invariants & gotchas
- Keep public barrels stable and engine free of Svelte/DOM/storage; no gameplay/rules/schema changes (save schema stays **v3**).
- Never weaken `ActionDialog` locking (`preventBodyPointerEvents={!locked}`, `trapFocus={!locked}`) or header pointer events; `.game-header.ai-turn` z-60; Help nav exactly 7 links, all visible (wrapped, never clipped/offscreen) at 390px.
- Roster names must stay non-truncated (`scrollWidth ≤ clientWidth`) for 3–4 players at every viewport; 7.5rem min chip track keeps `Commander N` legible while `roster-credits` stays inside chip.
- `logEvents.ts` helpers are self-contained (no runtime cycle with `log.ts`); `economyPricing.ts` does not import `economy.ts`.
- Test determinism forbids `setTimeout`/`setInterval`/`sleep`/`waitForTimeout` under `tests/**`; use `expect.poll`, injectable seams, and settled assertions.
- Ratchet locked: ts-escapes 0, rot-markers 0, lint warnings 0, **max-file-loc 366** (worst `src/lib/stores/persistenceMigration.test.ts`); `softFloor` remains 450 in policy.

## Tests & gates
- Unit: 31 files / **235 tests**; new `hardeningStress.test.ts` (11 bounded tests, 170 seeded matches: standard 2/3/4p, Fast-Pace Modifiers, mixed Human/AI lines, auctions/trades, invariants + determinism), `saveRecovery.test.ts` (corrupt/v1/v2/v3 matrix + throwing storage), `audioLifecycle.test.ts` (reset/shutdown/mute/fake graph).
- E2E: **201 tests × 3 viewports**; new `hardening.spec.ts` (Setup/Board/Help/Inspector/Buy/Upgrade/Card/Takeover/Auction/Trade/Review/Liquidation/Victory/ResumePrompt ARIA, focus traps, touch ≥44px, no overflow), `hardeningRuntime.spec.ts` (reduced-motion WAAPI spy + rapid mode/help/New Game rAF zero), shared `hardeningHelpers.ts`; `layout.spec.ts` now guards mobile Help tab wrapping and 3–4p roster label overflow.
- Verified bare: `npm run verify` PASS (check, lint, test 235, build, e2e 201, screenshot); all 9 `defects.json` checks PASS (QA-4 help nav, QA-5 roster labels added); `check-ratchet`, `check-arch-boundaries`, `check-test-determinism` exit 0.
- Screenshot review: `.impeccable/review/{desktop,tablet,mobile}.png` clean/no overflow; setup only, dark sci-fi on-brief.

## Starting points for next session
- Future polish: setup color swatches carry hue-only selected rings (aria-pressed + ring present); screenshot script uses `fullPage: true` so captures extend past folded viewport heights.
- Keep `git log` and harness policy as source of truth; no runtime network calls or new runtime deps.
