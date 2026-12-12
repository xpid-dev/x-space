/**
 * Headless game engine — pure TypeScript, no Svelte or DOM imports.
 *
 * All state transitions take the current GameState and return a new one
 * (the input state is never mutated). Dice rolls are injectable via an RNG
 * so tests are deterministic.
 *
 * Milestone 2 economy:
 * - Buying properties/galaxies, on-landing upgrades (Outposts 1–3, Starbase 4).
 * - Automatic rent calculation & transfers (System Bonus 2× full color pair,
 *   Outpost/Starbase scaling, Galaxy scaling with total Galaxies owned).
 * - Liquidation (selling upgrades at 50%, mortgaging at 50%) and bankruptcy.
 *
 * Milestone 3 spaces twists:
 * - Cosmic Anomaly & Subspace Transmission decks (shuffled, non-repeating,
 *   discard/reshuffle) with full effect application on landing.
 * - Fast-Pace Modifiers: Quick Start, Turn Limit, Hostile Takeover.
 */
import {
	BOARD_SIZE,
	EARTH_INDEX,
	EARTH_PAYOUT,
	getSpace,
	SPACE_BY_INDEX,
	WORMHOLE_WARP,
} from "./board";
import {
	applyCardEffect,
	createDecks,
	discardCard,
	drawCard,
	ESCAPE_THRUSTERS_CARD_ID,
	getCardDef,
	shuffle,
} from "./cards";
import type {
	CardDecks,
	CardType,
	DiceRoll,
	GalaxySpace,
	GameState,
	LogEntry,
	PendingInteraction,
	Player,
	PlayerCount,
	PropertyOwnership,
	PropertySpace,
	Rng,
	Space,
	SpeedModifiers,
} from "./types";
import { isCard, isGalaxy, isProperty } from "./types";

export const FUEL_COST = 100;
export const STARTING_CREDITS = 1000;

/** Rotations of the active turn after auto-pay threshold (turn 3). */
export const BLACK_HOLE_AUTO_PAY_TURN = 3;

export const PLAYER_COLORS = ["#22d3ee", "#fb7185", "#a3e635", "#f97316"] as const;

/** Default ship icon keys (see src/lib/icons.ts for the full registry). */
export const PLAYER_ICONS = ["rocket", "satellite", "orbit", "ship"] as const;

/** Rounds played before the Turn Limit ends the match. */
export const TURN_LIMIT_ROUNDS = 20;

/** "Un-upgraded planet" takeover price is a multiple of the base price. */
export const HOSTILE_TAKEOVER_MULTIPLIER = 2;

/** Card def id for the keepable Black Hole escape card. */
export const ESCAPE_THRUSTERS_ID = ESCAPE_THRUSTERS_CARD_ID;

export interface PlayerSetup {
	name?: string;
	color?: string;
	icon?: string;
}

export interface CreateGameOptions {
	players?: PlayerSetup[];
	speedModifiers?: Partial<SpeedModifiers>;
	rng?: Rng;
}

export const DEFAULT_SPEED_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	// Fast-paced matches: an unlimited board can drift into unbounded play
	// (the grants and card faucets outpace rent), so the 20-round Turn Limit
	// is ON by default. Players can still disable it in setup.
	turnLimit: true,
	hostileTakeover: false,
};

/* ------------------------------------------------------------------ */
/* Economy constants (Milestone 2)                                     */
/* ------------------------------------------------------------------ */

/** Build cost per Outpost tier (1–3). */
export const OUTPOST_COSTS = [60, 100, 160] as const;
/** Build cost for the Starbase (tier 4). Requires a full color pair. */
export const STARBASE_COST = 250;
/** Fraction of an upgrade's cost refunded when it is sold back. */
export const UPGRADE_SELLBACK_RATE = 0.5;
/** Fraction of a space's price refunded when it is mortgaged. */
export const MORTGAGE_RATE = 0.5;

/** Build cost for a tier: 1–3 = Outposts, 4 = Starbase. */
export function upgradeCost(tier: number): number {
	if (tier < 1 || tier > 4) throw new Error(`Unknown upgrade tier: ${tier}`);
	if (tier <= 3) return OUTPOST_COSTS[tier - 1];
	return STARBASE_COST;
}

/** Credits returned when a tier is sold back (50% of its build cost). */
export function upgradeRefund(tier: number): number {
	return Math.floor(upgradeCost(tier) * UPGRADE_SELLBACK_RATE);
}

