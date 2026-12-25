# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (correctness) `src/lib/components/hud/TurnBanner.svelte:84`: The turn-handoff banner is rendered in normal flex flow between the header and the board and unmounts after ~1.67s. Because `.turn-banner-slot` is `flex: 0 0 auto; height: 2rem`, its mount/unmount resizes the board by 32px on every turn change; TokenLayer's ResizeObserver reacts by calling `settleActive()`, which cancels any in-flight ship animation and snaps the token to its destination, and every tile/HUD/button shifts while the active player may be targeting it. This violates the non-intrusive handoff requirement and the 'tokens animate, never teleport' motion floor. — Evidence: BoardScreen.svelte renders `<TurnBanner />` immediately before `<Board />`; TurnBanner.svelte:84-92 defines the slot as an in-flow fixed-height flex item; TokenLayer.svelte:222-228 has `scheduleMeasure` calling `settleActive()` on every ResizeObserver callback for `board`. No test verifies layout stability after the banner exits (milestone3.spec only waits for `toHaveCount(0)`).

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
