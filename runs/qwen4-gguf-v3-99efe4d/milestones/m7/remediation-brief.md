# Remediation Brief

Blocking findings to fix: **1** (codeReview=0, qa=1, runtimeProbe=0)

## Blocking QA Defects
- **QA-1** [mobile]: In the Trade composer at 390x844 (touch), the rival target chip (e.g. "Orion") is 74.9x32px, below the DESIGN-BRIEF 44px coarse-pointer touch floor. | Repro: Start a 2-player match at 390x844 with touch emulation -> Click the HUD Trade control (arrows icon) to open the compose dialog -> Measure the rival selector chip [data-testid^="trade-target-"] | Expected: The trade target chip meets the >=44px touch floor on pointer:coarse devices, matching every other dialog control (bid chips, Submit, Accept/Decline all measure 44px). | Observed: Chip is 32px tall: the coarse-pointer rule at src/m7.css:389 targets '.m7-trade-targets .sm-action', but TradeDialog.svelte:139 applies only class 'm7-trade-target' (no 'sm-action'), so the rule is a dead selector and the shadcn Button keeps its h-8 height (computed min-height: auto, box 74.9x32 verified live). | Evidence: .harness/qa-scratch/mobile-trade-compose.png; live measurement via Playwright at 390x844 hasTouch (subagent report); src/m7.css:389 vs src/lib/components/hud/dialogs/TradeDialog.svelte:139

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