/** Credits refunded when a property or galaxy is mortgaged (50% of price). */
export function mortgageRefund(space: Space): number {
	if (!isProperty(space) && !isGalaxy(space)) return 0;
	return Math.floor(space.price * MORTGAGE_RATE);
}

/** Human label for an upgrade tier, e.g. "Outpost 2" or "Starbase". */
export function upgradeLabel(tier: number): string {
	if (tier >= 1 && tier <= 3) return `Outpost ${tier}`;
	if (tier === 4) return "Starbase";
	return `Tier ${tier}`;
}

export function createGame(playerCount: PlayerCount, options?: CreateGameOptions): GameState {
	if (playerCount < 2 || playerCount > 4) {
		throw new Error(`Unsupported player count: ${playerCount}`);
	}
	const rng = options?.rng ?? Math.random;
	const speedModifiers: SpeedModifiers = { ...DEFAULT_SPEED_MODIFIERS, ...options?.speedModifiers };
	const players: Player[] = Array.from({ length: playerCount }, (_, i) => {
		const setup = options?.players?.[i];
		const name = setup?.name?.trim() || `Player ${i + 1}`;
		return {
			id: i + 1,
			name,
			color: setup?.color ?? PLAYER_COLORS[i],
			icon: setup?.icon ?? PLAYER_ICONS[i % PLAYER_ICONS.length],
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			// Balanced toward each token: start at Earth, un-trapped.
			inBlackHole: false,
			blackHoleTurns: 0,
			keptCards: [],
			eliminated: false,
		};
	});

	const properties: Record<number, PropertyOwnership> = {};
	const logTexts: string[] = [`Game started — ${playerCount} players at Earth (GO).`];

	// Quick Start: deal 2 uniquely-distributed unowned properties per player.
	if (speedModifiers.quickStart) {
		const pool = shuffle(
			SPACE_BY_INDEX.filter(isProperty).map((s) => s.index),
			rng,
		);
		for (const player of players) {
			for (let dealt = 0; dealt < 2; dealt++) {
				const index = pool.pop();
				if (index === undefined) break;
				const space = getSpace(index);
				if (!isProperty(space)) continue;
				properties[index] = { ownerId: player.id, upgrades: 0, mortgaged: false };
				logTexts.push(`${player.name} quick-started with ${space.name}.`);
			}
		}
	}

	const decks = createDecks(rng);

	let logSeq = 1;
	const log: LogEntry[] = logTexts.map((text) => ({ id: logSeq++, text }));

	return {
		players,
		currentPlayerIndex: 0,
		turn: 1,
		lastRoll: null,
		log,
		logSeq,
		properties,
		pendingInteraction: null,
		decks,
		speedModifiers,
	};
}

export function getActivePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No active player found");
	return player;
}

export function getPlayersOnSpace(state: GameState, spaceIndex: number): Player[] {
	return state.players.filter((p) => !p.eliminated && p.position === spaceIndex);
}

/** The only non-eliminated player, or null while multiple remain. */
export function getWinner(state: GameState): Player | null {
	const active = state.players.filter((p) => !p.eliminated);
	if (active.length === 1) return active[0];
	return null;
}

/* ------------------------------------------------------------------ */
/* Turn Limit & net worth (Milestone 3)                                 */
/* ------------------------------------------------------------------ */

/** 1-based round counter: every player's turn counts as one turn. */
export function roundOf(state: GameState): number {
	const count = state.players.length;
	return Math.floor((state.turn - 1) / count) + 1;
}

/** Credits + property value (price + build cost of upgrades), unmortgaged spaces. */
export function propertyValue(state: GameState, playerId: number): number {
	let total = 0;
	for (const [keyStr, own] of Object.entries(state.properties)) {
		if (own.ownerId !== playerId) continue;
		if (own.mortgaged) continue; // mortgaged spaces pay out 50% — already in credits
		const space = getSpace(Number(keyStr));
		if (!isProperty(space) && !isGalaxy(space)) continue;
		total += space.price;
		for (let tier = 1; tier <= own.upgrades; tier++) total += upgradeCost(tier);
	}
	return total;
}

export function netWorth(state: GameState, playerId: number): number {
	const player = state.players.find((p) => p.id === playerId);
	if (!player) return 0;
	return player.credits + propertyValue(state, playerId);
}

