# Space Monopoly — Art & Experience Direction Brief

**Visual Identity:** *Orbital Flight Deck — Cassini Telemetry*  
**Role of this document:** Treat this brief as the creative direction handed down by the Game Director and Art Director. It defines the world aesthetic, color & type tokens, diegetic visual language, 3D motion choreography, pacing budgets, audio palette, and narrative voice across all eight milestones. Your job as the engineering team is to execute this direction with AAA strategy-game polish — while retaining full engineering ownership over responsive board geometry, component architecture, Canvas/WebGL rendering techniques, and micro-interaction craft.

---

## 1. Aesthetic Pillars — *Orbital Flight Deck*

Space Monopoly is a **tactical orbital star-chart table inside a darkened spacecraft bridge** — high-contrast hard-sci-fi mission control with tactile depth, crisp geometry, and physical weight (think *Homeworld* tactical clarity meets *Into the Breach* board legibility and modern NASA/JPL telemetry instrumentation).

- **Anodized Precision, Not Generic Dark Mode:** Surfaces read as machined slate-obsidian console glass with 1px hairline borders, subtle beveled rims, and HUD corner-bracket reticles — never flat gray cards or generic purple SaaS gradients.
- **Tactile Spatial Depth:** The board, dice, ship tokens, cards, and modals occupy a real 3D plane (`perspective`, `preserve-3d`, layered Z-elevation, soft offset ambient occlusion shadows, and subtle specular top-edge highlights).
- **Scannable Mission-Control Hierarchy:** At any instant, a player can read in under a second: (1) whose turn it is and their credit reserve, (2) where every ship sits on the 28-sector ring, (3) who owns which sectors and upgrade tiers, and (4) the single primary action (`ROLL DICE` / `END TURN`).
- **Deliberate, Readable Pacing:** Every physical action — tumbling 3D dice, stepping a starship sector-by-sector, flipping a transmission card, warping through a wormhole — has perceptible weight and staged timing. **Nothing zips past in a 150ms blink.**

---

## 2. Color System, Lighting & Sector Identities

Starter CSS custom properties are pre-wired in `src/app.css` alongside self-hosted fonts in `static/fonts/`. Build on these exact semantic tokens rather than inventing clashing ad-hoc colors:

### Flight-Deck Surfaces & Signals
| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Deep Void Ground | `--background` | `#060a13` | Viewport backdrop & starfield canvas ground |
| Console Deck | `--card` | `#0a101d` | Board frame, center HUD deck, primary panels |
| Elevated Bezel | `--surface-elevated` | `#111b2f` | Interactive tiles, modals, inspector sheets |
| Hairline / Strong Line | `--border` / `--border-strong` | `#1b2537` / `#2a3852` | Precision 1px instrument dividers & active frames |
| Primary / Secondary / Micro Ink | `--foreground` / `--muted-foreground` / `--micro-foreground` | `#e9eefb` / `#9aa7c0` / `#8493ad` | Cool neutral ink (never warm gray); maintain ≥ 4.5:1 contrast |
| Ion Cyan (Primary Signal) | `--signal-ion` (`--primary`) | `#4be1ff` | Active player highlight, primary CTAs, HUD reticles, live telemetry |
| Telemetry Mint | `--signal-mint` | `#4fe3a5` | Earth grant `+200 CR`, positive cashflow, owned/complete status |
| Caution Amber | `--signal-amber` | `#ffb84d` | Auctions, warnings, Turn Limit countdown, Starbase gold accent |
| Alert Crimson | `--signal-crimson` (`--destructive`) | `#ff5c77` | Black Hole hazard, rent debt, bankruptcy/liquidation alerts |
| Warp Violet | `--signal-violet` | `#8f7bff` | Wormhole portals, nebula ambience, high-tier Home Orbit sheen |

