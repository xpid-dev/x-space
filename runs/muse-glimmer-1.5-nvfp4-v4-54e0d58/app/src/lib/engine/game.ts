import { startAuction } from "./auction";
import { BOARD, FUEL_ESCAPE_COST, getSpace, STARTING_CREDITS } from "./board";
import { createDecks, shuffle } from "./cards";
import { netWorth, nextUpgrade, turnLimitWinner, upgradeCost } from "./economy";
import { appendLog, playerById, requirePending, rollDie, withPlayer } from "./helpers";
import { resolveLanding } from "./landing";
import { moveByDice } from "./moves";
import {
	DEFAULT_MODIFIERS,
	DEFAULT_PLAYERS,
	type PlayerConfig,
	validatePlayerConfigs,
} from "./players";
import type {
	GameState,
	Ownership,
	PendingAction,
	Player,
	PlayerId,
	SpeedModifiers,
} from "./types";

export { auctionBid, auctionDropOut } from "./auction";
export { dismissCard, payBlackHoleEscape, useEscapeThrusters } from "./escapes";
export { declareBankruptcy, mortgageProperty, sellUpgrade } from "./liquidation";
export { acceptTrade, declineTrade, proposeTrade } from "./trading";

export type PlayerCount = 2 | 3 | 4;

export interface CreateGameOptions {
	players?: PlayerConfig[];
	modifiers?: Partial<SpeedModifiers>;
	/** Deck shuffle + Quick Start sampling RNG only — never used for dice. */
	rng?: () => number;
}

export const TURN_LIMIT_ROUNDS = 20;

export function createGame(playerCount: PlayerCount, options: CreateGameOptions = {}): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new Error(`Player count must be 2, 3, or 4 (got ${playerCount})`);
	}
	const rng = options.rng ?? Math.random;
	const configs = validatePlayerConfigs(
		options.players ?? DEFAULT_PLAYERS.slice(0, playerCount),
		playerCount,
	);
	const players: Player[] = configs.map((def, i) => ({
		id: i as PlayerId,
		name: def.name,
		color: def.color,
		icon: def.icon,
		controller: def.controller ?? "human",
		aiProfile: def.controller === "ai" ? (def.aiProfile ?? "conservative") : null,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
		bankrupt: false,
	}));
	const modifiers: SpeedModifiers = { ...DEFAULT_MODIFIERS, ...options.modifiers };
	const state: GameState = {
		players,
		currentPlayerIndex: 0,
		lastRoll: null,
		hasRolled: false,
		decks: createDecks(rng),
		modifiers,
		round: 1,
		heldCards: {},
		ownership: {},
		pendingAction: null,
		pendingTrade: null,
		winnerId: null,
		log: [],
		logSeq: 0,
	};
	return modifiers.quickStart ? quickStartDeal(state, rng) : state;
}

/** Quick Start: free 2 random unowned properties per player, sampled without replacement. */
function quickStartDeal(state: GameState, rng: () => number): GameState {
	const properties = shuffle(
		BOARD.filter((s) => s.kind === "property").map((s) => s.index),
		rng,
	);
	let next = state;
	for (const player of state.players) {
		const dealt = properties.slice(player.id * 2, player.id * 2 + 2);
		if (dealt.length !== 2) {
			throw new Error("Quick Start ran out of properties");
		}
		for (const index of dealt) {
			const space = getSpace(index);
			next = {
				...next,
				ownership: {
					...next.ownership,
					[index]: { ownerId: player.id, outposts: 0, starbase: false, mortgaged: false },
				},
			};
			next = appendLog(
				next,
				player.id,
				"buy",
				`${player.name} was dealt ${space.name} free by Quick Start`,
			);
		}
	}
	return next;
}

