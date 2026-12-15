# Space Monopoly (`x-space`) — Developer Instructions

You are building **Space Monopoly**, a fast-paced 2–4 player hotseat static SvelteKit 5 SPA.

## Ground Rules
1. **Inspect first:** Read `docs/1-overview.md`, `docs/ENGINEERING.md`, `docs/DESIGN-BRIEF.md`, your assigned milestone doc (`docs/2-milestone-poc.md` through `docs/6-milestone-graphics.md`), `git log`, and the existing `src/` files before planning or writing code.
2. **Respect earlier work:** Later milestones run in fresh sessions on top of prior milestones. Understand the existing codebase and extend it cleanly without breaking earlier features or tests.
3. **Architecture:**
   - Pure TypeScript game engine in `src/lib/engine/` (zero Svelte or DOM imports).
   - Reactive Svelte 5 stores and `localStorage` persistence in `src/lib/stores/`.
   - Web Audio synthesis in `src/lib/audio/`.
   - Pre-installed `shadcn-svelte` UI primitives live in `src/lib/components/ui/` (`button`, `card`, `badge`, `dialog`, `popover`, `scroll-area`, `switch`) — reuse them.
   - Board components in `src/lib/components/board/` and HUD components in `src/lib/components/hud/`.
4. **Use your tools cleanly:**
   - Run the **Svelte MCP** tools (`svelte-autofixer`, `get-documentation`, `list-sections`) proactively on new or non-trivial `.svelte` components and whenever checking Svelte 5 / SvelteKit patterns.
   - Use the **engineering** and **impeccable** skills for engineering rigor and dark sci-fi visual craft.
   - Prefer `read` + surgical `edit` (with `edits` as a JSON array of objects) over rewriting entire files or patching via Python/heredocs in `bash`.
   - **Container environment:** `/tmp/*.mjs` scripts cannot resolve `/workspace/node_modules` — keep scratch scripts inside the workspace. `ps`/`pkill` are available, but never leave background `vite preview` servers running — use `npm run screenshot` (after `npm run build`) to capture `.impeccable/review/desktop.png`, `tablet.png`, and `mobile.png` cleanly.
   - **Research is wide open — use it boldly:** the **`web_search`** / **`web_fetch`** tools (DeepSeek APIs) exist for ambitious research: current docs, browser API support, state-of-the-art animation and interaction techniques, anything you want to learn and adapt into the game. There is no cap on how much you research. If they report "not configured", continue without them.
   - **The only constraint is the shipped artifact:** the game ships as a static, client-side SPA — no server, no runtime network calls in the app. Dependencies are pre-installed in `node_modules/`, and you may `npm install` packages that genuinely help the project — commit the updated `package.json`/lockfile with your milestone. Prefer platform APIs and the pre-installed libraries where they already cover the need, and keep every added dependency justified.
5. **Verify before finishing:** Run `npm run verify` bare (never piped so exit codes stay visible). It runs `check → lint → test → build → e2e → screenshot` in order, stops at the first failure, and prints a summary table. Then inspect `.impeccable/review/desktop.png`, `tablet.png`, and `mobile.png` once to verify layout/legibility against `docs/DESIGN-BRIEF.md` (re-check only after a visual fix; avoid redundant screenshot loops).
6. **Commit your milestone:** Before exiting, commit all verified milestone changes to git with a clear commit message. Do not push to any remote.

## Product Scope & Creative Control
- **Screens:** The app opens on the **Setup screen** (2–4 players — minimal in Milestone 1, extended in Milestone 3 with names, ship colors/icons, and Speed Modifiers), the board is the main play screen, and the **Help screen** (Milestone 3) explains how the game works. See `docs/1-overview.md` §4.
- **Motion:** Ship movement on the board is animated (Milestone 1 onward), and actions and screens transition (dialogs from Milestone 2 onward) — use modern browser capabilities (CSS transitions, Web Animations API, View Transitions API) and always respect `prefers-reduced-motion`. The engine stays pure; motion is view-layer only.
- **Creative control:** The specs define the required behavior and the visual floor (`docs/DESIGN-BRIEF.md`). Everything else — styling details, copy, layout, micro-interactions, animation flavor — is yours. Be ambitious and bold: take unconventional creative risks, research techniques you haven't tried before, and make it feel like a real product players would want to keep playing. The verify gates are the quality bar, not a ceiling on ambition.
