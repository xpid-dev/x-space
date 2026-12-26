# RFC Review — Milestone 4: Persistence, Polish & Audio (skeptical)

Read-only review; no source was modified.

## Blocking Concerns

1. **File-loc ceiling (474 hard / 450 soft) — RFC plans to blow past it.**
   - `src/lib/engine/economy.ts` is **460 lines now** (`wc -l`); the planned `rentTable(state,index)` helper pushes it past the 474 hard ceiling set in `.harness/ratchet-baseline.json`. Put `rentTable` in a new `src/lib/engine/rent-table.ts` instead.
   - `src/lib/components/board/board.svelte` is **463 lines now**; adding inspector click wiring would also exceed the ceiling. Split it (e.g. extract tile-click/inspector-open state into a small composable/component) or shrink it before the feature lands.
   - `src/lib/stores/game.svelte.ts` (321 lines) + `#commit`/`persist`/`resumeFromSave`/`pendingSave` (~100 lines) risks the same; budget it now.

2. **Landing-flow logic is being duplicated, not reused.** The sim re-implements "buy if unowned+affordable; upgrade; rent or bankruptcy → liquidation path" instead of calling the same pure decision logic the store uses (`settleLanding` in `src/lib/stores/game.svelte.ts` — hostile-takeover gate, `upgradeAvailability`, rent, `payRent`). This violates the single-source-of-truth rule (ENGINEERING.md §1) and will silently drift (e.g. the hostile-takeover/Quick Start interplay, upgrade-vs-starbase auto logic). Extract the shared landing policy into a pure engine module the store and sim both call, or assert equivalence in a test.

3. **URL-seed seam vs. save on reload is unspecified — will produce a real inconsistency.** `setSeedFromUrl` (`game.svelte.ts:78`) sets `seed` / `#startingCredits` from `?seed=`/`?credits=` at mount. The RFC never defines precedence on reload: does the save payload win? Does `resumeFromSave` overwrite `this.seed` and `#startingCredits` (left stale from the URL)? Critically, `?credits=` must NOT re-apply to a resumed match — and `this.seed` must be re-derived from the save or the seed badge lies. Pin the behavior down before implementing.

4. **Invalid state representable on match end.** The `#commit` list persists `winnerIndex` set; the save of a finished match survives reload and the resume prompt offers "Resume" for a match that is already over (board will just re-show Victory). Define and implement: clear the save on winner (or when Victory closes) — or document the linger explicitly.

## Advisory Notes

- **Sim policy is looser than the real loop** (no exact liquidation order, no fuel-escape timing, no `useEscapeThrusters`). Fine for balance, but document the exact per-step policy in the sim (e.g. "if trapped and affordable: `payBlackHoleFuel`; settle buy/upgrade; rent → liquidate via sell/mortgage in a documented order; else `declareBankruptcy`") so the sim's numbers are interpretable. The diagnostic 400-round guard is correctly NOT a game rule — keep it test-only and assert **zero stalls** (record mean rounds, but do not make that the gate).
- **Inspector content contract is undefined for non-buyable spaces.** The RFC only specifies rent table + upgrade cost + owner (properties). Galaxies (rent tiers, buy price, no outposts), corners (Earth grant / wormhole warp / Black Hole fuel cost), and card spaces need explicit minimal content, or the inspector is half-blank on 1/3 of the board. Also preserve tile DOM structure: architecture tests read `space-tile.svelte`/`board.css` source, and the mobile/corner-tile floors assert classes and ARIA labels — verify click-to-inspect (role/`<button>` semantics) does not break REV-1..4.
- **Validation gaps in `loadSave`** (RFC lists state fields only): `playerColors`/`playerIcons` are persisted and rendered — validate length 2–4/strings or drop them. `logSeq >= log.length+1` is a weak bound (log is capped at 12, so it is trivially true); also verify log ids are unique/monotone and ownership keys/outposts 0–3 as stated.
- **Persist on every call is wasteful** — `#commit` should skip `localStorage` writes when the transition was a no-op (`next === current`), otherwise every rejected no-op (e.g. failed buy) rewrites the payload.
- **`seededRng` contract for sub-streams is ambiguous**: how does the store construct the three sub-streams (`dice`/`cards`/`quickStart`) — explicit `seededRng(derivedSeed)` per stream — and what does `restore(a)` do with negative `a` (`mulberry32` sets `a = (a + ...)|0`; coerce with `>>> 0`)? Pin both down in the interface, and note quickStart state is trivial to persist (finish before first roll or ignore after start).
- **Crypto-unavailable fallback**: with "all matches seed", `startGame` can no longer fall back to `randomRng()` for live play without deciding what to do when `crypto.getRandomValues` is missing (the engine's `randomRng()` throws). Decide and document (non-crypto seed fallback vs. clear error).
- **Where `loadSave` runs** (onMount in `+page.svelte`, not at module import) and the ordering vs `setSeedFromUrl` should be explicit; SSR/prerender must stay no-op (already stated, keep it test-visible).
- **E2E on resume**: assert `data-settled="true"` and settled observable state (not mid-animation) after Resume, not just the prompt's presence.
- Small nit: `seededRng`'s `getState()`/`restore(a)` needs the same test treatment as the round-trip (`save.test.ts` should cover exact continuation, not just state identity).