### The 8 Planetary Sector Identities (Distinct, High-Contrast Color Ribbons)
Every property pair carries its signature sector color on tile header ribbons, inspector dossiers, and auction/trade badges:
1. **Inner Rock** *(Mercury, Venus)* — `--sector-inner-rock` `#d97a4a` (terracotta copper)
2. **Red Frontier** *(Mars, Phobos)* — `--sector-red-frontier` `#e8534a` (martian iron)
3. **Asteroid Belt** *(Ceres, Vesta)* — `--sector-asteroid-belt` `#d6a447` (tungsten ochre)
4. **Jovian System** *(Jupiter, Europa)* — `--sector-jovian-system` `#f29a4b` (gas-giant amber)
5. **Ringed Sector** *(Saturn, Titan)* — `--sector-ringed-sector` `#3ec9a7` (methane teal)
6. **Ice Giants** *(Uranus, Neptune)* — `--sector-ice-giants` `#3cc8f2` (cryo cyan)
7. **Kuiper Edge** *(Pluto, Eris)* — `--sector-kuiper-edge` `#6f86ff` (deep-space cobalt)
8. **Home Orbit** *(Orbital Gateway, The Moon)* — `--sector-home-orbit` `#c59bff` (luminous lunar violet)

### Corner & Special-Space Signatures
- **Earth (`00`):** `--corner-earth` `#4fe3a5` (orbital emerald-cyan grant rings)
- **Wormhole Alpha (`07`) & Beta (`21`):** `--corner-wormhole` `#8f7bff` paired with `--signal-ion` (linked twin portal glow)
- **Black Hole (`14`):** `--corner-blackhole` `#ff5c77` + `--signal-amber` (crimson-amber accretion ring)
- **Galaxies / Warp Gates:** `--space-galaxy` `#58b8ff`
- **Cosmic Anomaly Deck:** `--space-anomaly` `#ff7a59` (volatile solar-flare orange)
- **Subspace Transmission Deck:** `--space-subspace` `#4be1ff` (encoded telemetry cyan)

**Lighting Restraint:** Depth comes from crisp 1px borders, subtle top-edge inner specular highlight (`rgba(233, 238, 251, 0.08)`), and soft dark drop shadows (`rgba(0, 0, 0, 0.65)`). Reserve luminous glow strictly for live focus states (active ship, active tile, primary CTA, warp/black-hole FX) — never smear neon glow over static text.

---

## 3. Typography & Telemetry Hierarchy

Two self-hosted faces are already bundled in `starter/static/fonts/` and linked in `src/app.html`:

- **`Chakra Petch` (400 / 600 / 700) — Display & Interface Voice:** Angular technical character for the Space Monopoly title emblem, screen headers, planet/sector names, modal titles, and primary action buttons.
- **`Spline Sans Mono` (400–700 variable) — Telemetry & Data Voice:** Mandatory for **all numeric and coded readouts**: credit balances (`1,500 CR`), rent values, tile orbital indices (`00`–`27`), dice totals, round counters, auction bids, and uppercase tracked micro-labels (`letter-spacing: 0.14em`). Always enable `font-variant-numeric: tabular-nums` so counters never jitter when numbers tick.

---

## 4. Diegetic Visual Language (No Emoji, No Generic Placeholders)

### 28-Space Tactical Tile Anatomy
Every perimeter tile reads like a precision orbital sector plate:
- **Sector Header Bar:** Colored top ribbon (using the sector token) carrying the two-digit orbital index (`00`–`27` in mono micro-text) and a crisp geometric SVG emblem (ringed orb for Saturn, cratered crescent for The Moon, spiral gate for Galaxies, linked vortex for Wormholes, accretion disk for Black Hole, signal dish for Subspace Transmission, flare prism for Cosmic Anomaly).
- **Sector Name & Readout:** Full legible name (never truncated into gibberish) plus price (`240 CR`) or live rent indicator once owned. Update tile copy cleanly as later milestones add ownership, mortgages, and upgrades.
- **2×2 Ship Docking Bay:** Dedicated non-overlapping 2×2 sub-grid capable of holding all 4 ships cleanly (especially on Earth at turn 1).
- **Ownership & Structures:** Owned tiles show an unmistakable player-livery border/badge, a muted/striped treatment if mortgaged, **1–3 distinct lit Outpost beacon markers**, and a **crowning Starbase citadel emblem** (plus subtle System Bonus indicator when a color pair is completed).

### Custom Fleet Ship Tokens (4 Distinct Hull Classes)
Never use raw emoji (`🚀`, `🛸`) or flat unlabeled circles as player pieces. Render bespoke, crisp inline SVG starship silhouettes tinted with the player's livery color and subtle specular highlight/engine glow:
1. **Vanguard** (delta-wing interceptor)
2. **Cassini** (dish-array deep-space probe)
3. **Helios** (twin-nacelle solar clipper)
4. **Aegis** (armored hexagonal cruiser)