export function isTurnLimitReached(state: GameState): boolean {
	return state.speedModifiers.turnLimit && roundOf(state) > TURN_LIMIT_ROUNDS;
}

export interface MatchResult {
	kind: "last-standing" | "net-worth";
	winner: Player;
}

/**
 * The match winner: the last surviving player, or — when the Turn Limit is
 * enabled and the round limit is beaten — the highest net worth. The match
 * is over as soon as one of these fires; ties settle to the earliest player.
 */
export function getMatchResult(state: GameState): MatchResult | null {
	const survivors = state.players.filter((p) => !p.eliminated);
	if (survivors.length === 0) return null;
	if (survivors.length === 1) return { kind: "last-standing", winner: survivors[0] };
	if (isTurnLimitReached(state)) {
		let best = survivors[0];
		let bestValue = netWorth(state, best.id);
		for (const p of survivors.slice(1)) {
			const value = netWorth(state, p.id);
			if (value > bestValue) {
				best = p;
				bestValue = value;
			}
		}
		return { kind: "net-worth", winner: best };
	}
	return null;
}

export function getMatchWinner(state: GameState): Player | null {
	return getMatchResult(state)?.winner ?? null;
}

/* ------------------------------------------------------------------ */
/* Ownership & rent                                                    */
/* ------------------------------------------------------------------ */

/** True when the owner controls both spaces in the space's color pair. */
export function fullColorPair(state: GameState, space: PropertySpace, ownerId: number): boolean {
	const partner = SPACE_BY_INDEX.find(
		(s) => isProperty(s) && s.groupId === space.groupId && s.index !== space.index,
	);
	if (!partner || !isProperty(partner)) return false;
	const mine = state.properties[space.index];
	const other = state.properties[partner.index];
	return (
		!!mine &&
		!!other &&
		mine.ownerId === ownerId &&
		other.ownerId === ownerId &&
		!mine.mortgaged &&
		!other.mortgaged
	);
}

/**
 * Rent owed by the tenant for a property space: rent tier × 2 when the
 * owner holds both spaces in the color pair. Mortgaged spaces collect 0.
 */
export function rentForProperty(state: GameState, space: PropertySpace, ownerId: number): number {
	const own = state.properties[space.index];
	if (!own || own.ownerId !== ownerId || own.mortgaged) return 0;
	const tier = Math.min(own.upgrades, 4);
	let rent = space.rentTiers[tier];
	if (fullColorPair(state, space, ownerId)) rent *= 2;
	return rent;
}

/** Total 50%-sellback value the owner can reclaim by selling all upgrades. */
export function totalUpgradeRefund(state: GameState, ownerId: number): number {
	let total = 0;
	for (const own of Object.values(state.properties)) {
		if (own.ownerId !== ownerId) continue;
		for (let tier = 1; tier <= own.upgrades; tier++) total += upgradeRefund(tier);
	}
	return total;
}

/** Number of Galaxies the owner holds (excluding mortgaged ones). */
export function galaxyCount(state: GameState, ownerId: number): number {
	return SPACE_BY_INDEX.filter((s) => {
		if (!isGalaxy(s)) return false;
		const own = state.properties[s.index];
		return !!own && own.ownerId === ownerId && !own.mortgaged;
	}).length;
}

/**
 * Galaxy rent: the owner's base rent × 2^(galaxies owned − 1).
 * 1 galaxy → 1×, 2 → 2×, 3 → 4×, 4 → 8×.
 */
export function rentForGalaxy(state: GameState, space: GalaxySpace, ownerId: number): number {
	const own = state.properties[space.index];
	if (!own || own.ownerId !== ownerId || own.mortgaged) return 0;
	const owned = galaxyCount(state, ownerId);
	return space.baseRent * 2 ** (owned - 1);
}

/** Next build tier is allowed (upgrades available, within limits). */
export function isBuildable(
	state: GameState,
	space: PropertySpace,
	own: PropertyOwnership,
): boolean {
	if (own.mortgaged) return false;
	if (own.upgrades >= 4) return false;
	const nextTier = own.upgrades + 1;
	// The Starbase requires the full color pair.
	if (nextTier === 4 && !fullColorPair(state, space, own.ownerId)) return false;
	return true;
}

/** Cost of the next build tier, or null when nothing can be built. */
export function buildCost(
	state: GameState,
	space: PropertySpace,
	own: PropertyOwnership,
): number | null {
	if (!isBuildable(state, space, own)) return null;
	return upgradeCost(own.upgrades + 1);
}

