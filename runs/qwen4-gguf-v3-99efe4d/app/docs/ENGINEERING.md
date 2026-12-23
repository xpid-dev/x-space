# Engineering Standards

Concise engineering standards for building **Space Monopoly** as a static SvelteKit 5 Single Page Application (SPA).

---

## 1. Architecture & Boundaries
- **Headless Game Engine:** Keep all game rules, board definitions, card decks, and state transitions in pure TypeScript under `src/lib/engine/`. Zero Svelte or DOM imports in `src/lib/engine/`.
- **Single Source of Truth for Domain Rules:** Never duplicate domain calculations (pricing, formulas, multipliers) or shared failure/recovery state transitions in UI components or secondary modules. Always call the canonical engine helper so secondary triggers and UI copy stay consistent with core rules.
- **Two-Way-Door Decisions vs. Spec Integrity:** When a milestone leaves small details open (starting credits, rent curves, card flavor text, visual micro-interactions), pick a clean, documented default and move on. Never silently flip optional Speed Modifiers ON by default or add undocumented rule caps that contradict the spec.
- **Small Verified Increments:** Keep modules cohesive (~100–250 LOC where practical), verify (`npm run check` / `npm test`) after each module instead of authoring large blocks blind, and prefer surgical `edit` patches over rewriting entire files or patching via shell scripts.
- **Reactive UI Layer:** Keep Svelte 5 state wrappers and `localStorage` sync under `src/lib/stores/`, audio synthesis under `src/lib/audio/`, and UI components under `src/lib/components/`.
- **Motion Lives in the View Layer:** Engine transitions stay pure and synchronous — the UI animates toward already-settled state. Animate ship movement (Milestone 1 onward) and action/screen transitions (dialogs from Milestone 2 onward) with modern browser capabilities: CSS transitions/keyframes, the Web Animations API, and the View Transitions API. Respect `prefers-reduced-motion` everywhere with instant equivalents. E2E asserts settled observable state (coordinates, visibility), never mid-animation and never with blind sleeps.
- **Static SPA Only:** `@sveltejs/adapter-static` with `fallback: '404.html'` and `ssr = false` in `src/routes/+layout.ts`. No server routes, server secrets, or backend dependencies.
- **Svelte 5 Runes Idiomatically:** Use `$state`, `$derived`, `$props`, `$bindable` (only when needed), and snippets (`{@render ...}`). Do not use legacy Svelte 4 syntax (`export let`, `$:`, `createEventDispatcher`, `<slot>`). Use `$effect` only for external side effects (DOM listeners, `localStorage`, `<canvas>` loops, Web Audio) and always return a cleanup function.
- **Strict TypeScript:** Avoid `any` and unsafe casts. Model game states, space variants, and actions with discriminated unions and explicit types.

## 2. Dependencies, Research & Pre-Bundled UI Primitives
- Prefer the libraries already installed in `package.json` (`bits-ui`, `@lucide/svelte`, `tailwind-variants`, `clsx`, `tailwind-merge`, Tailwind CSS v4) and the pre-installed `shadcn-svelte` primitives under `src/lib/components/ui/`.
- **Research without limits, ship self-contained.** The harness provides **`web_search`** / **`web_fetch`** tools (DeepSeek Search & Fetch APIs) — use them as much as you need: current documentation, browser API support, state-of-the-art animation and interaction techniques, anything you want to research and adapt into the game. Nothing about your research process is restricted.
- The one rule about the build: the shipped game stays a **static, client-side SPA** — no server, no runtime network calls in the app. You may install npm packages that genuinely help the project — commit the updated `package.json`/lockfile with your milestone. Prefer the pre-installed libraries and platform APIs (CSS transitions, Web Animations API, View Transitions, Web Audio, canvas) where they already cover the need, and keep every added dependency justified: it must earn its place in the bundle.
- If the research tools report "not configured", continue without them.

