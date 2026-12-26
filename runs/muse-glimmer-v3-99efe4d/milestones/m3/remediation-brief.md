# Remediation Brief

Blocking findings to fix: **2** (codeReview=1, qa=1, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (correctness) `src/lib/components/HelpScreen.svelte:105`: Help claims mortgaged properties 'still charge normal rent' on a Hostile Takeover landing, but the engine charges no rent for mortgaged properties: calculateRent returns 0 when prop.mortgaged and computeLanding then returns {kind:'none'}. The Milestone 3 acceptance criteria require Help copy to match implemented rules exactly. — Evidence: HelpScreen.svelte:105 'Galaxies and upgraded or mortgaged properties still charge normal rent.' vs src/lib/engine/economy.ts calculateRent: 'if (!prop || prop.mortgaged) return 0;' and computeLanding: 'const amount = calculateRent(...); return amount > 0 ? rent : none'. Setup test in src/lib/engine/setup.test.ts ('falls back to rent when upgraded, mortgaged, ...') itself pins the mortgaged case as {kind:'none'}, not rent.

## Blocking QA Defects
- **QA-1** [all]: Opening Help from the Setup screen discards all configuration made so far | Repro: Open the app (Setup screen). -> Click player count 4 (player cards Nova/Vega/Orion/Lyra appear). -> Scroll down and click How to Play. -> Click Back to return to Setup. | Expected: Setup returns with the previous configuration intact (4 players, names/colors/icons/modifiers as chosen), so Help can be consulted before starting a match without losing work. | Observed: Setup returns reset to 2 players (only Nova/Vega inputs); the 4-player selection is lost, and Launch Match then starts a 2-captain match ('Match launched with 2 captains'). | Evidence: .harness/qa-scratch/probe2.mjs against vite preview build: inputs after clicking 4 = [Nova, Vega, Orion, Lyra]; after Help -> Back = [Nova, Vega]. Confirmed on desktop 1440x900; SetupScreen keeps playerCount/configs/modifiers in local $state and +page.svelte remounts it when Help is shown.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