/* ------------------------------------------------------------------ */
/* Core transitions                                                    */
/* ------------------------------------------------------------------ */

export function rollDiceAndMove(state: GameState, rng: Rng = Math.random): GameState {
	if (state.pendingInteraction) return state;

	const idx = state.currentPlayerIndex;
	const rawPlayer = state.players[idx];
	if (!rawPlayer) throw new Error("No active player found");
	if (rawPlayer.eliminated) throw new Error("Cannot roll for an eliminated player");
	if (getMatchWinner(state)) return state;

	const players = state.players.map((p) => ({ ...p }));
	const player = players[idx];

	const d1 = Math.floor(rng() * 6) + 1;
	const d2 = Math.floor(rng() * 6) + 1;
	const roll: DiceRoll = { d1, d2 };
	const texts: string[] = [];

	if (player.inBlackHole) {
		player.blackHoleTurns += 1;
		if (d1 === d2) {
			// Rolling doubles frees the player and moves them.
			texts.push(`${player.name} rolled ${d1} + ${d2} (doubles!) and escaped the event horizon.`);
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			doMove(player, d1 + d2, texts);
		} else if (player.blackHoleTurns >= BLACK_HOLE_AUTO_PAY_TURN) {
			// Auto-pay fuel on the third trapped turn.
			const turn = player.blackHoleTurns;
			player.credits -= FUEL_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			texts.push(
				`${player.name} rolled ${d1} + ${d2} — trapped on turn ${turn}; auto-paid ${FUEL_COST} CR fuel.`,
			);
		} else {
			texts.push(
				`${player.name} rolled ${d1} + ${d2} — still trapped in the Black Hole (turn ${player.blackHoleTurns}).`,
			);
		}
	} else {
		texts.push(`${player.name} rolled ${d1} + ${d2} (${d1 + d2}).`);
		doMove(player, d1 + d2, texts);
	}

	const { pending, decks } = resolveLanding(state, players, idx, texts, rng);

	const { log, logSeq } = appendLog(state, texts);
	return {
		...state,
		players,
		decks,
		lastRoll: roll,
		log,
		logSeq,
		pendingInteraction: pending,
	};
}

/** Escape the Black Hole by paying fuel credits. */
export function payFuel(state: GameState): GameState {
	if (state.pendingInteraction) return state;
	if (getMatchWinner(state)) return state;

	const players = state.players.map((p) => ({ ...p }));
	const idx = state.currentPlayerIndex;
	const player = players[idx];
	if (!player?.inBlackHole) return state;

	player.credits -= FUEL_COST;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;

	const { log, logSeq } = appendLog(state, [
		`${player.name} paid ${FUEL_COST} CR fuel and escaped the Black Hole.`,
	]);
	return { ...state, players, log, logSeq };
}

export function endTurn(state: GameState): GameState {
	if (state.pendingInteraction) return state;
	if (getMatchWinner(state)) return state;
	if (state.players.length === 0) return state;

	// Advance to the next non-eliminated player.
	let next = state.currentPlayerIndex;
	let steps = 0;
	do {
		next = (next + 1) % state.players.length;
		steps += 1;
	} while (state.players[next].eliminated && steps <= state.players.length);

	if (steps > state.players.length || state.players[next].eliminated) return state;

	return {
		...state,
		currentPlayerIndex: next,
		turn: state.turn + 1,
	};
}

/* ------------------------------------------------------------------ */
/* Buying / upgrading (on-landing prompts)                             */
/* ------------------------------------------------------------------ */

/** Buy the pending unowned property/galaxy. No-op when not applicable. */
export function buyProperty(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "buy") return state;
	const space = getSpace(pending.spaceIndex);
	if (!isProperty(space) && !isGalaxy(space)) return state;
	if (state.properties[space.index]) return state;

	const idx = state.currentPlayerIndex;
	const player = state.players[idx];
	if (!player || player.eliminated || player.credits < space.price) return state;

	const players = state.players.map((p, i) =>
		i === idx ? { ...p, credits: p.credits - space.price } : { ...p },
	);
	const properties = {
		...state.properties,
		[space.index]: { ownerId: player.id, upgrades: 0, mortgaged: false },
	};
	const texts = [`${player.name} purchased ${space.name} for ${space.price} CR.`];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, properties, log, logSeq, pendingInteraction: null };
}

