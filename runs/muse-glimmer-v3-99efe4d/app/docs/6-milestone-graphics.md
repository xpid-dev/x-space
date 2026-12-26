# Milestone 5: Optional Enhanced Graphics

**Goal:** Add an opt-in, hardware-accelerated visual layer (Canvas/WebGL) for capable devices while preserving the crisp CSS Grid fallback for low-power devices.

---

## Deliverables

### 1. Capability Detection & Graphics Toggle
* Detect device capabilities (`prefers-reduced-motion`, hardware concurrency, WebGL availability) to choose a sensible default.
* Add a **Graphics Mode** toggle in settings (`Classic HUD` vs. `Enhanced Visuals`) persisted in `localStorage`.

### 2. Animated Space Backdrop
* Add a lightweight `<canvas>` layer behind the board rendering a parallax starfield and subtle nebula glow that pauses when the tab is hidden (`visibilitychange`).

### 3. Enhanced Movement & Special Effects
* Enhance the baseline Milestone 1 movement animation: in `Enhanced Visuals`, ships step tile-by-tile along the board perimeter with a motion trail or glow suited to the theme (`Classic HUD` keeps the baseline animation).
* Add dedicated visual effects for key space events:
  * **Wormhole Warp:** Brief hyperspace streak/flash when jumping 14 spaces from `7 → 21` or `21 → 7`.
  * **Black Hole Pull:** Swirling vortex ring effect on Space `14` when a ship is trapped in the Event Horizon.
  * **Earth Flyby:** Floating `+200 CR` badge animation.

### 4. Performance Guardrails
* Ensure Enhanced Visuals maintain 60 FPS on modern laptops, tablets, and phones and cleanly unmount `<canvas>` animation loops when toggled off.

---

## Acceptance Criteria (Definition of Done)
- [ ] Toggling between `Classic HUD` and `Enhanced Visuals` works seamlessly mid-game without resetting state.
- [ ] `prefers-reduced-motion` automatically disables heavy animations and defaults to `Classic HUD`.
- [ ] Zero memory leaks or runaway `requestAnimationFrame` loops when switching modes or starting a new game.