---

## 5. 3D Spatial Depth & Motion Choreography (AAA Pacing Spec)

The single biggest visual flaw in rushed board games is **instantaneous, un-staged motion** where dice snap, ships teleport in 150ms, and modals pop on top before the player sees what happened. Implement a **view-layer Choreography Queue** over the pure synchronous engine so every turn unfolds in clear, cinematic beats:

### Required 3D Set-Pieces & Staged Timing Budgets
| Beat | 3D Visual Treatment | Target Duration (Normal) |
| :--- | :--- | :--- |
| **1. 3D Dice Tumble** | Two physical CSS 3D cubes (`transform-style: preserve-3d`, 6 crisp pipped/numbered faces, recessed dark bezels + cyan/amber pips) tumbling across `rotateX`/`rotateY`/`rotateZ` inside a recessed tactical dice tray, settling cleanly on the rolled faces with a brief landing recoil & total badge lock-in. | `650–850ms` tumble + `180–240ms` settle hold |
| **2. 3D Ship Flight (Step-by-Step)** | Ship moves **tile-by-tile** around the perimeter (never teleporting straight to the destination). On each hop, the token lifts along Z (`translateZ` + expanding drop shadow), pitches/banks slightly toward its heading vector, leaves a brief ion thruster trail/tile highlight pulse, and settles with a tactile landing pulse. Pause briefly after final landing before opening any modal so the player sees the arrival space. | `160–220ms` **per tile** (e.g., roll of 7 ≈ `1.2–1.5s`) + `180–250ms` arrival beat |
| **3. Wormhole Warp (`7 ↔ 21`)** | Spinning 3D ring portal opens on the entry wormhole → ship compresses/streaks along a luminous violet-cyan warp vector across the board → exits with an expanding shockwave ring at the paired wormhole. | `750–950ms` staged warp |
| **4. Black Hole Capture (`14`)** | Tilted 3D accretion ring flares around Space `14` → trapped ship spirals inward and rests in a subtle tilted orbital hover until freed. | `700–900ms` capture spiral |
| **5. Earth Flyby (`00`)** | Emerald orbital ring pulse on Earth + floating 3D-tilted `+200 CR` telemetry badge drifting upward and fading cleanly. | `600–750ms` (runs concurrently with pass) |
| **6. 3D Card Flip Reveal (M3+)** | Drawn *Cosmic Anomaly* or *Subspace Transmission* card enters face-down showing its deck's bespoke geometric back (`180–220ms` anticipation beat), then executes a smooth **3D Y-axis card flip (`rotateY(180deg → 0deg)`)** with a subtle diagonal specular sheen sweep to reveal the mission dispatch. | `550–700ms` flip (+ anticipation) |
| **7. Outpost / Starbase Lock-In (M2+)** | Newly built Outpost pylon or Starbase crest drops into place with a brief 3D Z-elevation settle and holographic ring pulse on the tile. | `450–600ms` |
| **8. 3D Depth Dialogs & Screens** | Modals (Buy/Pass, Upgrade, Auction, Trade, Liquidation, Victory) and screen transitions enter with subtle 3D depth pitch (`perspective` + `rotateX(8deg → 0deg)` + scale/Z settle + HUD corner-tick lock-on), fading cleanly on exit. | `280–380ms` enter / `200–260ms` exit |
| **9. Turn-Handoff Banner (M3+)** | Non-blocking command banner locks into view with player livery bar and hull silhouette, holds long enough to read, then glides out. | `320ms` in, `1400–1800ms` hold (dismissible), `260ms` out |
| **10. Tactical Table Depth (M1 baseline → M5 Enhanced)** | Desktop tiles respond to hover/active selection with subtle 3D lift (`translateZ` + crisp bevel glow). In **Milestone 5 (`Enhanced Visuals`)**, elevate the full tactical table with a multi-layer parallax starfield/nebula `<canvas>` backdrop, optional subtle 3D flight-deck stage tilt on desktop (keeping all labels razor-sharp), luminous ship thruster wakes, and full canvas/WebGL warp & accretion effects. | Continuous 60 FPS; pauses on `visibilitychange` |

