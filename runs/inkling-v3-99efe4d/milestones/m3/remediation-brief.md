# Remediation Brief

Blocking findings to fix: **1** (codeReview=0, qa=1, runtimeProbe=0)

## Blocking QA Defects
- **QA-1** [mobile]: Setup-screen touch targets are all under the 44px minimum: name inputs ~264x35, color swatches 21-24x21-24, icon swatches 50x27, modifier switches 45x24, How-to-play link 158x35 (26 targets total across 2 player cards). | Repro: Open the built app at 390x844 (touch emulation) -> On the Setup screen, inspect the name input, color swatch rows, icon swatch rows, and modifier switches | Expected: Every interactive target on the first screen meets the >=44px touch-target floor (docs/1-overview.md §2 and docs/DESIGN-BRIEF.md §2 'touch-friendly targets (>=44px)') | Observed: Measured targets are 21-35px tall (QA scripts qa5.mjs), matching the qa-probe summary's 10 undersized touch targets. The game-screen HUD is close to the floor (43px Roll/End turn/Help/New game). | Evidence: .harness/qa-probe/summary.md (mobile: undersizedTouchTargets=10), .harness/qa-scratch/qa5.mjs output (264x35, 21x21, 50x27, 45x24, 158x35), .harness/qa-scratch/qa6.mjs (43px board controls)

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
