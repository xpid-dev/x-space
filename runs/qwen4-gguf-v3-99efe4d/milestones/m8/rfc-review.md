# RFC Review — Milestone 8 (Hardening & Polish)

Overall the RFC is well-grounded: current tree passes `check-ratchet check`, `check-test-determinism`, and `check-arch-boundaries` (all exit 0), the save-migration invariants it lists match `persistence.ts` (`data.v !== SAVE_VERSION` → null at line 341; legacy chain + boot normalization in `loadSave`), and the defects.json count (9) is correct. Two blocking issues and a few advisories below.

## Blocking Concerns

1. **Internal contradiction: "app.css stays frozen (815-line rule)" vs "pull max-file-loc well below the 815 baseline."** The 815 ratchet baseline *is* `src/app.css` (815 loc — the current worst file; `economy.test.ts` at 769 is second). The `max-file-loc` metric includes all of `src/**` (only `ui/` excluded, no test exclusion). With app.css frozen, the metric can never drop below 815, and the milestone doc's "drive every ratchet metric to 0" plus the `softFloor: 450` both imply app.css must be split. The RFC must resolve this explicitly: either (a) permit a careful app.css split into per-concern/milestone css files (behavior-neutral, verify with screenshots + defects greps), or (b) state plainly that `max-file-loc` stays at 815 and the other three metrics are the ratchet targets. Do not leave the Builder to guess — the two stated goals are mutually exclusive.

2. **New E2E/unit test files are subject to the test-determinism gate.** `harness-policy.json` `tests.forbidden` bans `setTimeout(`, `setInterval(`, `sleep(`, and `waitForTimeout(` across `tests/**` and `src/**/*.test.ts`. The proposed `hardening.spec.ts` ("rapid toggles / mid-AI-turn unmount / assert stable invariants") and any new `stress.test.ts` must use settled-state assertions or existing poll helpers (`support.ts` patterns), never wall-clock waits. Also note test files count toward `max-file-loc` — a 100+ match stress suite must be a parameterized seed loop, not inline data, to stay under the ceiling.

## Advisory Notes

1. **game.svelte.ts decomposition is optional and risky relative to its reward.** At 752 loc it violates no gate (allowed = max(baseline 815, softFloor 450) = 815). Svelte 5 runes (`$state`/`$derived`) only work in `.svelte.ts` modules, so extracted "per-concern helper files" must be pure functions or factory modules (the `negotiation.svelte.ts` `createNegotiation` pattern), must not import back into `game.svelte.ts` (cycle risk), and must not change `test-seam.ts` behavior (142 E2E specs depend on it). Recommend decomposing only where a clear seam exists; do not refactor for its own sake.

2. **Reuse the existing rAF instrumentation before adding a seam.** `animation-stats.ts` already exposes `rafLive`/`rafStarts === rafCancels` through the test seam, and `ai-controller.svelte.ts` uses an injectable `schedule`/`cancel` pair with a single owned handle — timer-leak proof is better done as a unit test with a fake scheduler than a new browser-side counter probe. Keep the seam additive either way, as the RFC says.

3. **Migration coverage is mostly already green.** `persistence.test.ts` already covers corrupt/truncated/foreign-version payloads and v1/v2 fixtures; only a future-version fixture is genuinely new (`tests/fixtures/` has v1/v2 only). Frame this as "extend the matrix," not "build recovery."

4. **AudioContext**: `sfx.ts` lazily creates one module-level context and never closes it — that is the intended design (reuse, not per-voice close). The teardown audit should assert *no additional* contexts are created across resets, not that one is closed.

5. **Do not rename any test matched by a defects.json `-g` grep** — the RFC correctly flags this; keep it as a hard rule when touching `responsive-layout.spec.ts` during the a11y sweep.