/** Pass on the pending unowned property/galaxy. */
export function passOnProperty(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "buy") return state;
	const space = getSpace(pending.spaceIndex);
	const player = getActivePlayer(state);
	const texts = [`${player.name} passed on ${space.name}.`];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, log, logSeq, pendingInteraction: null };
}

/** Build the next Outpost/Starbase on the pending owned property. */
export function buildUpgrade(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "upgrade") return state;
	const space = getSpace(pending.spaceIndex);
	if (!isProperty(space)) return state;
	const own = state.properties[space.index];
	if (!own || own.ownerId !== getActivePlayer(state).id) return state;
	const idx = state.currentPlayerIndex;
	const player = state.players[idx];

	if (!isBuildable(state, space, own)) return state;
	const nextTier = own.upgrades + 1;
	const cost = upgradeCost(nextTier);
	if (player.credits < cost) return state;

	const players = state.players.map((p, i) =>
		i === idx ? { ...p, credits: p.credits - cost } : { ...p },
	);
	const properties = {
		...state.properties,
		[space.index]: { ...own, upgrades: nextTier },
	};
	const texts = [`${player.name} built ${upgradeLabel(nextTier)} on ${space.name} for ${cost} CR.`];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, properties, log, logSeq, pendingInteraction: null };
}

/** Pass on building on the pending owned property. */
export function skipUpgrade(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "upgrade") return state;
	const space = getSpace(pending.spaceIndex);
	const player = getActivePlayer(state);
	const texts = [`${player.name} skipped building on ${space.name}.`];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, log, logSeq, pendingInteraction: null };
}

/* ------------------------------------------------------------------ */
/* Hostile Takeover (Milestone 3)                                      */
/* ------------------------------------------------------------------ */

/**
 * Take over an opponent's un-upgraded planet for 2× base price.
 * Credits flow buyer → seller; ownership transfers (no upgrades exist).
 */
export function takeoverHostileSpace(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "hostile-takeover") return state;
	const space = getSpace(pending.spaceIndex);
	if (!isProperty(space)) return state;
	const own = state.properties[space.index];
	if (!own || own.ownerId !== pending.sellerId) return state;
	if (own.upgrades > 0) return state; // takeover only offered on un-upgraded planets

	const idx = state.currentPlayerIndex;
	const player = state.players[idx];
	if (!player || player.eliminated) return state;
	const price = pending.amount;
	if (player.credits < price) return state;

	const sellIdx = state.players.findIndex((p) => p.id === pending.sellerId);
	if (sellIdx < 0) return state;

	const players = state.players.map((p, i) => {
		if (i === idx) return { ...p, credits: p.credits - price };
		if (i === sellIdx) return { ...p, credits: p.credits + price };
		return { ...p };
	});
	const properties = {
		...state.properties,
		[space.index]: { ownerId: player.id, upgrades: 0, mortgaged: false },
	};
	const texts = [
		`${player.name} took over ${space.name} from ${state.players[sellIdx].name} at ${price} CR (2× base).`,
	];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, properties, log, logSeq, pendingInteraction: null };
}

/**
 * Decline the takeover offer: settle the normal rent (or liquidate).
 */
export function passHostileTakeover(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "hostile-takeover") return state;
	const space = getSpace(pending.spaceIndex);
	if (!isProperty(space)) return state;
	const own = state.properties[space.index];
	if (!own || own.ownerId !== pending.sellerId) return state;

	const idx = state.currentPlayerIndex;
	const player = state.players[idx];
	if (!player) return state;

	const players = state.players.map((p) => ({ ...p }));
	const texts: string[] = [];
	texts.push(`${player.name} passed on taking over ${space.name}.`);
	const next = settleRent(state, players, idx, space, own, texts);
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, log, logSeq, pendingInteraction: next };
}

/* ------------------------------------------------------------------ */
/* Cards (Milestone 3)                                                  */
/* ------------------------------------------------------------------ */

/**
 * Keep the card the active player drew (e.g. Escape Thrusters). The card is
 * removed from the game permanently — it never returns to the deck.
 */
export function keepCard(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "card") return state;
	const def = getCardDef(pending.cardId);
	if (!def.keepable) return state;

	const idx = state.currentPlayerIndex;
	const player = state.players[idx];
	if (!player || player.eliminated) return state;

	const players = state.players.map((p, i) =>
		i === idx ? { ...p, keptCards: [...p.keptCards, pending.cardId] } : { ...p },
	);
	const texts = [`${player.name} kept ${def.name} for a future Black Hole escape.`];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, log, logSeq, pendingInteraction: null };
}

