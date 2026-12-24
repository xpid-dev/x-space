import {
	applyRent,
	buildUpgrade,
	buyProperty,
	acceptTakeover as engineAcceptTakeover,
	mortgageProperty,
	passProperty,
	sellUpgrade,
	settleDebt,
} from "$lib/engine/actions";
import { CARDS } from "$lib/engine/cards";
import { applyCardEffect, payFuel } from "$lib/engine/game";
import { deriveLandingPrompt, resolveLanding, resolveRoll } from "$lib/engine/turn";
import { BOARD_SIZE, FUEL_COST, type Player } from "$lib/engine/types";
import type { GameStore } from "$lib/stores/game.svelte";
import { describeRoll } from "$lib/stores/log";
import { openAuctionFor } from "$lib/stores/negotiation.svelte";

/**
 * Milestone 8 — the turn & economy verbs, kept out of `game.svelte.ts` against
 * the LOC ratchet (same pattern as `negotiation.svelte.ts`). Each verb is a
 * free function over the store's public seams: it reads reactive state, calls
 * the pure engine, then settles events/state/prompt/autosave through the
 * store. Import direction stays acyclic — `game.svelte.ts` imports these
 * functions, and this module imports only the `GameStore` *type* (erased at
 * compile time), never a runtime value from the store.
 *
 * Bodies are migrated verbatim from the old `GameStore` methods so behaviour
 * (guards, event ordering, SFX gating, log copy, autosave timing) is unchanged.
 */

/** Rolls for the active player, then resolves takeover / rent / card / prompts. */
export function rollTurn(game: GameStore): void {
	const state = game.state;
	if (!state || !game.canRoll) return;
	const idx = state.currentPlayerIndex;
	const before = state.players[idx];
	if (!before) return;

	// The landing sequencing lives in the pure engine (turn.ts) — the same
	// code path the headless balance simulation drives.
	const resolved = resolveRoll(state, {
		dice: game.seams.diceRng(),
		forcedCard: game.seams.nextForcedCard(),
	});
	const after = resolved.state;
	const mover = after.players[idx] as Player;
	const dice = resolved.dice;
	const landed = (before.position + dice[0] + dice[1]) % BOARD_SIZE;
	// REV-1 (M4 round 1): the grant is the move's Earth-passage award, measured
	// by resolveRoll BEFORE rent lands. Diffing credits here would record the
	// net (grant − rent) — wrong log line, and the credits SFX gate misfires
	// once rent exceeds the grant.
	const grant = resolved.grant;
	const warped = mover.position !== landed;
	game.lastMove = {
		playerId: mover.id,
		from: before.position,
		to: mover.position,
		warped,
		grant,
		nonce: (game.lastMove?.nonce ?? 0) + 1,
	};
	game.pushLog(describeRoll(before, mover, dice, grant, warped));

	// SFX pinned to observable store diffs: dice on every roll; step/warp by
	// whether the final position differs from the rolled landing; rumble on
	// trap; chime on the Mission Grant.
	game.playSfx("dice");
	if (mover.position !== before.position) game.playSfx(warped ? "warp" : "step");
	if (mover.inBlackHole && !before.inBlackHole) game.playSfx("blackhole");
	if (grant > 0) game.playSfx("credits");

	// Escape Thrusters auto-consumed at the Black Hole (dice path — the engine
	// carries no events here, so the store diffs the kept-card count).
	if (mover.keptCards.length < before.keptCards.length) {
		game.pushLog([`${mover.name}'s Escape Thrusters burn — the Black Hole lets the ship pass`]);
	}

	// A trapped turn 3 the player cannot fuel: the bill becomes a bank debt.
	if (after.debt !== null && after.debt.creditorId === null) {
		game.pushLog([
			`Short on fuel — owe the bank ${after.debt.amount} CR. Liquidate or go bankrupt.`,
		]);
	}

	game.pushEvents(resolved.events);
	game.prompt = resolved.prompt;
	game.state = after;
	game.persist();
}

