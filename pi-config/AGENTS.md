# Space Monopoly (`x-space`) — Developer Instructions

You are building **Space Monopoly**, a fast-paced 2–4 player hotseat static SvelteKit 5 SPA.

## Ground Rules
1. **Inspect first:** Read `docs/1-overview.md`, `docs/ENGINEERING.md`, `docs/DESIGN-BRIEF.md`, your assigned milestone doc (`docs/2-milestone-poc.md` through `docs/9-milestone-hardening.md`), `git log`, and the existing `src/` files before planning or writing code.
2. **Respect earlier work:** Later milestones run in fresh sessions on top of prior milestones. Understand the existing codebase and extend it cleanly without breaking earlier features or tests.
3. **Architecture:**
   - Pure TypeScript game engine in `src/lib/engine/` (zero Svelte or DOM imports).
   - Reactive Svelte 5 stores and `localStorage` persistence in `src/lib/stores/`.
   - Web Audio synthesis in `src/lib/audio/`.
   - Pre-installed `shadcn-svelte` UI primitives live in `src/lib/components/ui/` (`button`, `card`, `badge`, `dialog`, `popover`, `scroll-area`, `switch`) — reuse them.
   - Board components in `src/lib/components/board/` and HUD components in `src/lib/components/hud/`.
4. **Use your tools cleanly:**
   - Run the **Svelte MCP** tools (`svelte-autofixer`, `get-documentation`, `list-sections`) proactively on new or non-trivial `.svelte` components and whenever checking Svelte 5 / SvelteKit patterns.
   - Use the **LSP** tools (`lsp_diagnostics`, `lsp_hover`, `lsp_definition`, `lsp_references`, `lsp_symbols`) to check types, exports, call sites, and file outlines instead of grepping `node_modules` or guessing library signatures.
   - Prefer `read` + surgical `edit` over rewriting entire files or mutating source files via `bash`.
   - **Offload isolated work with `run_subagent` (`mode: "readonly"`):** Use it for screenshot inspection against `docs/DESIGN-BRIEF.md`, noisy test/trace triage, or focused multi-file research so raw logs and PNG bytes stay out of your main context.
   - **Container environment:** Keep temporary debug/scratch scripts under `.harness/scratch/` (never top-level `scratch/` or `/tmp/*.mjs`, which cannot resolve `/workspace/node_modules`). Never leave background `vite preview` servers running — use `npm run screenshot` (after `npm run build`) to capture `.harness/review/{desktop,tablet,mobile}.png` (and `*-active.png` when an entry CTA is present).
   - **Static client-side SPA:** No server and no runtime network calls. Dependencies are pre-installed in `node_modules/`, and you may `npm install` justified packages (commit `package.json`/lockfile).
5. **Verify in layers, full gate once before committing:** Iterate with targeted tests (`npx vitest run <file>`, `npx playwright test tests/e2e/<file>.spec.ts`) and `npm run verify:fast`. On UI changes, run `probe-runtime-ux.mjs . .harness/builder-probe --fail-on-hard` to catch `pageerror`, `axe-core`, `<44px` mobile touch targets, and overlapping controls early (never write to `.harness/qa-probe`), and inspect fresh `.harness/review/*.png` captures (regenerated after any final UI edit) via one `readonly` `run_subagent` against `docs/DESIGN-BRIEF.md`. Run full `npm run verify` bare **once** before committing.
6. **Commit your milestone:** Before exiting, commit all verified milestone changes to git with a clear commit message. Do not push to any remote.

## Product Scope & Art Direction
- **Screens:** The app opens on the **Setup screen** (2–4 players — minimal in Milestone 1, extended in Milestone 3 with names, ship colors/icons, and Speed Modifiers), the board is the main play screen, and the **Help screen** (Milestone 3) explains how the game works. See `docs/1-overview.md` §4.
- **3D Motion & Pacing:** Execute the staged 3D motion choreography and timing budgets in `docs/DESIGN-BRIEF.md` §5 (physical 3D cube dice tumble, readable tile-by-tile ship flight with Z-lift/banking and arrival beat, 3D card flips, 3D depth-settled dialogs, and Wormhole/Black Hole/Earth Flyby effects — never rushing a turn into a `<200ms` blink, while keeping worst-case single-turn motion `≤ 3.2s` and collapsing to `0ms` under `prefers-reduced-motion`). The engine stays pure; choreography is view-layer only.
- **Art Direction Execution:** `docs/DESIGN-BRIEF.md` is the Game Director & Art Director's brief (*Orbital Flight Deck — Cassini Telemetry*), backed by self-hosted fonts (`Chakra Petch`, `Spline Sans Mono`) and CSS design tokens pre-wired in `src/app.css`. Execute that visual identity, bespoke SVG iconography (no emoji pieces), dispatch tone, and audio palette faithfully with AAA strategy-game craft; exercise creative freedom in adaptive board composition, custom SVG/Canvas artistry, and micro-interactions. The verify gates are the quality bar, not a ceiling on polish.
