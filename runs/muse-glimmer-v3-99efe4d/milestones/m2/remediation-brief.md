# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-6** (correctness) `src/routes/+page.svelte:111`: After declareBankruptcy the view leaves currentPlayerIndex on the bankrupt debtor and clears pendingDebt, so Roll Dice is re-enabled; handleRoll has no bankrupt guard and rollDiceAndMove does not reject a bankrupt active player, so the eliminated ship keeps moving (including collecting the +200 Earth payout in movePlayer) until End Turn is clicked. Eliminated players must be skipped, not playable for one extra roll. — Evidence: handleRoll guard is only `if (!game || busy || pendingAction || pendingDebt || winnerId(game) !== null) return;` — winnerId is null when 2+ players survive a 3–4 player bankruptcy, and pendingDebt is set to null in handleBankruptcy. rollDiceAndMove in src/lib/engine/game.ts has no bankrupt check (computeLanding returns none for bankrupt players, so the roll silently moves the ship). Only the 2-player case is masked, because winnerId then blocks Roll.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
