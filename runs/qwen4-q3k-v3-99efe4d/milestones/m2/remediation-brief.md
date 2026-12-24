# Remediation Brief

Blocking findings to fix: **1** (codeReview=0, qa=1, runtimeProbe=0)

## Blocking QA Defects
- **QA-1** [tablet]: Board tile names garble into mid-word splits at tablet (768×1024, DPR1): 'Jupiter' reads 'Ju piter', 'Whirlpool' → 'Wh iripool', 'Sombrero' → 'Som brero', 'Andromeda' → 'Andromed a'. | Repro: Open the app at 768×1024 and launch a match. -> Inspect perimeter tile labels (e.g., Jupiter, Whirlpool, Sombrero, Andromeda) in the board filmstrip frame. | Expected: DESIGN-BRIEF §2: all 28 perimeter tiles remain clearly readable at tablet 768×1024 with no intra-word gaps. | Observed: Tile labels render as fragments with blank columns inside words; tablet tiles (~91px) fall below the 120px container-query threshold so the 8px letter-spaced type never gets the zero-letter-spacing/bold treatment that fixed the identical mobile defect (defects.json: mobile-tile-label-garble). Verified via pixel-level raster dumps at native 1×. | Evidence: .harness/qa-probe/filmstrip/tablet-04-launch-match.png; pixel-dump verification by readonly review worker; same defect class previously fixed for mobile in commit 57d7f98.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
