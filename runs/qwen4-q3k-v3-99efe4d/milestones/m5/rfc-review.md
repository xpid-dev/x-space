# RFC Review — Milestone 5 (Enhanced Graphics)

Overall the RFC is well-grounded: it respects the pure-engine boundary, reuses the
`StorageLike` seam and mute-flag pattern, keeps new CSS out of the 776-LOC ratchet
ceiling, and its teardown/nonce reasoning matches Token.svelte's existing contract.
Concerns below are concrete, not nitpicks.

## Blocking Concerns

1. **Grant can be 400, not just 200 — badge copy is wrong.** `moveShip`
   (src/lib/engine/game.ts:156-172) awards Earth-pass grant when `raw >= BOARD_SIZE`
   *and* adds another `EARTH_GRANT` on Wormhole Beta; `MoveRecord.grant` is documented
   as "0, 200, or 400" (game.svelte.ts:69). The RFC's "+200 CR badge" must render the
   actual `move.grant` value, or a Beta-warp flyby will display a lie (and the
   earth-grant-net-of-rent defect shows how badly grant copy drift has bitten before).

2. **Mid-animation mode toggle is an unhandled cancel path.** The RFC cancels
   in-flight step chains on a new `nonce`, but toggling Enhanced→Classic *mid-chain*
   produces no new nonce. If the chained WAAPI steps are promise-sequenced, a mode
   switch must cancel the chain and still run exactly one `game.endAnimation()` —
   otherwise `data-animating` wedges true and blocks the settled-state test seam.
   Add this to the teardown section explicitly.

3. **Node-environment safety of the graphics singleton.** `graphics.svelte.ts` will
   touch `matchMedia`, `navigator.hardwareConcurrency`, and a WebGL probe. Vitest runs
   in node (persistence.test.ts:203 confirms no browser globals), and the store is a
   module singleton. Initialization must be lazy/guarded (or fully stubbed in tests),
   or `graphics.test.ts` and any SSR-adjacent import will crash. State the strategy.

4. **E2E "sample token transform positions mid-animation" conflicts with the
   determinism policy.** harness-policy.json forbids `setTimeout`/`waitForTimeout` in
   test code and names "force outcomes, assert settled state" as the sync primitive.
   Mid-animation sampling is inherently racy. Prefer a deterministic seam (e.g., a
   per-step counter attribute on the token, or assert on settled state + the rAF
   stub) rather than timing-based sampling.

## Advisory Notes

- **WebGL probe leaks a context.** A probe `getContext("webgl")` should be released
  (`WEBGL_lose_context`) or done once and cached; also consider whether WebGL
  availability is a meaningful signal for a Canvas-2D backdrop — `hardwareConcurrency`
  + reduced-motion may suffice, making the probe simpler to test.
- **Warp moves should not tile-step.** Make explicit that `stepPath` is skipped (or
  no-op) when `move.warped` — the warp effect replaces stepping; otherwise a 7→21 warp
  would walk 14 tiles through the Black Hole.
- **Trapped re-fires:** with `to === 14 && inBlackHole`, the vortex re-triggers on
  every trapped roll (turns 1–2 don't move). Confirm that's intended flavor, and that
  thruster-escape landings on 14 (not trapped) correctly show no vortex.
- **`stepPath` max is 27 steps**, not 28 (from !== to on a 28-ring); trivial, but the
  test should pin the real bound.
- Token.svelte branching may push it toward the LOC ceiling; consider moving the
  enhanced step-sequencing into `motion.ts` as a pure planner so Token stays thin.