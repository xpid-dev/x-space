# Remediation Brief

Blocking findings to fix: **1** (codeReview=0, qa=1, runtimeProbe=0)

## Blocking QA Defects
- **QA-1** [mobile]: The 'NOVA — YOUR TURN / Round 1' handoff banner overlays the top row of board tiles, hiding the names/prices of Saturn, Titan, Cosmic Anomaly, Uranus and Neptune at the start of a turn. | Repro: Open the app at 390x844, Launch Match (2 players). -> Observe the board during the opening turn-handoff banner (captured in .harness/qa-scratch/board-mobile.png). | Expected: The turn-handoff banner is non-intrusive and never collides with or covers board tiles (docs/DESIGN-BRIEF.md §2/§3; .harness/handoff.md 'Zero Overlapping Chrome'). | Observed: Banner is absolutely positioned at top-2 inside the h-dvh board <main> with no reserved space above the grid, so it sits directly over the top tile row; several top-edge tile names are illegible until it auto-dismisses after ~1.7s. It repeats on every turn change. | Evidence: .harness/qa-scratch/board-mobile.png (screenshot review); src/lib/components/hud/TurnHandoff.svelte:39-42 (absolute top-2), src/routes/+page.svelte:385-388 (banner inside h-dvh main), src/lib/components/board/Board.svelte:31 (grid h-full w-full, no top padding)

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
