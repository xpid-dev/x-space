# M1 Handoff — Space Monopoly

## Architecture
- `src/lib/engine/` — pure TS, zero Svelte/DOM (arch gate enforces): `board.ts` (28-space ring, `SH` soft-hyphens in long names), `game.ts` (`createGame`, `rollDiceAndMove(state, injected?)`, `payFuelAndRelease`, `endTurn`), `types.ts`.
- `src/lib/stores/game.svelte.ts` — runes store: `screen` ("setup"|"board"), `game`, `phase`, `message`, `movement` (MovementEvent for animation); actions `startMatch/roll/finishTurn/payFuel/resetToSetup/setInjectedRoll`.
- `src/lib/stores/test-seam.ts` — `window.__spaceMonopoly.setDice/getState`, view-layer only, ships in prod build for E2E.
- `src/lib/components/` — `board/` (Board, Tile, layout.ts `ringToCell`, visuals.ts), `hud/` (HudPanel center|dock, Die), `setup/`. `src/routes/+page.svelte` switches screens.

## Invariants & gotchas
- Corner = `index % 7 === 0` (ring position), never kind. Wormhole 7→21 (no grant), 21→7 (+200, one grant max per move); Black Hole 14: fuel 100₡, auto-pay on 3rd trapped turn, doubles escape lands 16–26.
- `.tile` is `container-type: size` — its OWN padding/gap must never use cqw (resolves vs viewport → 43px padding bug); layout lives on `.tile-inner`. `.tile-slots` needs `align-self: stretch` (flex item collapses to 8px otherwise).
- Token positions derive from live `.tile-slots` rects (`Board.svelte` `slotCenter/tokenSize`) — never mirror geometry constants.
- Entrance animations must be opacity-only: transform on `.screen` desyncs composited tokens mid-flight (screenshot artifact).
- HUD: exactly one HudPanel in DOM (`landscape` matchMedia `(min-aspect-ratio: 1/1)`); CSS media query only handles `.board-frame` geometry.
- `payFuel()` has no phase guard (must work while trapped/awaitingRoll).

## Verification seams
- E2E: `tests/e2e/support.ts` (startMatch/injectDice/roll/endTurn/collectErrors); ids: `crew-{2|3|4}`, `launch-button`, `board`, `roll-button`, `end-turn-button`, `pay-fuel-button`, `token-{id}` (data-position/data-trapped), `hud-*`.
- Determinism gate forbids sleeps in tests — assert settled `data-position` + `hud-message` instead.
- Gate: `npm run verify` bare (never piped); `verify:fast` skips e2e/screenshots. Screenshots: `npm run screenshot [-- --click sel --wait-for sel --out dir]`.
- Ratchets: ts-escapes/rot-markers/lint-warnings all 0. `npx biome check --write` before committing.
- Never `npx vite preview` via bash `&` without killing the child (`npx` wrapper leaks); spawn `node node_modules/vite/bin/vite.js` directly and kill by PID.

## Next session (M2)
- Start: `docs/3-milestone-*.md` + git log `5845d36`. Add card decks (resolve Cosmic Anomaly / Subspace Transmission draws), property ownership/rent, turn flow hardening — engine stays pure; animation via `movement` event only.
