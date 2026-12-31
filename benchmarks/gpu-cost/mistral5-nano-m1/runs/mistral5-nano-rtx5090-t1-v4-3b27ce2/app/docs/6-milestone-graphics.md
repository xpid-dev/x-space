# Milestone 5: Optional Enhanced Graphics

**Goal:** Add an opt-in, hardware-accelerated visual layer (Canvas/WebGL) for capable devices while preserving the crisp CSS Grid fallback for low-power devices.

---

## Deliverables

### 1. Capability Detection & Graphics Toggle
* Detect device capabilities (`prefers-reduced-motion`, hardware concurrency, WebGL availability) to choose a sensible default.
* Add a **Graphics Mode** toggle in settings (`Classic HUD` vs. `Enhanced Visuals`) persisted in `localStorage`.

### 2. Animated Space Backdrop & 3D Tactical Stage Depth
* Add a lightweight `<canvas>` layer behind the board rendering a multi-layer parallax starfield, subtle orbital grid/nebula glow, and atmospheric depth matching the **Orbital Flight Deck** palette (`docs/DESIGN-BRIEF.md`), pausing cleanly when the tab is hidden (`visibilitychange`).
* On desktop viewports in `Enhanced Visuals`, add subtle 3D flight-deck stage depth (gentle perspective framing and tactile Z-elevation response on active/hovered tiles while keeping every label razor-sharp and hit-testing accurate; flatten stage tilt on narrow mobile viewports).

### 3. Enhanced 3D Movement & Special Effects
* Elevate the baseline Milestone 1–4 3D choreography: in `Enhanced Visuals`, ships step tile-by-tile along the board perimeter with luminous ion thruster wakes, banking/Z-arc emphasis, and tile arrival rings (`Classic HUD` keeps the crisp baseline CSS 3D choreography).
* Add dedicated 3D/canvas visual set-pieces matching the timing budgets in `docs/DESIGN-BRIEF.md` §5:
  * **Wormhole Warp (`750–950ms`):** Rotating 3D portal vortex spin-up, luminous violet-cyan warp streak across the board axis from `7 → 21` or `21 → 7`, and arrival shockwave ring.
  * **Black Hole Pull (`700–900ms`):** Tilted 3D accretion disk flare and gravitational spiral pulling a trapped ship into Space `14`'s Event Horizon orbit.
  * **Earth Flyby (`600–750ms`):** Emerald orbital ring pulse + rising 3D-tilted `+200 CR` telemetry callout badge.

### 4. Performance Guardrails
* Ensure Enhanced Visuals maintain 60 FPS on modern laptops, tablets, and phones and cleanly unmount `<canvas>` animation loops when toggled off.

---

## Acceptance Criteria (Definition of Done)
- [ ] Toggling between `Classic HUD` and `Enhanced Visuals` works seamlessly mid-game without resetting state.
- [ ] `prefers-reduced-motion` automatically disables heavy animations and defaults to `Classic HUD`.
- [ ] Zero memory leaks or runaway `requestAnimationFrame` loops when switching modes or starting a new game.