/** Discard the card the active player drew (it cycles back into the deck). */
export function continueCard(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "card") return state;
	const def = getCardDef(pending.cardId);
	const decks = {
		...state.decks,
		[def.cardType]: discardCard(state.decks[def.cardType], pending.cardId),
	};
	return { ...state, decks, pendingInteraction: null };
}

/**
 * Escape the Black Hole for free with a kept Escape Thrusters card.
 * The card is consumed (kept once); the player is freed in place.
 */
export function useEscapeThrusters(state: GameState): GameState {
	if (state.pendingInteraction) return state;
	if (getMatchWinner(state)) return state;

	const idx = state.currentPlayerIndex;
	const player = state.players[idx];
	if (!player || player.eliminated) return state;
	if (!player.inBlackHole) return state;
	const keptAt = player.keptCards.indexOf(ESCAPE_THRUSTERS_ID);
	if (keptAt < 0) return state;

	const keptCards = [...player.keptCards];
	keptCards.splice(keptAt, 1);
	const players = state.players.map((p, i) =>
		i === idx ? { ...p, keptCards, inBlackHole: false, blackHoleTurns: 0 } : { ...p },
	);
	const texts = [`${player.name} kept Escape Thrusters and escaped the Event Horizon.`];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, log, logSeq };
}

/* ------------------------------------------------------------------ */
/* Liquidation & bankruptcy                                           */
/* ------------------------------------------------------------------ */

/** Sell every Outpost/Starbase owned by the active player for 50% back. */
export function sellAllUpgrades(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "liquidate") return state;
	const idx = state.currentPlayerIndex;
	const tenant = state.players[idx];
	if (!tenant) return state;

	let refund = 0;
	const properties = { ...state.properties };
	for (const [keyStr, own] of Object.entries(properties)) {
		if (own.ownerId !== tenant.id || own.upgrades <= 0) continue;
		for (let tier = 1; tier <= own.upgrades; tier++) refund += upgradeRefund(tier);
		properties[Number(keyStr)] = { ...own, upgrades: 0 };
	}
	if (refund <= 0) return state;

	const players = state.players.map((p, i) =>
		i === idx ? { ...p, credits: p.credits + refund } : { ...p },
	);
	const texts = [`${tenant.name} liquidated all upgrades for ${refund} CR.`];
	const { log, logSeq } = appendLog(state, texts);
	const intermediate = { ...state, players, properties, log, logSeq };
	return settleLiquidation(intermediate, pending);
}

/** Mortgage one owned, unmortgaged space for 50% of its price. */
export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "liquidate") return state;
	const idx = state.currentPlayerIndex;
	const tenant = state.players[idx];
	if (!tenant) return state;
	const own = state.properties[spaceIndex];
	if (!own || own.ownerId !== tenant.id || own.mortgaged) return state;
	const space = getSpace(spaceIndex);
	if (!isProperty(space) && !isGalaxy(space)) return state;

	const refund = mortgageRefund(space);
	const properties = { ...state.properties, [spaceIndex]: { ...own, mortgaged: true } };
	const players = state.players.map((p, i) =>
		i === idx ? { ...p, credits: p.credits + refund } : { ...p },
	);
	const texts = [`${tenant.name} mortgaged ${space.name} for ${refund} CR.`];
	const { log, logSeq } = appendLog(state, texts);
	const intermediate = { ...state, players, properties, log, logSeq };
	return settleLiquidation(intermediate, pending);
}

/** Pay the rent now if possible; otherwise keep the liquidation prompt. */
function settleLiquidation(
	state: GameState,
	pending: PendingInteraction & { kind: "liquidate" },
): GameState {
	const idx = state.currentPlayerIndex;
	const tenant = state.players[idx];
	if (!tenant || tenant.credits < pending.rent) return state;
	const creditorIndex = state.players.findIndex((p) => p.id === pending.creditorId);
	if (creditorIndex < 0) return state;
	const space = getSpace(pending.spaceIndex);

	const players = state.players.map((p, i) => {
		if (i === idx) return { ...p, credits: p.credits - pending.rent };
		if (i === creditorIndex) return { ...p, credits: p.credits + pending.rent };
		return { ...p };
	});
	const texts = [
		`${tenant.name} paid ${pending.rent} CR rent to ${state.players[creditorIndex].name} on ${space.name}.`,
	];
	const { log, logSeq } = appendLog(state, texts);
	return { ...state, players, log, logSeq, pendingInteraction: null };
}

