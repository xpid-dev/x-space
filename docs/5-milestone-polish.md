# Milestone 4: Persistence, Polish & Audio

**Goal:** Make the game resilient to browser refreshes, visually cohesive across screen sizes, and satisfying to play with synthesized sound effects.

---

## Deliverables

### 1. Auto-Save & Resume (`localStorage`)
* Serialize the headless `GameState` to `localStorage` after every state transition.
* On app load, detect an in-progress match and offer **Resume Game** or **Start New Game**.
* Include a schema version key so future updates gracefully reset incompatible saves.

### 2. Orbital Flight Deck Visual Polish & Responsive Layout
* Elevate every screen (**Setup, Help, Board, Victory**) and dialog to the full **Orbital Flight Deck** standard in `docs/DESIGN-BRIEF.md` (anodized console surfaces, HUD corner reticles, 8-sector ribbon tokens, bespoke SVG icons, tabular mono telemetry).
* Add a **Property Inspector (Sector Tactical Dossier)** (`Popover` or `Sheet`) so clicking any tile on the board shows its full rent progression table, System Bonus state, upgrade/mortgage values, and owner.
* Ensure the adaptive board and HUD scale cleanly across desktop monitors, tablets, and phones — including touch interaction at mobile size (`390×844`).

### 3. Synthesized Web Audio SFX (`src/lib/audio/sfx.ts`)
* Generate lightweight, zero-asset sound effects using the browser's native **Web Audio API**, following the filtered, envelope-shaped instrument palette in `docs/DESIGN-BRIEF.md` §7 (avoid harsh unfiltered square-wave beeps):
  * Filtered mechanical dice clicks & lock blip
  * Ascending pitched ship step hop blips
  * Resonant Wormhole warp frequency sweep
  * Deep filtered Black Hole sub-bass rumble
  * Ascending Earth Grant credit chime & harmonic Outpost/Starbase lock-in chord
* Add a persistent **Mute / Unmute** toggle in the HUD header.

### 4. Automated Balance & Simulation Pass
* Write a deterministic headless Vitest simulation suite running multiple 2-player and 4-player matches (e.g., 50+ seeded games) to verify zero crashes, zero infinite loops, and balanced property prices/rent curves so **standard matches (all optional Speed Modifiers OFF)** finish cleanly by elimination in a fast target turn range (consistent with a 10–20 minute human match) without hidden round caps.
* If simulations show standard matches stalling from Mission Grant inflation, tune property prices/rent curves or introduce a transparent, UI-documented escalation mechanic (for example, late-round rent scaling) rather than flipping optional Turn Limit ON by default or adding a silent turn cutoff.

---

## Acceptance Criteria (Definition of Done)
- [ ] Refreshing or closing the browser mid-turn restores the exact game state on reload.
- [ ] Every screen (Setup, Help, Board, Victory) and dialog meets the `docs/DESIGN-BRIEF.md` floor on desktop, tablet, and mobile.
- [ ] Clicking any board tile opens a clear Property Inspector without disrupting the active turn.
- [ ] Web Audio SFX play reliably after first user interaction and respect the Mute toggle.
- [ ] 50+ seeded standard matches (all optional Speed Modifiers OFF) finish cleanly by elimination without crashes, infinite loops, or undocumented round caps.
