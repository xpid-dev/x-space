# Milestone 6: Autonomous AI Opponents & Save Migration

**Goal:** Turn Space Monopoly into a game anyone can play solo or with friends by adding deterministic AI Pilots — while evolving the persisted `localStorage` schema cleanly without losing existing v1 saves.

---

## Deliverables

### 1. Per-Seat Human / AI Configuration (Setup Screen)
* Extend the **Setup screen** so each of the 2–4 player seats can be set to **Human** or **AI Pilot**.
* Provide at least **two distinct AI strategy profiles** (for example, *Conservative* vs. *Aggressive*) with readable labels and short tooltips/descriptions.
* Support mixed Human + AI matches **and** All-AI spectator matches cleanly.
* Keep the Setup screen as the app's first screen and preserve existing player customization (name, ship color/icon) and optional Fast-Pace Modifiers.

### 2. Pure Headless AI Decision Engine
* Implement deterministic AI decision logic in `src/lib/engine/ai.ts` with **zero Svelte, DOM, or `localStorage` imports** (enforced by architectural boundary checks).
* Cover every decision point cleanly under injected deterministic RNG:
  * **Buy / Pass:** weigh cash reserves, pair-completion potential, Galaxy count, and strategy profile.
  * **On-Landing Upgrades:** build Outposts / Starbases when cash buffer stays safe for the profile.
  * **Black Hole Escape:** choose between Escape Thrusters, paying fuel credits, or rolling for doubles.
  * **Hostile Takeover & Liquidation:** target high-value pair completions when allowed; liquidate lowest-impact assets first to avoid avoidable bankruptcy.
* Expose a clean, typed helper (e.g., `chooseAiAction(state, rng)`) that returns an action compatible with the existing engine transitions — never mutate state directly or duplicate game formulas.

### 3. View-Layer AI Turn Controller & Pacing
* Drive AI turns from the view/store layer over the pure engine with deliberate, readable turn pacing matching `docs/DESIGN-BRIEF.md` §5 (`Normal` speed spaces Roll → Ship Flight → Decision with `450–750ms` readable pauses so humans can follow every AI Pilot action in board highlights, dialogs/toasts, and the Mission Dispatch log).
* Add a persisted **AI Speed** toggle (`Normal` vs. `Fast`, with `Fast` compressing beats to `~0.4×`) in the HUD/settings; respect `prefers-reduced-motion` with instant stepping.
* Ensure **zero orphaned timers or leaked loops** when toggling speed, switching screens, loading a save, or starting a New Game mid-AI-turn.
* Keep controls safe while an AI turn is executing so human clicks cannot corrupt the active turn state.

### 4. Lossless `localStorage` Schema Migration (`v1 → v2`)
* Bump the persisted save schema version to **v2** to include seat controller type (`human` / `ai`) and AI profile metadata.
* Write a clean migration path so **legacy v1 saves** (which lack seat-type/AI fields) load **losslessly** into v2, defaulting existing players to **Human** without discarding progress or throwing errors.
* Corrupt, truncated, or future-version saves must still reset gracefully with clear feedback.
* Add a concrete legacy v1 save fixture to Vitest **and** Playwright E2E tests verifying the migration end-to-end.

### 5. Help Screen & Verification
* Update the **Help screen** to explain AI Pilots, strategy profiles, and AI Speed controls matching the implemented rules.
* Expand deterministic Vitest tests covering every AI decision branch, both strategy profiles, `v1 → v2` migration fixtures, and headless **Human-vs-AI** and **All-AI** standard-match balance simulations (verifying zero crashes, deadlocks, or hidden round caps).
* Expand Playwright E2E tests (desktop `1440×900` and mobile `390×844`) exercising AI seat setup, an AI taking real turns, AI speed toggling, and reloading a legacy v1 save without data loss.

---

## Acceptance Criteria (Definition of Done)
- [ ] `src/lib/engine/ai.ts` is 100% pure TypeScript with zero Svelte/DOM/`localStorage` leakage.
- [ ] At least two distinct, deterministic AI profiles behave differently on the same board state.
- [ ] Legacy v1 `localStorage` saves migrate losslessly into v2 (all seats default to Human) without crashing.
- [ ] Mid-turn reset / New Game cleanly cancels pending AI timers with zero console/page errors.
- [ ] Mixed Human/AI and All-AI matches complete cleanly to elimination in deterministic simulations.
