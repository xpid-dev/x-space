# RFC Review — Milestone 2: Core Economy & Upgrades

The RFC is directionally sound: pure engine + UI-driven settle flow matches the
M1 architecture, ownership keyed on space index, `?seed=` replay preserved, and the
dialogs-as-one-shell approach keeps motion consistent. It is not ready to build as-is.

## Blocking Concerns

1. **Version bump contradicts "all M1 tests green."** `game.test.ts:62` asserts
   `state.version).toBe(1)` and `game.test.ts:265` asserts `log.length <= 8` ("caps
   the log at 8 entries"). The RFC bumps to `version: 2` and `MAX_LOG_ENTRIES`
   8→12 while claiming M1 tests stay green. Either update those two M1 assertions
   in the same commit (with a one-line reason) or do not bump. Silent divergence
   here will fail `npm run verify` at the M1 gate.

2. **Bankruptcy leaves the bankrupt player as current.** `declareBankruptcy` sets
   `bankrupt: true` and `winnerIndex` but never advances `currentPlayerIndex`, so
   the HUD still renders the bankrupt player as active with a Roll button, and
   `rollDiceAndMove`/`roll()` have no bankrupt guard (M1 `roll()` only checks
   phase). Specify the post-bankruptcy flow: auto-advance past the bankrupt player
   (shared `nextActiveIndex`) or store-level skip, and a bankrupt guard in the
   engine/store. "skip in turn order" only covers the next `endTurn`, not the
   winner's turn after the wipeout.

3. **On-landing rent fires from a derived prompt with no identity guard.**
   `landingPrompt` is derived from `lastMove`, but `payRent` is an action — dialog
   resolution and state mutations re-evaluate it, so rent can double-fire (the
   RFC guards the no-double-build button via `lastActionLogId` but has no
   equivalent for rent). Anchor every on-landing action on `lastMove` identity
   (and handle `animatingPlayerId` → null synchronously under
   `prefers-reduced-motion`), and define `payRent` failure semantics: unchanged
   state, no log entry, no partial transfer.

4. **E2E liquidation seam does not exist.** The plan's "scripted state via engine
   replay" via `?seed=` replays movement only — there is no public seam to force
   "low-credit player lands on another player's property." Either a narrow typed
   test seam (`?landing=` / store-only test hook — per ENGINEERING.md's narrow
   typed seam rule, never monkey-patching) or fully UI-driven turns. Pick one
   explicitly; otherwise this E2E is flaky/impossible.

5. **Dialog vs. End Turn conflict is unresolved.** "End Turn always available"
   conflicts with unresolved Buy/Pass/Upgrade dialog state: endTurn mid-Buy-dialog
   would strand the dialog for the landed move (and winner detection might fire
   out from under it). Define whether End Turn is disabled while a required
   dialog is open, or auto-closes dialogs on End Turn.

## Advisory Notes

- Make `nextActiveIndex` the single source of truth for: endTurn skip,
  declareBankruptcy auto-advance, and roll guard. Winner-detection ("1 active
  → winnerIndex") belongs in one canonical helper called by both `endTurn` and
  `declareBankruptcy` — do not duplicate.
- Galaxies: explicitly lock "no outposts/starbase" into `upgradeAvailability`
  and test it (RFC implies it silently).
- `round(basePrice*0.35 to 5)` — define exactly (round to nearest 5? floor?).
  Spec fixes ratios, not the rounding mode; pick one and document it.
- Dialog text should show prices and disable Buy when unaffordable (no-op click
  is not good UX and hides the affordability check from tests).
- Mobile (≤560px): log max-height clamp in center HUD + ownership pips must not
  cover names/tokens or break the two existing architecture tests and the
  ≥8px legibility floor. Keep ownership markers in the corner band.
- bits-ui `Dialog` supports `data-state="open"/"closed"`; confirm support before
  locking the transition approach (fall back to conditional render + keyed CSS).
- Victory detection timing: winner set only in `declareBankruptcy` (the sole
  elimination path in M2) — state this invariant so the modal never races a
  stale dialog.
- Keep the `version` bump forward-compat-only; do not add any save/migration
  code in M2 (M4 owns that).
