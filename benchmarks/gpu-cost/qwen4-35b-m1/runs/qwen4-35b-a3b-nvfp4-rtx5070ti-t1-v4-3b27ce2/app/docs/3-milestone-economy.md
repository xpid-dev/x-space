# Milestone 2: Core Economy & Upgrades

**Goal:** Complete the core playable Monopoly loop—buying planets, paying rent, building Outposts/Starbases on landing, and handling bankruptcy.

---

## Deliverables

### 1. Property Purchasing & Ownership
* Landing on an unowned Planet/Moon or Galaxy prompts the player to **Buy** or **Pass** using a `shadcn-svelte` `Dialog`.
* The dialog **transitions in and out with 3D depth** (overlay fade + `perspective` / `rotateX` / Z-settle + HUD corner-tick framing per `docs/DESIGN-BRIEF.md` §5), opening after the ship's landing arrival beat rather than interrupting flight. Every later action dialog in this milestone (Upgrade, Liquidation, Victory) follows the same motion language. Respect `prefers-reduced-motion` with instant equivalents.
* Visual ownership indicator on each board tile (colored border or player badge).

### 2. Rent & Galaxy Scaling
* Landing on another player's property automatically calculates and transfers rent:
  * **Planets/Moons:** Base rent → `2×` if owner holds both properties in the color pair → scaled by Outpost/Starbase count.
  * **Galaxies (Warp Gates):** Rent scales by total Galaxies owned (e.g., 1 = 25, 2 = 50, 3 = 100, 4 = 200).

### 3. On-Landing Upgrades (Outposts → Starbases)
* Landing on a Planet/Moon you already own presents an **Upgrade** prompt:
  * Build up to **3 Outposts** on any owned planet (no full color pair required).
  * Unlock the **Starbase** (tier 4) if you own both properties in that color pair.
* Display crisp SVG Outpost beacons (1–3) and Starbase citadel emblems directly on the board tile, with a brief 3D lock-in construction animation (`docs/DESIGN-BRIEF.md` §5).

### 4. Liquidation & Bankruptcy
* If a player cannot afford rent or a fee, trigger a **Liquidation / Bankruptcy** state:
  * Allow selling Outposts/Starbases back for 50% value or mortgaging properties.
  * If still unable to pay, mark `bankrupt = true`, transfer remaining credits to the creditor, release properties back to unowned, and skip the player in turn order.
* Detect **Win Condition** when only 1 active player remains and display a Victory screen.

### 5. Turn Activity Log (Mission Dispatch)
* Add a scrollable `shadcn-svelte` `ScrollArea` in the center HUD logging key events in the concise Orbital Operations Dispatch voice from `docs/DESIGN-BRIEF.md` §7 (e.g., *"VANGUARD-2 docked at Europa · 80 CR rent transferred to VANGUARD-1"*).

---

## Acceptance Criteria (Definition of Done)
- [ ] A full 2–4 player hotseat game can be played from Turn 1 to Victory with zero manual math.
- [ ] Buy/Pass and all action dialogs transition in/out cleanly, and do so instantly under `prefers-reduced-motion`.
- [ ] Unit tests cover rent scaling, System Bonus doubling, on-landing upgrade limits, and bankruptcy elimination.
- [ ] Eliminated players are cleanly skipped and the last remaining player triggers the Victory modal.
