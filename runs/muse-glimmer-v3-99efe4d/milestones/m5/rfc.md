# RFC — Milestone 5: Optional Enhanced Graphics

## Goal & Non-Goals

**Goal:** Opt-in, seamless `Classic HUD` ↔ `Enhanced Visuals` mode: persisted preference with capability/reduced-motion-aware default; 2D `<canvas>` parallax starfield + nebula behind the board; enhanced tile-by-tile stepping with trail/glow; transient Warp/Black-Hole/Earth effects — all view-layer, mid-game toggle without state loss, zero leaked loops.

**Non-goals:** No engine, rules, pricing, deck, or save-envelope changes (save stays `v1`). No WebGL renderer (2D canvas only — see below). No new animation libraries. No graphics toggle on Setup/Help beyond the HUD control (single surface, single source of truth). No FPS instrumentation gate.

## Key Types & Contracts

`src/lib/view/graphics.ts` (pure, injectable probes — no Svelte/DOM imports beyond types):

```ts
export type GraphicsMode = "classic" | "enhanced";
export interface CapabilityReport { reducedMotion: boolean; hardwareConcurrency: number | undefined; canvas2d: boolean; }
export function decideDefaultMode(r: CapabilityReport): GraphicsMode; // reducedMotion || !canvas2d || (concurrency ?? 0) < 2 → "classic", else "enhanced"
export function loadGraphicsMode(storage, detected: GraphicsMode): GraphicsMode; // stored "classic"|"enhanced" wins unless reducedMotion; corrupt/absent → detected
export function saveGraphicsMode(storage, mode): void; // key "x-space:graphics:v1"; try/catch no-op
```

- **Hard gate:** effective mode is `$derived(reducedMotion ? "classic" : storedMode)` in `+page`. Reduced-motion overrides any stored preference and disables the toggle (never a hidden enhanced state). Existing `reducedMotion` listener in `+page` becomes the only motion source.
- **WebGL decision:** probe only `canvas.getContext("2d")`. The spec's "WebGL/Canvas support" is satisfied by Canvas availability; a WebGL renderer would add context-loss teardown for zero visual gain. A failed 2D probe ⇒ `classic`.
- **FX state (view-only, derived from settled `RollResult`):** `warpFx {from,to,seq}`, `flyby {amount,seq}` — transient, cleared by a single `setTimeout` owned/cleaned in `+page` (or derived in `Board` from `lastResult` + `seq`); `trail: Record<playerId, number[]>` appended in the existing `handleRoll` interval; Black-Hole vortex is **persistent** while `active.inBlackHole`, not transient.
- **Stepping contract unchanged:** engine settles first, `busy=true` through the interval (incl. warp tick), `settleLanding` only after. Enhanced only adds trail/glow/warp-flash classes; Classic keeps today's exact interval behavior. Warp = the final interval tick to `warpedTo` plus a flash class — no second animation phase that could desync `busy`/save.

## Files to Create / Modify

