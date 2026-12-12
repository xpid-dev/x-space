# Milestone 3: Space Twists, Cards & Speed Modes

**Goal:** Layer in the interstellar card decks, hotseat ergonomics, and optional pre-game speed modifiers to make the game feel fast and distinct.

---

## Deliverables

### 1. Interstellar Card Decks (`src/lib/engine/cards.ts`)
* Implement shuffled, non-repeating discard/reshuffle decks for:
  * **Cosmic Anomaly (12–16 cards):** High-variance events (e.g., *Gravity Surge: Pulled directly into the Black Hole*, *Solar Flare: Pay 25 CR per Outpost*, *Hyperjump: Advance to The Moon*).
  * **Subspace Transmission (12–16 cards):** Economy & utility events (e.g., *Mining Dividend: Collect 100 CR*, *Escape Thrusters: Keep card to exit Black Hole free*, *Hull Repair: Pay 50 CR*).
* Display drawn cards in a styled `shadcn-svelte` `Dialog` with clear iconography and effect summary.

### 2. Pre-Game Setup & Optional Speed Modifiers
* Build a **New Game Setup** screen allowing players to:
  * Choose **2–4 players**, enter custom names, and pick ship colors/icons.
  * Toggle optional **Fast-Pace Modifiers**:
    * **Quick Start:** Deal 2 random unowned properties to each player at game start.
    * **Turn Limit:** End the match after 20 rounds; highest net worth (credits + property value) wins. (Milestone 4: on by default so fast-paced matches converge within a 10–20 minute range.)
    * **Hostile Takeover:** Landing on an opponent's un-upgraded planet lets you buy it from them for `2×` base price.

### 3. Hotseat Turn-Handoff UX
* Add a clean, non-intrusive turn-transition banner/toast so players sharing a screen always know whose turn is active.

---

## Acceptance Criteria (Definition of Done)
- [ ] Both card decks shuffle, apply their effects accurately to engine state, and reshuffle when exhausted.
- [ ] Players can configure 2–4 players and toggle optional Speed Modifiers before starting a match.
- [ ] Unit tests cover card deck cycling and each optional Speed Modifier rule.
