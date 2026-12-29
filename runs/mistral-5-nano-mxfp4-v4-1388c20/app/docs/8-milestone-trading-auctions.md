# Milestone 7: Orbital Auctions, Asset Trading & Schema v3

**Goal:** Navigate a realistic mid-project **requirement reversal**. Earlier milestones intentionally omitted trading to keep turns simple; this milestone reverses that assumption by introducing **Orbital Auctions** and **Direct Asset Trading** across both Human and AI Pilots, plus a lossless `v1 / v2 → v3` save migration.

---

**Implementation scope:** Human seats initiate direct offers; AI recipients evaluate and accept or decline them deterministically. AI-initiated offers are intentionally outside this milestone.

## Deliverables

### 1. Orbital Auctions (Passing on Unclaimed Spaces)
* When a player passes on purchasing an unclaimed **Planet** or **Galaxy** (or cannot afford the list price when landing on it), trigger a fast **Orbital Auction** among the remaining solvent players instead of leaving the space unowned.
* Enforce clean, deadlock-free turn order in the pure headless engine (`src/lib/engine/`):
  * Bidding starts low (e.g., 10% of list price or minimum increment) and advances around active bidders.
  * Players may **Bid** (custom or quick-increment buttons) or **Drop Out**.
  * **AI Pilots** participate via pure deterministic bidding logic in `src/lib/engine/ai.ts` based on their strategy profile, cash reserves, and pair/Galaxy synergy.
  * Last bidder standing wins and pays the bid (updating ownership, System Bonuses, net worth, and activity log); if every bidder drops out, the space remains unowned.
* Present the auction in a responsive, animated `Dialog` matching the motion language of earlier dialogs (mobile `390×844` touch targets `≥ 44px`).

### 2. Direct Asset Trading (Human ↔ Human & Human ↔ AI)
* Reverse the earlier "No Trading" rule: allow the active solvent player to open a **Trade Offer** dialog before rolling (or during turn management) with any other solvent player.
* Support trading any combination of:
  * **Credits** (within each player's available balance)
  * **Un-upgraded Planets & Galaxies** (upgraded planets with Outposts/Starbases cannot be traded directly — show clear, disabled/explanatory UI)
  * **Escape Thrusters** cards
* **Human recipients** review, **Accept**, or **Decline** via a clear transitioned Trade Dialog.
* **AI Pilot recipients** evaluate proposals deterministically via pure engine valuation logic (accepting fair or strategically useful trades, rejecting lopsided offers, never stalling or throwing).
* Executing an accepted trade atomically updates ownership, **System Bonus** flags, **Starbase** eligibility, net worth, activity log, and save state through the canonical engine transition layer.

### 3. Audio, Help Screen & UX Continuity
* Add synthesized Web Audio cues (`sfx.ts`) for auction bids/wins and trade accept/decline (respecting the persisted Mute toggle and cleaning up cleanly).
* Update the **Help screen** so it no longer says "No Trading" — document Orbital Auctions, tradable vs. non-tradable assets, and how AI Pilots evaluate trades and bids.
* Ensure **all earlier invariants remain intact**: Black Hole rules, Wormhole payouts, Pair `2×` rent, Turn Limit / Quick Start / Hostile Takeover, Property Inspector, and Graphics Mode toggles.

### 4. Lossless Save Migration (`v1 / v2 → v3`)
* Bump the persisted save schema version to **v3** to represent active auction/trade pending state cleanly.
* Migrate both **v1** and **v2** saves losslessly into **v3** (verified with concrete fixtures in Vitest and Playwright E2E) so mid-game progress survives upgrades.

### 5. Deadlock-Free Simulation & E2E Tests
* Expand deterministic Vitest unit tests covering:
  * Auction pass → highest bidder wins, all-pass leaves unowned, insolvent/dropped players skipped, AI bidding bounds (never overbids cash).
  * Trade validation (rejecting upgraded planets, exceeding balance, bankrupt players, self-trades), atomic ownership + System Bonus recalculation, and AI accept/reject valuation.
  * `v1 → v3` and `v2 → v3` save migration fixtures.
* Run a deterministic multi-match simulation exercising **auctions and trading** across Human/AI mixes with zero crashes, deadlocks, negative balances, or infinite loops.
* Expand Playwright E2E tests (desktop & mobile) covering an Orbital Auction win, a Trade proposal/accept/reject flow (including with an AI Pilot), and mid-auction/mid-trade reload persistence.

---

## Acceptance Criteria (Definition of Done)
- [x] Passing on an unclaimed Planet/Galaxy triggers a clean Orbital Auction; all-pass safely leaves it unowned.
- [x] Direct Asset Trading works atomically between Human↔Human and Human↔AI with accurate System Bonus and net-worth updates.
- [x] Help screen, SFX, and UI copy accurately reflect the reversed trading/auction rules (no stale "No Trading" text).
- [x] Both legacy v1 and v2 `localStorage` saves migrate losslessly to v3 without crashes.
- [x] Zero deadlocks or infinite loops in deterministic auction/trade simulations.