| File | Change |
|---|---|
| `src/lib/view/graphics.ts` + `.test.ts` | Types, decision matrix, persistence round-trip/corrupt handling. |
| `src/lib/view/starfield.ts` + `.test.ts` | Pure seeded star/nebula generation, parallax offsets, DPR/star-count caps. |
| `src/lib/components/board/SpaceBackdrop.svelte` | Canvas + `rAF` loop: `visibilitychange` pause/resume, `ResizeObserver`/resize, DPR ≤ 2, nebula pre-rendered to offscreen canvas on resize only. Mounted only when effective mode is `enhanced`. |
| `src/lib/components/hud/GraphicsToggle.svelte` | Segmented `Classic HUD` / `Enhanced Visuals` control (`aria-pressed`, `data-testid="graphics-mode"`, `data-mode`), not gated by `busy`/`blocked`. |
| `src/routes/+page.svelte` | Thin wiring only (~15 lines): `storedMode` state, load in `onMount`, pass `enhanced` + fx props, render `SpaceBackdrop` behind `Board`. **Must stay ≤ 450 LOC** (currently 443 — no logic growth here). |
| `src/lib/components/hud/CenterHud.svelte` | Render `GraphicsToggle` beside mute; accept `graphicsMode`/`onGraphicsMode`/`graphicsDisabled`. |
| `src/lib/components/board/Board.svelte` | Accept `enhanced`, `trail`, `warpFx`, `flyby`; forward to `SpaceTile`; root grid `bg` → translucent so backdrop shows through; `relative z-10` above backdrop. |
| `src/lib/components/board/SpaceTile.svelte` | Enhanced-only: trail glow on visited tiles, warp flash on `warpFx.from/to`, Black-Hole vortex overlay (space 14, persistent while trapped), Earth `+200 CR` flyby badge (`data-testid="earth-flyby-badge"`). Placement style stays on `PopoverTrigger`. |
| `src/app.css` | `.fx-*` keyframes (trail pulse, warp streak, vortex spin, flyby float); all neutralized under `@media (prefers-reduced-motion: reduce)`. |
| `tests/e2e/graphics.spec.ts` | New: see Verification. |
| `docs/1-overview.md` / `docs/DESIGN-BRIEF.md` | No edits (brief already covers the floor). HelpScreen: no copy change required. |

## Invariants & Edge Cases

- **Mid-game toggle:** mutates only view prefs + backdrop mount; never touches `game`, `displayPositions`, `busy`, pending dialogs, or the save `$effect`. Toggling mid-animation must not cancel the interval; toggling to Classic mid-FX clears fx state and lets `busy` settle normally.
- **Persistence isolation:** graphics key is separate from `x-space:save:v1`; New Match / discard / Resume / reload preserve it. Corrupt value ⇒ detected default, never a crash.
- **Teardown:** backdrop cleanup = `cancelAnimationFrame` + remove `visibilitychange`/`resize` + disconnect observer, idempotent on unmount and mode toggle. No global listeners left; no second loop on re-enable.
- **Prior defects pinned:** `!busy` save gate (REV-2), `PopoverTrigger` grid placement (REV-1-BOARD-GEOMETRY), document-flow Setup/Help, controlled dialogs, bankrupt-player guard. Engine untouched ⇒ no rent/warp/trap regressions possible.
- **Backdrop safety:** `pointer-events-none`, `aria-hidden`, behind all tiles; tiles keep opaque backgrounds so legibility floor is unchanged. Star count scales with area, capped (~220 desktop / fewer phone).

## Verification Plan

- **Vitest:** `graphics.test.ts` — decision matrix (reduced-motion wins over stored enhanced; low concurrency; no canvas; capable ⇒ enhanced), persistence round-trip, corrupt value ⇒ default. `starfield.test.ts` — seeded determinism, positions in bounds, parallax layer 0 drifts fastest, caps respected.
- **Playwright `tests/e2e/graphics.spec.ts`** (both projects, viewport-agnostic, zero `pageerror`/`console.error`): capable desktop default ⇒ `[data-testid="space-backdrop"]` canvas visible; toggle to Classic mid-game after a `?dice=` roll ⇒ position/credits/`data-owner` unchanged, canvas removed; toggle back ⇒ canvas returns. `emulateMedia({ reducedMotion: "reduce" })` ⇒ no canvas, toggle disabled, ship jumps instantly to settled space. FX: `?dice=3,4` ⇒ warp flash on 7/21; wrap-around recipe ⇒ `earth-flyby-badge` `+200 CR` visible; `?dice=6,6;1,1;1,1` ⇒ vortex present while trapped. Toggle twice + launch fresh match ⇒ no errors (leak proxy).
- **Gates:** `npm run verify:fast` while iterating; bare `npm run verify` once before commit; inspect `.impeccable/review/{desktop,tablet,mobile}.png` (backdrop visible in enhanced default, no tile/HUD overlap).
