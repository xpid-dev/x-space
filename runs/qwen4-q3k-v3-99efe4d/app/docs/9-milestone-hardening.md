# Milestone 8: Architectural Hardening, Refactor & Polish Sprint

**Goal:** Stabilize, refactor, and harden the complete 7-milestone codebase as if preparing for a real public `v1.0` launch. Drive technical debt, warnings, runtime rough edges, and test gaps down to zero — without regressing any prior feature.

---

## Deliverables

### 1. Structural Debt Paydown & Zero-Tolerance Hygiene
* Audit the largest and most coupled modules across `src/lib/engine/`, `src/lib/stores/`, `src/lib/audio/`, and `src/lib/components/` and decompose oversized files into cohesive, readable units (keeping modules crisp and respecting all declared architectural boundaries).
* Eliminate duplicated domain formulas, stale comments, dead imports, and leftover unused helpers.
* Drive every tracked ratchet metric down to **0** (and lock the baseline):
  * `0` lint warnings (`npm run lint`)
  * `0` typecheck errors or warnings (`npm run check`)
  * `0` TypeScript escapes (`any`, `@ts-ignore`, `biome-ignore`) in production `src/`
  * `0` rot markers (`TODO`, `FIXME`, `HACK`, `XXX`) in `src/`
* Confirm `check-arch-boundaries.mjs .`, `check-test-determinism.mjs .`, and `check-ratchet.mjs check .` all exit `0`.

### 2. Accessibility, Mobile & Runtime Hardening
* Audit every screen and dialog — **Setup, Board, Buy, Upgrade, Card, Auction, Trade, Liquidation, Help, Property Inspector, Victory** — across desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`, touch):
  * Zero horizontal overflow, zero clipped text, zero overlapping controls.
  * Touch-friendly targets (`≥ 44×44px`) on interactive mobile controls.
  * Clean keyboard navigation, focus management inside modals/popovers, semantic ARIA labels, and legible contrast against dark surfaces.
* Verify clean resource teardown across rapid mode switches, New Game resets, and mid-turn/mid-AI-turn/mid-animation unmounts: zero orphaned `requestAnimationFrame` loops, timers, listeners, or leaked `AudioContext` instances.
* Verify `prefers-reduced-motion` disables heavy motion everywhere across all M1–M7 transitions.

### 3. Regression, Migration & Stress Verification
* Expand deterministic Vitest stress simulations to **100+ seeded matches** covering mixed Human/AI profiles, standard rules, Fast-Pace Modifiers, Orbital Auctions, and Asset Trading — proving zero crashes, zero negative/NaN balances, zero deadlocks, and deterministic replayability.
* Verify **corrupt, truncated, future-version, v1, v2, and v3** `localStorage` fixtures cleanly migrate or recover without throwing.
* Ensure **every entry in `defects.json`** (if populated from earlier milestones) stays permanently green.
* Expand Playwright E2E coverage to smoke-test critical flows on both desktop and mobile viewports with zero uncaught `pageerror` or `console.error` events.

---

## Acceptance Criteria (Definition of Done)
- [ ] All checks pass with **zero errors and zero warnings**: `check`, `lint`, `test`, `build`, `test:e2e`, `check-test-determinism.mjs`, `check-arch-boundaries.mjs`, and `check-ratchet.mjs`.
- [ ] Zero `any`, `@ts-ignore`, `biome-ignore`, or `TODO`/`FIXME`/`HACK`/`XXX` markers in production `src/`.
- [ ] 100+ deterministic stress matches complete cleanly with zero deadlocks or invariant violations.
- [ ] All screens and dialogs render cleanly at `1440×900`, `768×1024`, and `390×844` with zero overflow, clipping, or blocked controls.
- [ ] All `v1`/`v2`/`v3`/corrupt save fixtures migrate or recover cleanly.