### Pacing Guardrails & Determinism Contract
- **Worst-Case Causal Settlement Ceiling:** Keep a full normal-speed roll + 12-tile flight + arrival beat within **`≤ 3.2s`** total so gameplay feels weighty and cinematic without ever feeling sluggish or breaching Playwright's `5000ms` assertion ceiling. The same ceiling applies to card reveal + causal flight + arrival and to every special path; the planner rejects a causal plan that exceeds it rather than clamping it.
- **Non-blocking Effect Tails:** Warp portals/streaks, warp-exit shockwaves, Black Hole capture spirals, and Earth badges retain their full set-piece durations in `EffectRuntime`, but are decorative tails. They never delay causal settlement, dialog release, AI readiness, or the next command. Starting another action cancels stale tails; reset, unmount, graphics changes, and reduced motion cancel them immediately.
- **AI Turn Pacing (M6–M7):** In `Normal` AI Speed, space AI roll → ship flight → Buy/Bid/Trade decision with `450–750ms` readable pauses so spectators can follow every move; `Fast` mode compresses beats to `~0.4×`.
- **Engine Purity & Interrupt Safety:** Headless engine state (`src/lib/engine/`) still settles **synchronously**. The view-layer choreography director animates toward the settled state and cleanly cancels or fast-forwards queued beats on New Game, mode switch, save reload, or component unmount (zero orphaned timers or `rAF` loops).
- **`prefers-reduced-motion: reduce` (Mandatory):** Collapse all 3D rotations, dice tumbles, card flips, warps, and stepped flights to **instant `0ms` state updates** with zero dizzying camera tilt. E2E suites rely on settled observable state (or reduced-motion / test-seam fast settle) and never use blind sleeps.
- **Platform APIs First:** Build 3D choreography with CSS 3D transforms (`perspective`, `transform-style: preserve-3d`, `backface-visibility: hidden`), CSS keyframes, the Web Animations API, View Transitions API, and `<canvas>`/WebGL (M5).

---

## 6. Screen-by-Screen Art Direction

1. **Setup Screen — *Mission Briefing & Fleet Configuration* (App Entry):**
   - Full-viewport darkened bridge console with subtle orbital grid/reticle atmosphere — never a bare unstyled form.
   - Bold `Chakra Petch` title lockup (`SPACE MONOPOLY` + compact telemetry subtitle), 2–4 structured **Fleet Seat Cards** (selectable hull SVG silhouette, callsign input, livery color swatch, and Human/AI Pilot profile selector in M6), a clearly framed **Mission Parameters** panel for Fast-Pace Modifiers (M3), a `Flight Manual` (Help) trigger, and a high-contrast Ion Cyan `LAUNCH MISSION` CTA.
2. **Board Screen — *Tactical Star Chart & Center Command Deck*:**
   - Full-bleed adaptive viewport layout (no tiny letterboxed square with dead margins; non-square aspect-adapted perimeter encouraged on landscape desktop).
   - **Center Command Deck** cleanly contained inside the board's reserved center region (never spilling outside or clipping tiles): active commander status header, compact fleet standings strip (hull icon, callsign, mono `CR` balance, Black Hole / Escape Thruster badges), recessed 3D dice tray, primary Ion Cyan action CTA (`ROLL DICE` / `END TURN`), compact secondary utility bar (Trade in M7, Help, Mute, Graphics Mode, AI Speed, New Game), and a scrollable **Mission Dispatch Log**.
3. **Action Dialogs (Buy, Upgrade, Card, Auction, Trade, Liquidation) & Victory Debrief:**
   - Anodized command panels (`--popover` / `--surface-elevated`) with subtle HUD corner ticks, sector color accent bar, clean tabular cost/rent tables, and unmistakable primary vs. secondary buttons.
   - **Victory Screen:** Celebratory mission-debrief presentation featuring the winning commander's hull crest, final net worth & sector holdings breakdown, match stats, and `LAUNCH NEW MISSION` action.
4. **Property Inspector — *Sector Tactical Dossier* (M4+):**
   - Clicking any board tile opens a non-disruptive `Popover`/sheet showing sector header ribbon, owner livery, complete rent schedule (Base / System Bonus `2×` / Outposts 1–3 / Starbase), upgrade & mortgage values, and live active tier highlight.
