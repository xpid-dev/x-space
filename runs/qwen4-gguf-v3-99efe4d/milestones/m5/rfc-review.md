# RFC Review — Milestone 5 (Enhanced Graphics)

Overall the RFC is well-grounded: triggers exist in `MovementEvent` (`warpedTo`, `grant`, `trapped`), the mute-store/persistence pattern is proven, m5.css keeps app.css frozen, and pointer-interception QA-1/2/8 risks are called out. Concerns below.

## Blocking Concerns

1. **`getAnimationStats()` semantics are contradictory as written.** Invariants say "counter must read 0 after toggle-off and after `newGame`," but the E2E plan says "toggle enhanced→classic→enhanced and assert `getAnimationStats()` returns to 0" — after re-enhancing, the backdrop rAF is legitimately *running again*, so a live count can't be 0. Define the metric precisely before building: either (a) cumulative starts vs. cancels with an explicit leak formula (`starts − cancels ≤ activeBaseline`), or (b) live loop count with a documented baseline (1 when enhanced, 0 when classic/RM), and write the E2E assertions against that. Otherwise the Builder will ship an unsatisfiable or gamed test.

2. **"Default mode per capability" E2E is machine-dependent.** Headless Chromium exposes SwiftShader WebGL and CI `hardwareConcurrency` varies, so an assertion that boot defaults to `enhanced` (or `classic`) is flaky across runners. Keep the truth table in Vitest with the injected env (already planned); in E2E, only assert deterministic cases — `emulateMedia({ reducedMotion: "reduce" })` ⇒ classic + no backdrop, and persisted-pref-wins-across-reload. If a boot-default E2E is required, read the detected default through the test seam rather than hardcoding it.

3. **RM-forced-classic leaves the toggle's state model undefined.** Milestone spec says RM "defaults to Classic HUD" (default, not lock). The RFC says explicit override "stays classic" but doesn't specify: does the stored preference remember `enhanced` for when RM turns off? Does the toggle flip, snap back, or disable? A toggle that appears to do nothing reads as broken. Decide and specify: recommended — effective mode = classic under RM, user preference retained, toggle visibly disabled/annotated ("Reduced motion on"). This is also a unit-test case.

## Advisory Notes

- **Store shape:** mirroring `mute.svelte.ts`'s module-singleton is fine for production, but the RFC's own tests (env injection, RM force, reset between cases) need a resettable seam — a small factory or test-only resetter avoids `window` gymnastics.
- **Prefer DOM/WAAPI for EffectsLayer** (RFC leaves it "canvas/DOM"): a second rAF loop buys little for sparse, event-keyed effects and complicates the stats assertions in (1). One canvas (backdrop) + `animate()` elements is simpler and still hits 60 FPS.
- **Dialog z-50 trap:** handoff notes dialog overlays block HUD clicks — `graphics.spec.ts` must dismiss dialogs via `endTurn()`/`getDialog()` before touching the graphics toggle, exactly like the mute-toggle tests.
- **E2E mid-flight cancellation:** test-determinism policy forbids `setTimeout`/blind waits; "cancel in-flight WAAPI animation on toggle" needs a seam signal (e.g., animation-end promise or settled-state assertion), not a timed wait.
- Store placement in `src/lib/stores/` (vs. mute in `src/lib/audio/`) is defensible for graphics; just don't import the store from the engine (arch rule engine-purity covers this).
- `hardwareConcurrency < 4` is an arbitrary but reasonable heuristic — document the threshold rationale in a comment so future tuning is intentional.
