# RFC Review — Milestone 1 POC

The RFC is largely solid: engine purity, single-warp-resolution and double-payout traps are correctly identified, and the verification plan matches the gates. The concerns below are concrete gaps to resolve before or during implementation.

## Blocking Concerns

1. **Dice-injection seam placement & guard (RFC "Files" + Verification §3).** The arch gate `engine-purity` (harness-policy.json) forbids `window`/globals in `src/lib/engine/**` (non-test files). The `window.__spaceMonopoly.setDice` hook must live in the view layer (store or route component), not the engine. Also, "guarded to build" is backwards: E2E runs against the *production* preview (`vite preview` of `npm run build`), so the hook must exist in the production bundle — or be gated by a query param, which is equally sanctioned by `docs/ENGINEERING.md`. Type the hook via a global declaration; `: any`/`as any` are zero-tolerance (`ratchet.ts-escapes`, initialMax=0).

2. **Black Hole paid-escape path is underspecified.** No fuel cost is defined anywhere in the docs, and the RFC omits the HUD affordance for paying fuel — yet the E2E deliverable requires "trapped/released by the Black Hole" verification. Decide and document: (a) fuel cost value, (b) exact increment semantics of `blackHoleTurns` (entry=0; does the trapping roll count? — off-by-one risk on "auto-pay at turn 3" vs `blackHoleTurns>=3`), (c) whether a doubles-escape move landing back on 14 re-traps, (d) whether M1 ships the pay-fuel button or only doubles/auto-pay (pick one; E2E can verify doubles escape via injected dice, but the spec text says "may pay fuel credits").

3. **Corner identity vs. `SpaceKind` conflict.** Indices 0/7/14/21 are functionally corners, but the RFC's `SpaceKind` makes `"corner"` mutually exclusive with `"wormhole"`/`"blackhole"`, and 27 (The Moon, Home Orbit pair) is a property, not a corner. Pin the rule in `board.ts`: corners are *derived* (`index % 7 === 0`) or via an explicit flag — not by kind — otherwise the stated invariant "corners exactly 0/7/14/21" is unverifiable and later milestones (cards sending players to 14) will drift.

4. **Doubles on a normal turn is unaddressed.** The M1 spec is silent on whether doubles grant a re-roll outside the Black Hole. State the decision explicitly (recommend: no extra roll in M1) so the engine doesn't silently speculatively implement Monopoly doubles economy.

## Advisory Notes

- **Pick one dice seam.** Both an optional `roll` argument and a seeded `rng` in `GameState` is double machinery; `rollDiceAndMove(state, roll?)` alone satisfies determinism. Drop the seeded-rng field (speculative for later milestones).
- **"No double-pay on 0↔0 landing via warp" is unreachable** — warps only land on 7 or 21. Simpler invariant: exactly one +200 per move even when passing and landing on 0 coincide.
- **`isEliminated` stub:** fine as a data field, but add no UI/logic branches for it in M1 (economy/elimination is M4+).
- **deploy.yml details:** derive `BASE_PATH` from `${{ github.event.repository.name }}` rather than hardcoding `<repo>`; add `permissions: {pages: write, contents: read, id-token: write}` and a `concurrency` group for deploy-pages.
- **"tiles ≥44px" claim:** at 390×844 some adaptive layouts will force smaller tiles. Clarify that M1 tiles are non-interactive (no buying yet); the ≥44px rule (`docs/2-milestone-poc.md` §5, runtimeProbe `minTouchTargetPx`) applies to interactive controls (HUD buttons). Don't make all 28 tiles focusable buttons just to satisfy it.
- **Ratchet constraints:** zero TODO/FIXME/HACK/XXX markers and a ~450-line soft cap per file — keep the ring→side/slot mapping as a pure `layout.ts` function and keep animation logic out of `Board.svelte` to avoid monolithic components.
- **Process:** use `npm run screenshot` for captures and never leave `vite preview` running (policy `orphanProcessPatterns`); existing `smoke.spec.ts` only asserts body visibility, so the Setup-first change won't break it.