export function rollDiceAndMove(
	state: GameState,
	rng: () => number = Math.random,
	deckRng: () => number = Math.random,
): GameState {
	if (state.winnerId !== null) throw new Error("Game is over");
	if (state.pendingAction) throw new Error("Resolve the pending action first");
	if (state.pendingTrade) throw new Error("Resolve the pending trade first");
	if (state.hasRolled) {
		throw new Error("Dice already rolled for this turn; call endTurn first");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No current player");
	if (player.bankrupt) throw new Error("Current player is bankrupt");

	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	const roll = d1 + d2;
	const doubles = d1 === d2;
	let next: Player;

	if (player.inBlackHole) {
		if (doubles) {
			next = moveByDice({ ...player, inBlackHole: false, blackHoleTurns: 0 }, roll);
		} else if (player.blackHoleTurns >= 2) {
			if (player.credits >= FUEL_ESCAPE_COST) {
				next = moveByDice(
					{
						...player,
						credits: player.credits - FUEL_ESCAPE_COST,
						inBlackHole: false,
						blackHoleTurns: 0,
					},
					roll,
				);
			} else {
				next = { ...player, blackHoleTurns: player.blackHoleTurns + 1 };
			}
		} else {
			next = { ...player, blackHoleTurns: player.blackHoleTurns + 1 };
		}
	} else {
		next = moveByDice(player, roll);
	}

	const updated = withPlayer(state, next);
	const rolled = { ...updated, lastRoll: [d1, d2] as [number, number], hasRolled: true };
	const space = getSpace(next.position);
	return resolveLanding(
		appendLog(
			rolled,
			next.id,
			"move",
			`${next.name} rolled ${d1}+${d2} and landed on ${space.name}`,
		),
		deckRng,
		true,
	);
}

export function buyProperty(state: GameState): GameState {
	const pending = requirePending(state, "buy");
	const space = getSpace(pending.index);
	if (space.kind !== "property" && space.kind !== "galaxy") throw new Error("Not purchasable");
	if (state.ownership[pending.index]) throw new Error("Property is already owned");
	const buyer = playerById(state, pending.playerId);
	if (buyer.credits < space.price) throw new Error("Insufficient credits to buy");
	const ownership: Ownership = {
		ownerId: buyer.id,
		outposts: 0,
		starbase: false,
		mortgaged: false,
	};
	let next = withPlayer(state, { ...buyer, credits: buyer.credits - space.price });
	next = {
		...next,
		ownership: { ...next.ownership, [pending.index]: ownership },
		pendingAction: null,
	};
	return appendLog(
		next,
		buyer.id,
		"buy",
		`${buyer.name} bought ${space.name} for ${space.price} CR`,
	);
}

/** Passing opens an Orbital Auction among the other solvent players;
 *  with no eligible bidder the pending action clears and the space stays
 *  unowned. Delegates to auction.ts so every caller inherits auctions. */
export function passProperty(state: GameState): GameState {
	const pending = requirePending(state, "buy");
	const player = playerById(state, pending.playerId);
	const space = getSpace(pending.index);
	const passed = appendLog(
		{ ...state },
		player.id,
		"pass",
		`${player.name} passed on ${space.name}`,
	);
	return startAuction(passed, pending);
}

export function buildUpgrade(state: GameState): GameState {
	const pending = requirePending(state, "upgrade");
	const space = getSpace(pending.index);
	if (space.kind !== "property") throw new Error("Upgrades apply to properties only");
	const ownership = state.ownership[pending.index];
	if (!ownership || ownership.ownerId !== pending.playerId)
		throw new Error("Property not owned by player");
	const nextTier = nextUpgrade(state, space, ownership);
	if (nextTier === null) throw new Error("No upgrade available on this property");
	const builder = playerById(state, pending.playerId);
	const cost = upgradeCost(space);
	if (builder.credits < cost) throw new Error("Insufficient credits to build");
	const updated: Ownership =
		nextTier === "starbase"
			? { ...ownership, starbase: true }
			: { ...ownership, outposts: (ownership.outposts + 1) as Ownership["outposts"] };
	let next = withPlayer(state, { ...builder, credits: builder.credits - cost });
	next = {
		...next,
		ownership: { ...next.ownership, [pending.index]: updated },
		pendingAction: null,
	};
	const label = nextTier === "starbase" ? "Starbase" : `Outpost ${updated.outposts}`;
	return appendLog(
		next,
		builder.id,
		"upgrade",
		`${builder.name} built ${label} on ${space.name} for ${cost} CR`,
	);
}

export function skipUpgrade(state: GameState): GameState {
	const pending = requirePending(state, "upgrade");
	const player = playerById(state, pending.playerId);
	const space = getSpace(pending.index);
	return appendLog(
		{ ...state, pendingAction: null },
		player.id,
		"pass",
		`${player.name} skipped an upgrade on ${space.name}`,
	);
}

/** Hostile Takeover: buy an opponent's un-upgraded property for 2× price. */
export function buyTakeover(state: GameState): GameState {
	const pending = requirePending(state, "takeover");
	const space = getSpace(pending.index);
	if (space.kind !== "property") throw new Error("Takeover applies to properties only");
	const buyer = playerById(state, pending.playerId);
	if (buyer.credits < pending.amount) throw new Error("Insufficient credits for takeover");
	const seller = playerById(state, pending.creditorId);
	let next = withPlayer(state, { ...buyer, credits: buyer.credits - pending.amount });
	next = withPlayer(next, { ...seller, credits: seller.credits + pending.amount });
	next = {
		...next,
		ownership: {
			...next.ownership,
			[pending.index]: { ownerId: buyer.id, outposts: 0, starbase: false, mortgaged: false },
		},
		pendingAction: null,
	};
	return appendLog(
		next,
		buyer.id,
		"takeover",
		`${buyer.name} took over ${space.name} from ${seller.name} for ${pending.amount} CR`,
	);
}

/** Passing a takeover means no rent either — the landing is simply conceded. */
export function passTakeover(state: GameState): GameState {
	const pending = requirePending(state, "takeover");
	const player = playerById(state, pending.playerId);
	const space = getSpace(pending.index);
	return appendLog(
		{ ...state, pendingAction: null },
		player.id,
		"takeover",
		`${player.name} passed on taking over ${space.name} — no rent owed`,
	);
}

export function endTurn(state: GameState): GameState {
	if (state.winnerId !== null) throw new Error("Game is over");
	if (state.pendingAction) throw new Error("Resolve the pending action first");
	if (state.pendingTrade) throw new Error("Resolve the pending trade first");
	const current = state.currentPlayerIndex;
	let idx = current;
	do {
		idx = (idx + 1) % state.players.length;
	} while (state.players[idx]?.bankrupt && idx !== current);
	// If every other player is bankrupt, winnerId would already be set; guard anyway.
	if (state.players[idx]?.bankrupt) return state;
	const wrapped = idx < current;
	let next: GameState = {
		...state,
		currentPlayerIndex: idx,
		lastRoll: null,
		hasRolled: false,
	};
	if (wrapped) {
		// Round always advances (it drives the documented rent escalation);
		// only the Turn Limit modifier turns a high round into a win.
		next = { ...next, round: state.round + 1 };
		if (state.modifiers.turnLimit && next.round > TURN_LIMIT_ROUNDS) {
			const winnerId = turnLimitWinner(next);
			if (winnerId !== null) {
				const winner = playerById(next, winnerId);
				next = appendLog(
					next,
					winner.id,
					"system",
					`${winner.name} wins the Turn Limit with net worth ${netWorth(next, winner.id)} CR`,
				);
				next = { ...next, winnerId };
			}
		}
	}
	return next;
}

export type { PendingAction };