/** Applies the drawn card's effect, then re-derives any post-move prompt. */
export function continueCardTurn(game: GameStore): void {
	const state = game.state;
	if (!state || game.prompt?.kind !== "card") return;
	const cardId = game.prompt.cardId;
	const idx = state.currentPlayerIndex;
	const before = state.players[idx];
	const result = applyCardEffect(state, cardId);
	game.prompt = null;
	const after = result.state;
	game.state = after;
	game.pushEvents(result.events);

	// SFX for card-driven movement: step/warp by landing vs final position,
	// rumble when a card flings the ship into the Event Horizon, chime on gains.
	if (before !== undefined) {
		const effect = CARDS[cardId]?.effect;
		if (effect !== undefined && (effect.kind === "move-to" || effect.kind === "move-by")) {
			const target = effect.kind === "move-to" ? effect.index : before.position + effect.steps;
			const landing = ((target % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
			const final = after.players[idx]?.position ?? before.position;
			if (final !== before.position) game.playSfx(final === landing ? "step" : "warp");
		}
		if (after.players[idx]?.inBlackHole === true && before.inBlackHole === false) {
			game.playSfx("blackhole");
		}
	}
	let gain = 0;
	for (const event of result.events) {
		if (event.kind === "card-effect") gain = event.amount;
	}
	if (gain > 0) game.playSfx("credits");

	if (after.phase !== "playing" || after.debt !== null) {
		if (after.debt !== null) {
			game.pushLog([
				`${game.nameOf(after.currentPlayerIndex)} cannot cover ${after.debt.amount} CR — liquidate or go bankrupt`,
			]);
		}
		game.persist();
		return;
	}

	// Post-card landing resolves exactly like a roll: takeover (rent
	// suppressed while pending), then rent, then buy/upgrade prompts.
	const resolved = resolveLanding(after);
	game.state = resolved.state;
	game.pushEvents(resolved.events);
	game.prompt = resolved.prompt;
	game.persist();
}

/** Hostile Takeover: buys the landed planet from its owner at 2× price. */
export function acceptTakeoverTurn(game: GameStore): void {
	const state = game.state;
	if (!state || game.prompt?.kind !== "takeover") return;
	const result = engineAcceptTakeover(state);
	if (result.events.length === 0) return;
	game.prompt = null;
	game.state = result.state;
	game.pushEvents(result.events);
	game.persist();
}

/** Hostile Takeover declined: rent (or debt) resolves as normal. */
export function declineTakeoverTurn(game: GameStore): void {
	const state = game.state;
	if (!state || game.prompt?.kind !== "takeover") return;
	game.prompt = null;
	const rent = applyRent(state);
	game.state = rent.state;
	game.pushEvents(rent.events);
	game.prompt = deriveLandingPrompt(rent.state);
	game.persist();
}

/** Manual fuel escape (only before rolling, and never while in debt). */
export function burnFuelTurn(game: GameStore): void {
	const state = game.state;
	if (!state || state.dice !== null || state.debt !== null) return;
	const after = payFuel(state);
	if (after === state) return;
	game.pushLog([`${game.nameOf(state.currentPlayerIndex)} burns ${FUEL_COST} CR fuel — escaped`]);
	game.state = after;
	game.persist();
}

/** Buys the prompted unowned property. */
export function buyTurn(game: GameStore): void {
	const state = game.state;
	if (!state || game.prompt?.kind !== "buy") return;
	const result = buyProperty(state);
	if (result.events.length === 0) return;
	game.pushEvents(result.events);
	game.prompt = null;
	game.state = result.state;
	game.persist();
}

/**
 * Declines the prompted unowned property. Milestone 7 requirement reversal:
 * the passed-on (or unaffordable) world goes to an Orbital Auction instead
 * of staying unowned — the engine cancels cleanly when fewer than two
 * solvent pilots can cover the opening bid.
 */
export function passTurn(game: GameStore): void {
	const state = game.state;
	if (!state || game.prompt?.kind !== "buy") return;
	const spaceIndex = game.prompt.spaceIndex;
	const result = passProperty(state);
	game.pushEvents(result.events);
	game.prompt = null;
	game.state = result.state;
	openAuctionFor(game, spaceIndex);
	game.persist();
}

/** Builds the next upgrade tier on the prompted owned property. */
export function buildUpgradeTurn(game: GameStore): void {
	const state = game.state;
	if (!state || game.prompt?.kind !== "upgrade") return;
	const result = buildUpgrade(state);
	if (result.events.length === 0) return;
	game.pushEvents(result.events);
	game.prompt = null;
	game.state = result.state;
	game.playSfx("outpost");
	game.persist();
}

/** Declines the upgrade prompt (no state change, no log line). */
export function skipUpgradeTurn(game: GameStore): void {
	if (game.prompt?.kind !== "upgrade") return;
	game.prompt = null;
	game.persist();
}

/** Liquidation: sells the top upgrade tier of one owned property. */
export function sellUpgradeTurn(game: GameStore, index: number): void {
	const state = game.state;
	if (!state || state.debt === null) return;
	const result = sellUpgrade(state, index);
	if (result.events.length === 0) return;
	game.pushEvents(result.events);
	game.state = result.state;
	game.persist();
}

/** Liquidation: mortgages one owned, upgrade-free property. */
export function mortgageTurn(game: GameStore, index: number): void {
	const state = game.state;
	if (!state || state.debt === null) return;
	const result = mortgageProperty(state, index);
	if (result.events.length === 0) return;
	game.pushEvents(result.events);
	game.state = result.state;
	game.persist();
}

/** Liquidation: pays the outstanding debt from current credits. */
export function settleTurn(game: GameStore): void {
	const state = game.state;
	if (!state || state.debt === null) return;
	const result = settleDebt(state);
	if (result.events.length === 0) return;
	game.pushEvents(result.events);
	game.state = result.state;
	game.persist();
}