/**
 * Mark the active player bankrupt: transfer remaining credits to the creditor,
 * release all owned spaces back to unowned, and eliminate them.
 */
export function declareBankruptcy(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (pending?.kind !== "liquidate") return state;
	const idx = state.currentPlayerIndex;
	const tenant = state.players[idx];
	if (!tenant) return state;
	const creditorIndex = state.players.findIndex((p) => p.id === pending.creditorId);
	if (creditorIndex < 0) return state;
	const creditor = state.players[creditorIndex];

	const properties = { ...state.properties };
	let released = 0;
	for (const keyStr of Object.keys(properties)) {
		if (properties[Number(keyStr)].ownerId === tenant.id) {
			delete properties[Number(keyStr)];
			released += 1;
		}
	}

	const transferred = tenant.credits;
	const players = state.players.map((p, i) => {
		if (i === idx) {
			return { ...p, credits: 0, eliminated: true, inBlackHole: false, blackHoleTurns: 0 };
		}
		if (i === creditorIndex) return { ...p, credits: p.credits + transferred };
		return { ...p };
	});

	// Advance the turn to the next non-eliminated player.
	let next = idx;
	let steps = 0;
	do {
		next = (next + 1) % players.length;
		steps += 1;
	} while (players[next].eliminated && steps <= players.length);

	const texts = [
		`${tenant.name} could not cover the rent and has gone bankrupt! ${transferred} CR transferred to ${creditor.name}; ${released} space${released === 1 ? "" : "s"} released.`,
	];
	const { log, logSeq } = appendLog(state, texts);
	const intermediate = {
		...state,
		players,
		properties,
		log,
		logSeq,
		pendingInteraction: null,
		currentPlayerIndex: steps > players.length ? idx : next,
		// The bankrupt player's turn ends; advance the global turn counter.
		turn: state.turn + 1,
	};

	const winner = getWinner(intermediate);
	if (winner) {
		const texts2 = [`${winner.name} is the last ship standing — victory!`];
		const { log: finalLog, logSeq: finalSeq } = appendLog(intermediate, texts2);
		return { ...intermediate, log: finalLog, logSeq: finalSeq };
	}
	return intermediate;
}

/* ------------------------------------------------------------------ */
/* Internal helpers                                                    */
/* ------------------------------------------------------------------ */

function doMove(player: Player, steps: number, texts: string[]): void {
	const raw = player.position + steps;
	const arrived = raw % BOARD_SIZE;
	const crossed = raw >= BOARD_SIZE;

	if (crossed) {
		player.credits += EARTH_PAYOUT;
		const landedEarth = arrived === EARTH_INDEX;
		texts.push(
			landedEarth
				? `${player.name} landed on Earth — Mission Grant +${EARTH_PAYOUT} CR.`
				: `${player.name} passed Earth — Mission Grant +${EARTH_PAYOUT} CR.`,
		);
	}
	player.position = arrived;

	const landed = getSpace(arrived);
	if (landed.kind === "corner") {
		if (landed.corner === "wormhole-alpha" || landed.corner === "wormhole-beta") {
			const warpFrom = arrived;
			const target = (arrived + WORMHOLE_WARP) % BOARD_SIZE;
			const warpCrossedEarth = warpFrom + WORMHOLE_WARP >= BOARD_SIZE;
			if (warpCrossedEarth) {
				player.credits += EARTH_PAYOUT;
				texts.push(`${player.name} collected the Mission Grant +${EARTH_PAYOUT} CR.`);
			}
			player.position = target;
			texts.push(`${player.name} warped through ${landed.name} to ${getSpace(target).name}.`);
		} else if (landed.corner === "black-hole") {
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			texts.push(`${player.name} was trapped inside the Black Hole.`);
		}
	}
}

/**
 * Resolve the on-landing outcome for the active player's final position.
 * Returns the pending interaction (or null) and updates cloned players
 * and texts in place.
 */
interface LandingResolution {
	pending: PendingInteraction | null;
	decks: CardDecks;
}

