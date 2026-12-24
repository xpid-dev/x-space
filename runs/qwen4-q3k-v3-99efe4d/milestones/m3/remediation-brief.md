# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (correctness) `src/lib/stores/game.svelte.ts:321`: rematch() calls this.start(this.#playerCount) with no options, so after a match played with custom names, ship colors/icons, or Fast-Pace Modifiers enabled, Rematch silently restarts with default names ('Player 1..N'), default ships, and all three modifiers OFF. The VictoryModal's own contract ('Rematch restarts the board with the same roster') is violated, and a one-click action destroys the player's M3 configuration with no way to recover it except New Setup. M3 introduced roster customization but did not thread it through rematch (e.g., cache the last StartOptions and reuse them). — Evidence: rematch(): void { this.start(this.#playerCount); } — start() defaults names to `Player ${i+1}`, ships to DEFAULT_SHIPS, and modifiers to all-off when opts is empty; VictoryModal.svelte comment states 'Rematch restarts the board with the same roster'.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
