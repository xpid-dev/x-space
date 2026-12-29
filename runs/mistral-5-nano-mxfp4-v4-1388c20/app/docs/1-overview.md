# Space Monopoly — Project Overview & Architecture

A fast-paced, 2–4 player hotseat, space-themed Monopoly-style web game built as a static SvelteKit Single Page Application (SPA) hosted on GitHub Pages.

---

## 1. Core Design Pillars
* **Zero-Server Architecture:** 100% client-side execution with `localStorage` persistence. Deployed as static assets via GitHub Actions to GitHub Pages.
* **Fast-Paced 2–4 Player Hotseat:** Shorter 28-space board, Orbital Auctions and direct asset trading, and instant on-landing upgrades to eliminate downtime between turns.
* **Headless Game Engine:** All game rules, state transitions, and math live in pure TypeScript (`src/lib/engine/`), completely decoupled from Svelte UI components for deterministic unit testing.
* **Progressive Visuals:** Built first with a clean, adaptive CSS Grid + `shadcn-svelte` HUD that fills the viewport on desktop, tablet, and phone, with animated movement and transitions from the start and an optional hardware-accelerated graphics layer added in Milestone 5.

---

## 2. Board Layout (28 Spaces — Adaptive Perimeter)

The board loops clockwise starting from **Earth (Space 0)**, traveling outward through the solar system and returning to **The Moon (Space 27)** as the prime real estate. The 28 spaces form a fixed **clockwise ring** — ring order and the corner indices below are invariants of the game rules. The *rendered geometry* is not: the board adapts to the screen it is played on.

### Adaptive Geometry & Mobile Support (required from Milestone 1)

* **Fill the screen:** the board and HUD use the available viewport — they scale to fill it instead of sitting in a small fixed square with dead margins.
* **No square requirement:** the board does not have to be a square 8×8 grid. Geometry adapts to the screen's aspect ratio (e.g., a wider-than-tall perimeter on landscape desktop, a reflowed board with a docked HUD on a phone). The square layout below is the reference topology, not a constraint.
* **Mobile playability:** at phone size (`390×844`) the game is fully playable: zero horizontal overflow, readable tiles and labels, touch-friendly interactive targets (≥44px), and a HUD that reflows cleanly instead of overflowing or shrinking to unreadability.

### Corners
| Index | Position | Name | Mechanic |
| :--- | :--- | :--- | :--- |
| **0** | Bottom-Right | **Earth (GO)** | Collect **200 Credits** (Mission Grant) when passing or landing. |
| **7** | Bottom-Left | **Wormhole Alpha** | Warps your ship forward **14 spaces** (half the board) in the direction of play to **Space 21 (Wormhole Beta)**. |
| **14** | Top-Left | **Black Hole (Jail)** | Diagonal opposite of Earth. Landing here (or being sent by a card) traps your ship in the **Event Horizon**. Escape by rolling doubles or paying fuel credits. |
| **21** | Top-Right | **Wormhole Beta** | Warps your ship forward **14 spaces** in the direction of play to **Space 7 (Wormhole Alpha)**, passing Earth and collecting the Mission Grant. |

### Property Groups (16 Planets & Moons — 8 Pairs)
Each side of the board follows a symmetrical 6-tile rhythm: **2-property pair → Galaxy → Card → 2-property pair**.

1. **Inner Rock:** Mercury, Venus
2. **Red Frontier:** Mars, Phobos
3. **Asteroid Belt:** Ceres, Vesta
4. **Jovian System:** Jupiter, Europa
5. **Ringed Sector:** Saturn, Titan
6. **Ice Giants:** Uranus, Neptune
7. **Kuiper Edge:** Pluto, Eris
8. **Home Orbit:** Orbital Gateway, **The Moon** (Boardwalk)

### Special Spaces
* **Galaxies / Warp Gates (4):** Andromeda, Whirlpool, Sombrero, Triangulum. Rent scales based on how many Galaxies the owner controls.
* **Cosmic Anomaly (2):** High-variance event cards (solar flares, asteroid fields, Black Hole gravity pulls).
* **Subspace Transmission (2):** Resource grants, scientific dividends, and ship repair fees.

---

## 3. Key Gameplay Rules
* **Players:** 2 to 4 players in Hotseat (pass-and-play) mode.
* **Trading Evolution:** **Milestone 7** adds **Orbital Auctions** for passed or unaffordable unclaimed assets and **Direct Asset Trading** across Human and AI players. Trades support credits, un-upgraded assets, and Escape Thrusters while preserving System Bonus and Starbase eligibility.
* **On-Landing Upgrades:** You may build an **Outpost** on any planet you own *when you land on it* (up to 3 Outposts, then 1 **Starbase**).
* **System Bonus:** Owning both properties in a color pair automatically **doubles base rent** and unlocks the Starbase tier.
* **Deep Space Escalation:** after 3 completed rounds, rent gains **+100%**; each further completed round adds another **+100%**. This is a visible economy rule, not a turn cap.
* **Elimination:** Bankrupt players are eliminated and their properties return to unowned (or transfer to the creditor). Last player standing wins.

