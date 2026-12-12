# Space Monopoly — Project Overview & Architecture

A fast-paced, 2–4 player hotseat, space-themed Monopoly-style web game built as a static SvelteKit Single Page Application (SPA) hosted on GitHub Pages.

---

## 1. Core Design Pillars
* **Zero-Server Architecture:** 100% client-side execution with `localStorage` persistence. Deployed as static assets via GitHub Actions to GitHub Pages.
* **Fast-Paced 2–4 Player Hotseat:** Shorter 28-space board, no trading phase, and instant on-landing upgrades to eliminate downtime between turns.
* **Headless Game Engine:** All game rules, state transitions, and math live in pure TypeScript (`src/lib/engine/`), completely decoupled from Svelte UI components for deterministic unit testing.
* **Progressive Visuals:** Built first with a clean, responsive CSS Grid + `shadcn-svelte` HUD, with an optional hardware-accelerated graphics layer added in Milestone 5.

---

## 2. Board Layout (28 Spaces — 8×8 CSS Grid)

The board loops clockwise starting from **Earth (Space 0)**, traveling outward through the solar system and returning to **The Moon (Space 27)** as the prime real estate.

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
* **No Trading:** To prevent 2-player stalemates and keep turns fast, player-to-player trading is omitted.
* **On-Landing Upgrades:** You may build an **Outpost** on any planet you own *when you land on it* (up to 3 Outposts, then 1 **Starbase**).
* **System Bonus:** Owning both properties in a color pair automatically **doubles base rent** and unlocks the Starbase tier.
* **Elimination:** Bankrupt players are eliminated and their properties return to unowned (or transfer to the creditor). Last player standing wins.
* **Market Surge:** Rents stay at their listed tiers through round 10, then double every 10 rounds. The surge applies to every rent payout and preview so long matches always converge on a winner instead of circulating credits forever.

---

## 4. Tech Stack & Directory Structure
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
│   ├── stores/          # Svelte 5 reactive state wrapper, versioned saves & prefs
│   ├── audio/           # Zero-asset Web Audio SFX synthesis and cue mapping
│   ├── graphics/        # Capability detection and pure animation-plan helpers
│   └── components/
│       ├── ui/          # shadcn-svelte components
│       ├── board/       # 8x8 CSS Grid, tiles, and 2x2 token sub-grids
│       ├── graphics/    # Canvas starfield and travel/effect overlays
│       └── hud/         # Player panels, dice controls, modals, action log
└── routes/
    ├── +layout.ts       # export const ssr = false;
    └── +page.svelte     # Main game view
```

---

## 5. Milestone Roadmap
1. **Milestone 1:** Skeleton, Board & Movement POC (`2-milestone-poc.md`)
2. **Milestone 2:** Core Economy & Upgrades (`3-milestone-economy.md`)
3. **Milestone 3:** Space Twists, Cards & Speed Modes (`4-milestone-twists.md`)
4. **Milestone 4:** Persistence, Polish & Audio (`5-milestone-polish.md`)
5. **Milestone 5:** Optional Enhanced Graphics (`6-milestone-graphics.md`)
