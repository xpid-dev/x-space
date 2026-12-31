# Milestone 3: Space Twists, Cards & Speed Modes

**Goal:** Layer in the interstellar card decks, hotseat ergonomics, and optional pre-game speed modifiers to make the game feel fast and distinct.

---

## Deliverables

### 1. Interstellar Card Decks (`src/lib/engine/cards.ts`)
* Implement shuffled, non-repeating discard/reshuffle decks for:
  * **Cosmic Anomaly (12–16 cards):** High-variance events (e.g., *Gravity Surge: Pulled directly into the Black Hole*, *Solar Flare: Pay 25 CR per Outpost*, *Hyperjump: Advance to The Moon*).
  * **Subspace Transmission (12–16 cards):** Economy & utility events (e.g., *Mining Dividend: Collect 100 CR*, *Escape Thrusters: Keep card to exit Black Hole free*, *Hull Repair: Pay 50 CR*).
* Display drawn cards in a styled `shadcn-svelte` `Dialog` with bespoke deck backs, **3D Y-axis card-flip reveal (`rotateY(180deg → 0deg)`)** with specular sheen sweep (`docs/DESIGN-BRIEF.md` §5), crisp SVG iconography, and Orbital Dispatch effect summary — collapsing to an instant reveal under `prefers-reduced-motion`.

### 2. Pre-Game Setup & Optional Speed Modifiers
* Extend the Milestone 1 **Setup screen** (the app's first screen) so players can:
  * Choose **2–4 players**, enter custom names, and pick ship colors/icons.
  * Toggle optional **Fast-Pace Modifiers**:
    * **Quick Start:** Deal 2 random unowned properties to each player at game start.
    * **Turn Limit:** End the match after 20 rounds; highest net worth (credits + property value) wins.
    * **Hostile Takeover:** Landing on an opponent's un-upgraded planet lets you buy it from them for `2×` base price.

### 3. Help Screen
* Build a **Help** screen that explains how the game works: objective and Victory condition, turn structure (roll → move → resolve), special spaces (Wormholes, Black Hole, Galaxies/Warp Gates), buying/rent/System Bonus/upgrades, liquidation and bankruptcy, both card decks, the optional Fast-Pace Modifiers, and the controls.
* Reachable from the Setup screen (before the first match) and from the board HUD (during a match), without disrupting the active turn.
* Copy must match the implemented rules exactly — no stale or aspirational text — and the screen must follow the Flight Manual art direction in `docs/DESIGN-BRIEF.md`.

### 4. Hotseat Turn-Handoff UX
* Add a clean, non-intrusive turn-transition banner/toast so players sharing a screen always know whose turn is active. Animate its entrance/exit consistently with the app's motion language.

---

## Acceptance Criteria (Definition of Done)
- [ ] Both card decks shuffle, apply their effects accurately to engine state, and reshuffle when exhausted.
- [ ] The Setup screen remains the app's first screen, now with custom names, ship colors/icons, and optional Speed Modifiers; players can configure 2–4 players and toggle modifiers before starting a match.
- [ ] The Help screen opens from both the Setup screen and the board HUD, and its copy matches the implemented rules.
- [ ] Unit tests cover card deck cycling and each optional Speed Modifier rule.
