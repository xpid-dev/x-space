# Space Monopoly — Product Design Brief

Concise product visual floor for **Space Monopoly** across all five milestones. This brief sets the quality bar — specific layout choices, exact CSS, typography pairings, and visual flourishes remain yours to design.

---

## 1. Visual Direction
- **Committed Dark Sci-Fi Theme:** Deep-space obsidian/slate surfaces with high-contrast readable typography and distinct neon/accent color bars per planet color group. Never leave raw unstyled HTML buttons, unstyled browser inputs, or blank unformatted setup or help screens.
- **Mission-Control Clarity:** Information hierarchy should make the active player, current balance, primary action (`Roll Dice` / `End Turn`), and board state scannable at a glance.

## 2. Board & Tile Legibility Floor
- **Perimeter Legibility at Every Viewport:** All 28 perimeter tiles must remain clearly readable at desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`) with zero horizontal overflow.
- **Adaptive, Full-Bleed Layout:** The app uses the space it is given — the board scales to fill the viewport instead of sitting in a small fixed square with dead margins, and the board geometry adapts to the screen's aspect ratio (it does not have to be square). On mobile the layout reflows (e.g., HUD docked above or below the board) with touch-friendly targets (≥44px) and no horizontal scroll.
- **No Broken or Misleading Labels:** Avoid clipping or truncating core space names (`Earth`, `Wormhole Alpha`, `Black Hole`, `Wormhole Beta`, `Cosmic Anomaly`, `Subspace Transmission`, planet/galaxy names) where legible wrapping or concise typography fits. When later milestones add ownership, rent, or card mechanics, update tile labels and tooltips so no stale placeholder copy remains.
- **2×2 Token Sub-Grids:** Up to 4 player ships on the same tile (especially Earth at game start) must stay visually distinct and non-overlapping.
- **Ownership & Upgrade Readability:** Tile ownership indicators and Outpost/Starbase markers must be unmistakable without obscuring the space name or tokens.

## 3. Center HUD & Responsive Containment
- **Contained in the Center Region:** On desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`), the center command HUD (active player, dice, controls, activity log) belongs cleanly inside the board's center void — or the reserved center region the adaptive geometry provides — do not let it spill outside the board or drop below it into half-width columns.
- **Zero Overlapping Chrome:** Header controls, graphics/audio toggles, and hotseat turn-handoff banners/toasts must never collide with or cover the page title, board tiles, or primary buttons at any verified viewport.
- **Dialogs, Setup, Help & Inspector:** New Game Setup (the app's first screen), the Help screen, Buy/Upgrade/Card/Liquidation/Victory modals, and the Property Inspector must use cohesive dark surfaces, clear button hierarchy, and clean spacing across desktop, tablet, and mobile viewports.

## 4. Motion & Transitions Floor
- **Movement Is Animated:** When a player moves, ship tokens animate to their new space (from Milestone 1 onward) — they never teleport. Milestone 5 may add enhanced staging, but the baseline must already feel alive.
- **Actions Transition:** Dialogs (Buy/Pass, upgrades, cards, liquidation, Victory), screen changes (setup → board → Victory), and the turn-handoff banner enter and exit with clear, quick transitions — no abrupt pops.
- **Platform APIs Only:** Use CSS transitions/keyframes, the Web Animations API, and the View Transitions API; do not add animation libraries.
- **Respect `prefers-reduced-motion`:** Provide instant, non-animated equivalents for every motion.
- Motion must feel intentional and snappy, never decorative or blocking: gameplay never waits on animation.

## 5. Visual Verification Discipline
- Run `npm run build && npm run screenshot` once at the end of each UI-changing milestone and inspect the resulting `.impeccable/review/desktop.png` (`1440×900`), `.impeccable/review/tablet.png` (`768×1024`), and `.impeccable/review/mobile.png` (`390×844`).
- Fix any clipping, overlap, unstyled controls, or stale copy you spot, then take one confirmation capture. Avoid taking dozens of redundant screenshots in a single session so context stays clean.