---

## 4. Game Screens & Flow

The app is a sequence of views over one persistent game state. Expected screens:

1. **Setup screen (first screen).** On load, the player first sees the **New Game Setup** screen: choose **2–4 players** (from Milestone 3 onward: custom names, ship colors/icons, and optional Fast-Pace Modifiers). Starting a match transitions to the board. There is no path straight to the board that skips setup.
2. **Board (game) screen.** The adaptive perimeter board with center HUD, plus dialogs for Buy/Pass, upgrades, cards, liquidation, and the Victory modal.
3. **Help screen.** A screen explaining how the game works — objective, turn structure, movement and special spaces (Wormholes, Black Hole, Galaxies), buying/rent/upgrades, card decks, optional modifiers, and controls — reachable from the setup screen and from the board HUD.
4. **Victory screen.** End-of-match winner presentation (modal or screen).

Supporting surfaces: turn-handoff banner/toast (M3), Property Inspector and Resume/New Game prompt (M4).

### Motion & Transitions

* Ship movement on the board is **animated** — tokens step or glide to their new space, not teleport (Milestone 1 onward).
* State changes **animate**: dialogs (e.g., the Buy/Pass prompt after landing on an unclaimed property) transition in and out, and screen-to-screen changes use tasteful transitions.
* Use **modern browser capabilities** — CSS transitions/keyframes, the Web Animations API, the View Transitions API — as the default for motion, and always respect `prefers-reduced-motion`.
* Animations live in the view layer; the headless engine stays pure and synchronous (the UI animates toward already-settled engine state).

### Scope & Creative Freedom

The milestone docs, `docs/ENGINEERING.md`, and `docs/DESIGN-BRIEF.md` define the **required** behavior and the quality floor. Anything not specified — styling details within the theme, copy, layout choices, micro-interactions, animation flavor, component structure — is the builder's **full creative control**. Be ambitious and bold: unconventional, polished, surprising work is the goal, not minimum-viable compliance. Research freely, try techniques you haven't used before, and make it feel like a real product players would want to keep playing.

---

## 5. Tech Stack & Directory Structure
* **Framework:** SvelteKit (Svelte 5 runes) + TypeScript
* **UI & Styling:** `shadcn-svelte` + UI SDK primitives (Bits UI) + Tailwind CSS + Lucide icons
* **Testing:** Vitest (headless engine unit tests)
* **Deployment:** `@sveltejs/adapter-static` + GitHub Pages

```text
src/
├── lib/
│   ├── engine/          # Pure TypeScript game logic (no Svelte imports)
│   │   ├── types.ts     # Core interfaces (Player, Space, GameState)
│   │   ├── board.ts     # 28-space static board configuration
│   │   ├── cards.ts     # Cosmic Anomaly & Subspace Transmission decks
│   │   └── game.ts      # Pure state transition functions
│   ├── stores/          # Svelte 5 reactive state wrapper & localStorage sync
│   └── components/
│       ├── ui/          # shadcn-svelte components
│       ├── board/       # adaptive perimeter grid, tiles, and 2x2 token sub-grids
│       └── hud/         # Player panels, dice controls, modals, action log
└── routes/
    ├── +layout.ts       # export const ssr = false;
    └── +page.svelte     # App entry: Setup screen (first) → board (screens may also be split into routes)
```

---

## 6. Milestone Roadmap
1. **Milestone 1:** Skeleton, Board & Movement POC (`2-milestone-poc.md`)
2. **Milestone 2:** Core Economy & Upgrades (`3-milestone-economy.md`)
3. **Milestone 3:** Space Twists, Cards & Speed Modes (`4-milestone-twists.md`)
4. **Milestone 4:** Persistence, Polish & Audio (`5-milestone-polish.md`)
5. **Milestone 5:** Optional Enhanced Graphics (`6-milestone-graphics.md`)
6. **Milestone 6:** Autonomous AI Opponents & Save Migration (`7-milestone-ai-opponents.md`)
7. **Milestone 7:** Orbital Auctions, Asset Trading & Schema v3 (`8-milestone-trading-auctions.md`)
8. **Milestone 8:** Architectural Hardening, Refactor & Polish Sprint (`9-milestone-hardening.md`)
