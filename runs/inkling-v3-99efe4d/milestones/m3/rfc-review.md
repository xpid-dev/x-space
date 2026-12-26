# RFC Review — Milestone 3

The RFC is strong in scope and file placement, and its snapshot of the codebase is accurate. It falls short on a few integration contracts that decide whether the milestone can be implemented cleanly. None of these are design flaws — they are missing decisions.

## Blocking Concerns

1. **Post-`moveTo` landing is an undecided state.** The spec (docs/4-milestone-twists.md §1) includes `Hyperjump: Advance to The Moon` — a *property* — and `Gravity Surge: Pulled directly into the Black Hole`. The RFC never states what happens to landing resolution, `lastMove`, and the board's two `$effect`s (board.svelte:49-66 (reset), 69-76 (animation), 83-94 (settle) — all keyed on `lastMove` identity). If `drawCard` replaces `lastMove`, the animation/settle guards re-fire and cards re-draw; if it leaves `lastMove` pointing at the card space while the ship is at 27/14, the mover animation, `data-settled`, and HUD/log diverge from the facts. Decide explicitly (most likely: no re-resolution + untouched `lastMove` + `player.position` as source of truth) and record it.

2. **Card/takeover dialogs are not wired into the controls lock.** `board.svelte:41` derives `dialogOpen` from only buy/upgrade/liquidation; `center-hud.svelte:18-19` locks `Roll`/`End turn` off it. The card and takeover dialogs must be added to that set (as was done for buy/upgrade/liquidation in M2), or the player can Roll/End-turn mid-card-dialog and the `closedHandledMove`/`resolvedLanding` guards desync.

3. **`takeoverPass()` must reuse the rent/liquidation resolution, not reimplement it.** The RFC's takeover dialog says "Pass → rent flow" but does not bind it to `settleLanding`'s rent branch (game.svelte.ts:108-131). Re-implementing rent/liquidation from the dialog duplicates business logic in the view layer (ENGINEERING.md §1) and can drift from the "unaffordable → liquidation" path.

4. **E2E replay cannot expect M3 outcomes.** `tests/e2e/helpers.ts:16-26` `replay()` never applies card effects or Quick Start, and only seed 329 T3 / seed 132 T6 are flagged for expectation recomputes. Every other scenario that lands on a card space has silently stale expected values once M3 lands; fix the helper (apply the same sub-stream draws) rather than patching two tests, or gate twists E2E assertions separately. The substream derivation must be a shared, documented seam (rng.ts) so tests can construct the identical stream.

5. **Guards for post-match card draws must hold through the new outcome.** `board.svelte:83-94` checks `winnerIndex !== null` before calling `settleLanding()`; `settleLanding()` must additionally re-check bankruptcy/winner for the card branch (a Gravity Surge that traps a dying player must not draw or move). Spell this out in the contract.

## Advisory Notes

- Quick Start: use Fisher-Yates over the 16 property indices (or a 16-element shuffle-then-slice), not rejection resampling; state explicitly that the dealt entries keep the `buyProperty` shape (outposts: 0, starbase: false) and log one entry per player via `withLog`/`logSeq` like every other transition.
- Quick Start vs. bankruptcy is a positioning question: dealt at `startGame`, all players active, fine — but record that a later Quick-Start-adjacent behaviour (none) does not re-deal.
- Turn-limit vs. bankruptcy precedence is unspecified: if bankruptcy sets a winner in the same `endTurn` that increments `round` to 21, the bankruptcy winner must hold (`endTurn` already returns state unchanged when `winnerIndex !== null`, game.ts:349-356). Write that down; also that `round` increments only on wrap and the winner never re-fires.
- Names vs. icons/colors: names belong on `PlayerState` (log entries and the Victory dialog render them today); colors/icons are view concerns and should live in the store/setup flow (`player-meta.ts`) — keep `geometry.ts` PLAYER_COLORS as the fallback palette. Keep names out of the `GameState` seed seam so existing replays stay byte-identical.
- `drawCard`'s "(same rng stream is fine)" phrasing is ambiguous — clarify that the parameter is the derived card sub-stream, never the dice stream (`rng.ts`), otherwise an early misreading silently shifts dice across M1/M2 E2E seeds.
- `netWorth` is defined, but half a number: specify explicitly whether un-built properties/galaxies count their buyPrice in full or sunk cost; the RFC's formula (credits + buyPrice + outposts×cost + starbaseCost) rewards sunk construction, which is consistent but should be documented next to M4's persistence so v3 saves are interpretable.
- The "round stays 1 when card/etc. interleaved" invariant deserves a clarifying note: cards never advance `round`; only `endTurn` wrap does.
- `useEscapeThrusters` should refuse to act on a bankrupt/inactive player and log once per use; bankruptcy should explicitly zero (or deliberately retain) held thrusters — behaviorally identical but must be named.
- `cards.ts` with 14 cards + shuffle/discard logic + effect application will sit near the 450-line ratchet soft floor (`harness-policy.json` max-file-loc); consider splitting card *definitions* (data) from *logic* if it grows.
- game.test.ts:63 asserts version 2 — the acknowledged 2→3 bump lands as a clean, single edit.
- Verify the new dialog states don't regress the `center-hud.architecture.test.ts` primitive pins (shadcn Button/Card/Badge; `dialogOpen` lock; HUD `data-testid`s) and the mobile legibility floor arch tests.