## 3. Testing & TDD Discipline
- **Behavioral Unit Tests (Vitest):** Write fast, deterministic unit tests for every rule, state transition, edge case, and bug fix. Inject RNG/dice functions and clocks so tests never flake or sleep.
- **Test Contracts & Real Outcomes:** Assert observable state transitions, payouts, ownership, bankruptcy, card cycling, and speed-modifier rules — not brittle private implementation details. When a test or simulation reveals that the implementation misses a target requirement, fix the implementation rather than weakening assertions or loosening thresholds.
- **Explicit Timeouts & Fail-Fast Ceilings:** Timeouts serve two jobs that must not be conflated: *diagnosis* (which test, assertion, or state broke — only per-test ceilings provide this) and *progress assurance* (a stuck process must die — only process-level timeouts do). Keep per-test ceilings tight so failures point at the broken test: `5000ms` per Vitest test with a `bail: 5` fail-fast cap, `30000ms` per Playwright spec, `10000ms` per action, `5000ms` per assertion, `maxFailures: 5`. Harness gate backstops and the milestone timeout are last-resort hang-killers, never budgets — a gate killed by one means an infrastructure hang, not a slow test. Never widen a per-test timeout to make a slow suite pass; make the test faster. Never use blind `waitForTimeout` sleeps when web-first assertions (`expect(locator).toBeVisible()`) apply.
- **Browser E2E Tests (Playwright):** Verify primary UI flows against the **production static build** (`vite preview`) and assert zero uncaught `pageerror` or `console.error` events. The suite runs at both desktop (`1440×900`) and mobile (`390×844`, touch emulation) viewports — write viewport-agnostic tests (web-first assertions, no fixed pixel assumptions) so phone-sized windows exercise the same flows. For deterministic dice or state setup in E2E tests, inject RNG/test controls through a narrow typed seam (such as a small window test hook or query-param seed) — **never monkey-patch global `Math.random`**, which collides with Web Audio synthesis and UI libraries. For movement, animations, or interactive state changes, assert the actual observable change (such as updated coordinates, layout, or state), not only that a DOM container mounted.
- **No Trace Viewer in the Container:** `npx playwright show-trace` cannot open a viewer headlessly — on failure, read the error context, page snapshot, and failure screenshots Playwright prints to stdout instead.

## 4. Verification Pipeline (Run Bare — Never Pipe Exit Codes)
Before committing or finishing a milestone, run the full pipeline with one command, bare (never pipe through `tail` or `head` in a way that masks exit codes):

```bash
npm run verify    # check → lint → test → build → e2e → screenshot; stops at first failure
```

The gates it runs, in order:

```bash
npm run check      # svelte-kit sync && svelte-check
npm run lint       # biome check
npm test           # vitest unit suites
npm run build      # static production build + static/version.json
npm run test:e2e   # headless Playwright against built preview
npm run screenshot # desktop + tablet + mobile captures into .impeccable/review/
```

Never weaken assertions, skip failing tests, or fabricate passing results.

## 5. Resilience, Cleanup & Visual Craft
- **Persistence Safety:** Include an explicit schema version in `localStorage` payloads and gracefully reset corrupt or incompatible saves without crashing.
- **Resource Cleanup:** Cleanly cancel `requestAnimationFrame` loops, event listeners, and `visibilitychange` handlers on component unmount or mode switch. Respect `prefers-reduced-motion`.
- **Use Your Tools Proactively:**
  - Run the **Svelte MCP** `svelte-autofixer` on newly created or non-trivial `.svelte` components, and query `get-documentation` for Svelte 5 directives, runes, or SvelteKit APIs before finalizing a milestone instead of relying on memory.
  - Follow `docs/DESIGN-BRIEF.md` and the **Impeccable** skill for visual hierarchy, dark sci-fi craft, legibility, and responsive layout. Run `npm run screenshot` (after `npm run build`) once at the end of each UI milestone to inspect `.impeccable/review/desktop.png` (`1440×900`), `.impeccable/review/tablet.png` (`768×1024`), and `.impeccable/review/mobile.png` (`390×844`) — verify zero clipping, overlap, unstyled controls, or stale tile copy, and avoid redundant screenshot loops that bloat context. To capture a post-interaction state (an open dialog, a moved token) without writing an ad-hoc script, use `npm run screenshot -- --click <selector> --wait-for <selector>` (see `npm run screenshot -- --help`).
- **Clean Git Checkpoints:** Commit cohesive, verified units of work at milestone completion so the next milestone session can cleanly inspect `git log` and current source.