5. **Help Screen — *Flight Manual* (M3+):**
   - Structured scannable tactical reference panels with matching inline SVG iconography for corners, special spaces, upgrades, card decks, modifiers, AI profiles (M6), and auctions/trading (M7). Copy must stay 100% faithful to implemented rules.

---

## 7. Game Master Voice & Audio Art Direction

### Narrative Copy Tone (*Orbital Operations Dispatch*)
Write turn logs, card dispatches, handoff banners, and modal copy in crisp, atmospheric mission-control English — punchy, scannable, never bloated paragraphs:
- **Do:** `"VANGUARD-1 warped via Wormhole Alpha → Sector 21"`, `"Earth Flyby: +200 CR Mission Grant credited"`, `"Event Horizon lock — roll doubles or burn 50 CR thruster fuel"`, `"Starbase online at Europa · Rent escalated to 450 CR"`.
- **Don't:** Generic dry debug text (`"Player 1 pos changed to 21"`) or walls of verbose flavor text that overflow tiles and logs.

### Web Audio Synthesis Palette (`src/lib/audio/sfx.ts`, M4 & M7)
Shape Web Audio oscillators with envelopes (ADSR), subtle low-pass/band-pass filtering, and gentle gain staging so every cue sounds like a cohesive sci-fi instrument panel (never raw unfiltered square-wave beeps):
- **Dice Tumble & Lock:** Short filtered-noise mechanical clicks staggered across the tumble, ending in a crisp dual-tone lock blip.
- **Ship Step Hop:** Soft pitched sine/triangle telemetry blip that ascends subtly in pitch with each consecutive tile stepped along a roll.
- **Wormhole Warp:** Band-pass-swept shimmer + resonant pitch glide (`220Hz → 880Hz → 330Hz`).
- **Black Hole Capture:** Deep filtered sub-bass sine/saw drone (`90Hz → 42Hz`) with slow amplitude pulse.
- **Earth Flyby (`+200 CR`) & Purchases:** Clean ascending major-fifth/triad chime with soft decay.
- **Outpost / Starbase Construction:** Mechanical relay click + warm harmonic lock-in chord.
- **Auction Bid / Win & Trade Accept / Decline (M7):** Crisp telemetry bid tick, rising gavel triad on win, clean confirm chime vs. muted descending two-note decline.

---

## 8. Responsive Craft, Accessibility & Visual Verification

- **Three Verified Viewports:** Desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`, touch) with **zero horizontal overflow**, zero clipped or overlapping controls, and zero stale copy.
- **Mobile Ergonomics (`390×844`):** Reflow the tactical layout cleanly (e.g., compact board with docked Command Deck above/below), enforce touch-friendly interactive targets (`≥ 44×44px`), and flatten any whole-board 3D perspective tilt on narrow screens so tile typography stays crisp while keeping 3D dice, card flips, and stepped ship hops intact.
- **Visual Verification Discipline:** Run `npm run build && npm run screenshot` once at the end of each UI-changing milestone and inspect `.harness/review/desktop.png`, `tablet.png`, and `mobile.png` (and `*-active.png`) against this brief. Fix clipping, contrast, unstyled controls, or off-brief visuals, then take one confirmation capture.

---

## 9. Do's, Don'ts & Deliberate Open Space

- **Do** use the bundled `Chakra Petch` + `Spline Sans Mono` typography and the CSS tokens in `src/app.css`.
- **Do** make dice rolls, ship hops, card flips, and special events feel physical, 3D, and readable at a human pace.
- **Do** draw bespoke, stroke-consistent SVG silhouettes for ships, celestial icons, Outposts, and Starbases.
- **Don't** use emoji (`🚀`, `🪐`, `🎲`, `💰`) as UI icons or board pieces.
- **Don't** compress ship movement or dice rolls into an unreadable `<200ms` blink, or let causal turn choreography exceed `3.2s` on a single turn. Decorative tails follow the non-blocking contract above; they are not a special-case exemption or a license to delay play.
- **Don't** skew 3D perspective so far that tile labels blur, clip, or fail click hit-testing.
- **Open Space (Yours to Design):** Exact adaptive board grid geometry per viewport, component decomposition, custom SVG artwork details, HUD layout composition inside the center deck, and M5 Canvas/WebGL visual flourishes — push for AAA polish within these guardrails.
