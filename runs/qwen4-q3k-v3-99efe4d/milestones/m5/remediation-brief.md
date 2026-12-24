# Remediation Brief

Blocking findings to fix: **1** (codeReview=0, qa=1, runtimeProbe=0)

## Blocking QA Defects
- **QA-1** [all]: Setup allows two or more players to pick the same hull color, so their board tokens are visually identical (same color, and all ships default to the same rocket icon) — indistinguishable at Earth start and whenever tokens share a tile. | Repro: Open the app and select 4 players -> Have Player 1 pick hull color 2 (pink #f472b6), which is Player 2's default -> Launch the match -> Inspect the four starting tokens on the Earth tile | Expected: Hull colors should be unique per player (claimed swatches disabled/hidden or auto-swapped), or tokens must carry a per-player distinguishing mark, so all ships stay visually distinct per docs/DESIGN-BRIEF.md §2. | Observed: The duplicate color is accepted with no warning; live headless check shows token --ship values '#f472b6,#f472b6,#a3e635,#fbbf24' — Player 1 and Player 2 tokens are pixel-identical. Same reproduction confirmed via filmstrip frames for desktop, tablet, and mobile. | Evidence: .harness/qa-probe/filmstrip/desktop-05-hull-color-2-for-player-1.png, tablet-05-hull-color-2-for-player-1.png, mobile-05-hull-color-2-for-player-1.png; live scratch verification output: '--ship: #f472b6,#f472b6,#a3e635,#fbbf24'

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