function resolveLanding(
	state: GameState,
	players: Player[],
	idx: number,
	texts: string[],
	rng: Rng,
): LandingResolution {
	const player = players[idx];
	if (player.inBlackHole) return { pending: null, decks: state.decks };

	const landed = getSpace(player.position);

	if (isCard(landed)) {
		return resolveCardLanding(state, players, idx, landed, texts, rng);
	}
	if (!isProperty(landed) && !isGalaxy(landed)) return { pending: null, decks: state.decks };

	const own = state.properties[landed.index];

	if (!own) {
		return { pending: { kind: "buy", spaceIndex: landed.index }, decks: state.decks };
	}
	if (own.ownerId === player.id) {
		// Landing on your own space: offer a build (properties only).
		if (isProperty(landed) && isBuildable(state, landed, own)) {
			return { pending: { kind: "upgrade", spaceIndex: landed.index }, decks: state.decks };
		}
		return { pending: null, decks: state.decks };
	}

	// Hostile Takeover: landing on an opponent's un-upgraded planet offers
	// a takeover at 2× base price instead of paying rent.
	if (isProperty(landed) && state.speedModifiers.hostileTakeover && own.upgrades === 0) {
		const rent = rentForProperty(state, landed, own.ownerId);
		return {
			pending: {
				kind: "hostile-takeover",
				spaceIndex: landed.index,
				sellerId: own.ownerId,
				amount: HOSTILE_TAKEOVER_MULTIPLIER * landed.price,
				rent,
			},
			decks: state.decks,
		};
	}

	const pending = settleRent(state, players, idx, landed, own, texts);
	return { pending, decks: state.decks };
}

/**
 * Draw the card for a card space, apply its effect to the cloned players,
 * and queue a card prompt. The deck is advanced immediately (the card is
 * removed from the draw pile); `continueCard`/`keepCard` record the fate.
 */
function resolveCardLanding(
	state: GameState,
	players: Player[],
	idx: number,
	landed: CardSpaceLike,
	texts: string[],
	rng: Rng,
): LandingResolution {
	const player = players[idx];
	const deck = state.decks[landed.cardType];
	const drawn = drawCardSafe(deck, rng);
	if (!drawn) {
		texts.push(`No ${landed.cardType} cards remain — deck exhausted.`);
		return { pending: null, decks: state.decks };
	}
	const def = getCardDef(drawn.cardId);
	texts.push(`${player.name} drew ${def.name}.`);
	const outcome: string[] = [];
	applyCardEffect(state, players, idx, def, outcome);
	texts.push(...outcome);
	return {
		pending: { kind: "card", cardId: drawn.cardId, outcome },
		decks: { ...state.decks, [landed.cardType]: drawn.deck },
	};
}

type CardSpaceLike = Extract<Space, { kind: "card" }>;

function drawCardSafe(
	deck: CardDecks[CardType],
	rng: Rng,
): { cardId: string; deck: CardDecks[CardType] } | null {
	try {
		return drawCard(deck, rng);
	} catch (err) {
		if (err instanceof Error && err.message.includes("empty")) return null;
		throw err;
	}
}

/**
 * Settle rent due on an opponent's space. Mutates the cloned players'
 * credits when the rent can be paid; otherwise asks for liquidation.
 */
function settleRent(
	state: GameState,
	players: Player[],
	idx: number,
	space: PropertySpace | GalaxySpace,
	own: PropertyOwnership,
	texts: string[],
): PendingInteraction | null {
	const player = players[idx];
	const rent = isProperty(space)
		? rentForProperty(state, space, own.ownerId)
		: rentForGalaxy(state, space, own.ownerId);
	if (rent <= 0) return null; // Mortgaged space collects nothing.

	if (player.credits >= rent) {
		const creditor = players.find((p) => p.id === own.ownerId);
		if (!creditor) return null;
		creditor.credits += rent;
		player.credits -= rent;
		texts.push(`${player.name} paid ${rent} CR rent to ${creditor.name} on ${space.name}.`);
		return null;
	}

	texts.push(`${player.name} could not cover ${rent} CR rent on ${space.name}.`);
	return {
		kind: "liquidate",
		spaceIndex: space.index,
		creditorId: own.ownerId,
		rent,
	};
}

function appendLog(state: GameState, texts: string[]): { log: LogEntry[]; logSeq: number } {
	let seq = state.logSeq;
	const log = [...state.log];
	for (const text of texts) log.push({ id: seq++, text });
	return { log, logSeq: seq };
}
