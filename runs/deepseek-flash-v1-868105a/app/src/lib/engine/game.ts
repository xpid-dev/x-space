import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BLACK_HOLE_MAX_TURNS,
	BOARD,
	BOARD_SIZE,
	EARTH_GRANT,
	getSpace,
	WORMHOLE_WARP_DISTANCE,
} from "./board";
import {
	addToDiscard,
	createDecks,
	drawFromDeck,
	ESCAPE_THRUSTERS_ID,
	randomUnit,
	removeFromDiscard,
	shuffleArray,
} from "./cards";
import {
	countOwnedGalaxies,
	countOwnedProperties,
	getHostileTakeoverPrice,
	getMortgageValue,
	getNetWorth,
	getOwnedSpaceIndices,
	getSpaceRent,
	getUpgradeAvailability,
	getUpgradeSellValue,
	isPurchasable,
	type PurchasableSpace,
} from "./economy";
import type {
	CardDeck,
	CardDraw,
	DeckState,
	DiceRoll,
	GameLogEntry,
	GameLogKind,
	GameState,
	PendingDebt,
	Player,
	PlayerColor,
	PropertyOwnership,
	ShipIcon,
	SpeedModifiers,
	TurnPhase,
} from "./types";

export const STARTING_CREDITS = 1500;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const TURN_LIMIT_ROUNDS = 20;
export const QUICK_START_PROPERTIES = 2;

export const PLAYER_NAMES: readonly string[] = ["Vega", "Orion", "Nova", "Rhea"];

export const PLAYER_COLORS: readonly PlayerColor[] = ["cyan", "magenta", "amber", "lime"];
export const PLAYER_ICONS: readonly ShipIcon[] = ["rocket", "satellite", "ufo", "shuttle"];

export const DEFAULT_SPEED_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

export type PlayerCount = 2 | 3 | 4;
export type DiceRandom = () => number;

export interface PlayerSetup {
	readonly name?: string;
	readonly color?: PlayerColor;
	readonly icon?: ShipIcon;
}

export interface NewGameOptions {
	readonly players?: readonly PlayerSetup[];
	readonly modifiers?: Partial<SpeedModifiers>;
}

function createPlayer(id: number, setup?: PlayerSetup): Player {
	return {
		id,
		name: setup?.name?.trim() || PLAYER_NAMES[id] || `Pilot ${id + 1}`,
		color: setup?.color ?? PLAYER_COLORS[id] ?? "cyan",
		icon: setup?.icon ?? PLAYER_ICONS[id] ?? "rocket",
		credits: STARTING_CREDITS,
		position: 0,
		inBlackHole: false,
		blackHoleTurns: 0,
		bankrupt: false,
		heldCards: [],
	};
}

interface MutableState {
	state: GameState;
	log: GameLogEntry[];
	nextLogId: number;
}

function appendLog(
	mutable: MutableState,
	kind: GameLogKind,
	message: string,
	playerId: number | null = null,
): void {
	mutable.log.push({
		id: mutable.nextLogId,
		turn: mutable.state.turn,
		playerId,
		kind,
		message,
	});
	mutable.nextLogId += 1;
}

/** Quick Start deals two unclaimed planets/moons to each pilot before launch. */
function applyQuickStart(state: GameState, random: DiceRandom): GameState {
	const properties = BOARD.filter((space) => space.kind === "property");
	const shuffled = shuffleArray(properties, random);
	const ownership = { ...state.ownership };
	const mutable: MutableState = {
		state,
		log: [...state.log],
		nextLogId: state.nextLogId,
	};

	appendLog(
		mutable,
		"system",
		`Quick Start online: Mission Control deals ${QUICK_START_PROPERTIES} unclaimed sectors to every pilot.`,
	);

	let cursor = 0;
	for (const player of state.players) {
		for (let deal = 0; deal < QUICK_START_PROPERTIES; deal += 1) {
			const space = shuffled[cursor];
			cursor += 1;
			if (space?.kind !== "property") continue;
			ownership[space.index] = { ownerId: player.id, upgrades: 0, mortgaged: false };
			appendLog(
				mutable,
				"system",
				`${player.name} received ${space.name} in the Quick Start deal.`,
				player.id,
			);
		}
	}

	return {
		...state,
		ownership,
		log: mutable.log,
		nextLogId: mutable.nextLogId,
	};
}

export function createGame(
	playerCount: PlayerCount,
	options: NewGameOptions = {},
	random: DiceRandom = Math.random,
): GameState {
	if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
		throw new RangeError(`Space Monopoly supports ${MIN_PLAYERS}–${MAX_PLAYERS} players.`);
	}

	const players = Array.from({ length: playerCount }, (_, id) =>
		createPlayer(id, options.players?.[id]),
	);
	const modifiers: SpeedModifiers = { ...DEFAULT_SPEED_MODIFIERS, ...options.modifiers };
	const state: GameState = {
		players,
		ownership: {},
		pendingDebt: null,
		winnerId: null,
		currentPlayerIndex: 0,
		turn: 1,
		round: 1,
		phase: "awaiting-roll",
		status: "playing",
		lastRoll: null,
		modifiers,
		decks: createDecks(),
		activeCardDraw: null,
		log: [
			{
				id: 1,
				turn: 1,
				playerId: null,
				kind: "system",
				message: `Mission Control online. ${players[0]?.name ?? "Pilot 1"} launches first.`,
			},
		],
		nextLogId: 2,
	};

	return modifiers.quickStart ? applyQuickStart(state, random) : state;
}

export function getActivePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error("Game state has no active player.");
	}
	return player;
}

export function isDoubles(roll: DiceRoll): boolean {
	return roll[0] === roll[1];
}

export function rollDie(random: DiceRandom = Math.random): number {
	const value = Math.floor(random() * 6) + 1;
	return Math.min(6, Math.max(1, value));
}

/** Roll two deterministic-by-injection six-sided dice. */
export function rollDice(random: DiceRandom = Math.random): DiceRoll {
	return [rollDie(random), rollDie(random)];
}

type LogWriter = (kind: GameLogKind, message: string, playerId?: number | null) => void;

interface ClonedState {
	players: Player[];
	ownership: Record<number, PropertyOwnership>;
	pendingDebt: PendingDebt | null;
	decks: Record<CardDeck, DeckState>;
	activeCardDraw: CardDraw | null;
	log: GameLogEntry[];
	nextLogId: number;
}

function cloneOwnership(
	ownership: Record<number, PropertyOwnership>,
): Record<number, PropertyOwnership> {
	const clone: Record<number, PropertyOwnership> = {};
	for (const [index, entry] of Object.entries(ownership)) {
		clone[Number(index)] = { ...entry };
	}
	return clone;
}

function cloneDeckState(deck: DeckState): DeckState {
	return {
		drawPile: [...deck.drawPile],
		discardPile: [...deck.discardPile],
		shuffled: deck.shuffled,
	};
}

function cloneDecks(decks: Record<CardDeck, DeckState>): Record<CardDeck, DeckState> {
	return {
		"cosmic-anomaly": cloneDeckState(decks["cosmic-anomaly"]),
		"subspace-transmission": cloneDeckState(decks["subspace-transmission"]),
	};
}

function cloneForTransition(state: GameState): ClonedState {
	return {
		players: state.players.map((player) => ({ ...player, heldCards: [...player.heldCards] })),
		ownership: cloneOwnership(state.ownership),
		pendingDebt: state.pendingDebt ? { ...state.pendingDebt } : null,
		decks: cloneDecks(state.decks),
		activeCardDraw: state.activeCardDraw ? { ...state.activeCardDraw } : null,
		log: [],
		nextLogId: state.nextLogId,
	};
}

function makeLogWriter(state: GameState, clone: ClonedState): LogWriter {
	return (kind, message, playerId = null) => {
		clone.log.push({
			id: clone.nextLogId,
			turn: state.turn,
			playerId,
			kind,
			message,
		});
		clone.nextLogId += 1;
	};
}

function finishTransition(
	state: GameState,
	clone: ClonedState,
	patch: Partial<GameState>,
): GameState {
	return {
		...state,
		...patch,
		players: clone.players,
		ownership: clone.ownership,
		pendingDebt: clone.pendingDebt,
		decks: clone.decks,
		activeCardDraw: clone.activeCardDraw,
		log: [...state.log, ...clone.log],
		nextLogId: clone.nextLogId,
	};
}

/** A temporary GameState view that reflects the in-flight transition clones. */
function cloneView(state: GameState, clone: ClonedState): GameState {
	return {
		...state,
		players: clone.players,
		ownership: clone.ownership,
		pendingDebt: clone.pendingDebt,
		decks: clone.decks,
		activeCardDraw: clone.activeCardDraw,
	};
}

function creditMissionGrant(player: Player, log: LogWriter): void {
	player.credits += EARTH_GRANT;
	log(
		"grant",
		`${player.name} passed Earth and collected a ${EARTH_GRANT} CR Mission Grant.`,
		player.id,
	);
}

function trapInBlackHole(player: Player, log: LogWriter): void {
	player.inBlackHole = true;
	player.blackHoleTurns = 0;
	log(
		"black-hole",
		`${player.name} crossed the Event Horizon. Roll doubles or pay ${BLACK_HOLE_FUEL_COST} CR fuel to escape.`,
		player.id,
	);
}

function warpThroughWormhole(
	player: Player,
	fromIndex: number,
	destination: number,
	log: LogWriter,
): void {
	const warpCrossesEarth = fromIndex + WORMHOLE_WARP_DISTANCE >= BOARD_SIZE;
	player.position = destination;
	log(
		"warp",
		`${player.name} entered the wormhole and warped ${WORMHOLE_WARP_DISTANCE} spaces to ${getSpace(destination).name}.`,
		player.id,
	);
	if (warpCrossesEarth) {
		creditMissionGrant(player, log);
	}
}

/** Resolve corner mechanics (wormholes and the Black Hole). */
function resolveCorner(player: Player, index: number, log: LogWriter): void {
	const space = getSpace(index);
	if (space.kind !== "corner") {
		return;
	}

	if (space.corner === "black-hole") {
		trapInBlackHole(player, log);
		return;
	}

	if (space.corner === "wormhole-alpha" || space.corner === "wormhole-beta") {
		const destination = space.warpTo ?? (index + WORMHOLE_WARP_DISTANCE) % BOARD_SIZE;
		warpThroughWormhole(player, index, destination, log);
	}
}

function movePlayerForward(player: Player, steps: number, log: LogWriter): void {
	const start = player.position;
	const destination = (start + steps) % BOARD_SIZE;
	const crossedEarth = start + steps >= BOARD_SIZE;

	player.position = destination;
	log(
		"move",
		`${player.name} advanced from ${getSpace(start).name} to ${getSpace(destination).name}.`,
		player.id,
	);

	if (crossedEarth) {
		creditMissionGrant(player, log);
	}

	resolveCorner(player, destination, log);
}

function movePlayerBackward(player: Player, steps: number, log: LogWriter): void {
	const start = player.position;
	const destination = (start - steps + BOARD_SIZE * 2) % BOARD_SIZE;
	player.position = destination;
	log(
		"move",
		`${player.name} drifted backward from ${getSpace(start).name} to ${getSpace(destination).name}.`,
		player.id,
	);
	resolveCorner(player, destination, log);
}

function countUpgradeLevels(state: GameState, clone: ClonedState, playerId: number): number {
	const view = cloneView(state, clone);
	let total = 0;
	for (const index of getOwnedSpaceIndices(view, playerId)) {
		const space = getSpace(index);
		if (space.kind === "property") {
			total += clone.ownership[index]?.upgrades ?? 0;
		}
	}
	return total;
}

/** Apply a signed credit change, routing unpayable fees into liquidation. */
function applyCreditChange(
	clone: ClonedState,
	player: Player,
	amount: number,
	reason: string,
): string {
	if (amount > 0) {
		player.credits += amount;
		return `+${amount} CR`;
	}
	if (amount === 0) {
		return "No credit change";
	}

	const due = -amount;
	if (player.credits >= due) {
		player.credits -= due;
		return `-${due} CR`;
	}

	clone.pendingDebt = {
		debtorId: player.id,
		creditorId: null,
		amount: due,
		reason,
	};
	return `-${due} CR (liquidation required)`;
}

function describePerUnit(count: number, unit: string, perUnit: number, result: string): string {
	if (count === 0) return `No ${unit}s affected`;
	return `${result} (${count} ${unit}${count === 1 ? "" : "s"} × ${Math.abs(perUnit)} CR)`;
}

/** Draw and fully resolve one card from the landed-on deck. */
function resolveCardDraw(
	state: GameState,
	clone: ClonedState,
	player: Player,
	deck: CardDeck,
	log: LogWriter,
	random: DiceRandom,
): TurnPhase {
	const draw = drawFromDeck(clone.decks[deck], deck, random);
	if (!draw) {
		log("card", `${getDeckLabel(deck)} is empty. No card drawn.`, player.id);
		return "awaiting-end";
	}

	clone.decks[deck] = draw.deck;
	const card = draw.card;
	let kept = false;
	let moved = false;
	let summary = "No effect";

	switch (card.effect.kind) {
		case "credit": {
			summary = applyCreditChange(clone, player, card.effect.amount, card.title);
			break;
		}
		case "credit-per-upgrade": {
			const count = countUpgradeLevels(state, clone, player.id);
			summary = describePerUnit(
				count,
				"upgrade",
				card.effect.amount,
				applyCreditChange(clone, player, count * card.effect.amount, card.title),
			);
			break;
		}
		case "credit-per-property": {
			const view = cloneView(state, clone);
			const count = countOwnedProperties(view, player.id);
			summary = describePerUnit(
				count,
				"sector",
				card.effect.amount,
				applyCreditChange(clone, player, count * card.effect.amount, card.title),
			);
			break;
		}
		case "credit-per-galaxy": {
			const view = cloneView(state, clone);
			const count = countOwnedGalaxies(view, player.id);
			summary = describePerUnit(
				count,
				"Warp Gate",
				card.effect.amount,
				applyCreditChange(clone, player, count * card.effect.amount, card.title),
			);
			break;
		}
		case "move-to": {
			const destination = card.effect.index;
			const steps = (destination - player.position + BOARD_SIZE) % BOARD_SIZE;
			if (steps === 0) {
				summary = `Already at ${getSpace(destination).name}`;
			} else {
				movePlayerForward(player, steps, log);
				summary = `Advanced to ${getSpace(player.position).name}`;
				moved = true;
			}
			break;
		}
		case "move-steps": {
			if (card.effect.steps >= 0) {
				movePlayerForward(player, card.effect.steps, log);
				summary = `Advanced ${card.effect.steps} sectors to ${getSpace(player.position).name}`;
			} else {
				movePlayerBackward(player, -card.effect.steps, log);
				summary = `Drifted ${-card.effect.steps} sectors to ${getSpace(player.position).name}`;
			}
			moved = true;
			break;
		}
		case "trap": {
			player.position = BLACK_HOLE_INDEX;
			trapInBlackHole(player, log);
			summary = "Pulled into the Black Hole";
			break;
		}
		case "keep-escape": {
			player.heldCards = [...player.heldCards, card.id];
			clone.decks[deck] = removeFromDiscard(clone.decks[deck], card.id);
			kept = true;
			summary = "Stored in cargo for a free Black Hole escape";
			break;
		}
	}

	let phase: TurnPhase = "awaiting-end";
	if (moved) {
		phase = resolveSpaceInteraction(state, clone, player, log, random, false);
	}
	if (clone.pendingDebt) {
		phase = "awaiting-liquidation";
	}

	clone.activeCardDraw = {
		cardId: card.id,
		deck,
		playerId: player.id,
		summary,
		kept,
	};
	log("card", `${player.name} drew ${card.title}: ${summary}.`, player.id);
	return phase;
}

function getDeckLabel(deck: CardDeck): string {
	return deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
}

function chargeRent(
	state: GameState,
	clone: ClonedState,
	player: Player,
	ownership: PropertyOwnership,
	space: PurchasableSpace,
	log: LogWriter,
): TurnPhase {
	const view = cloneView(state, clone);
	const rent = getSpaceRent(view, space.index);
	if (rent <= 0) {
		log("rent", `${space.name} is mortgaged. No rent due this visit.`, player.id);
		return "awaiting-end";
	}

	const owner = clone.players[ownership.ownerId];
	if (player.credits >= rent) {
		player.credits -= rent;
		if (owner) {
			owner.credits += rent;
		}
		log(
			"rent",
			`${player.name} landed on ${space.name} and paid ${rent} CR rent to ${owner?.name ?? "Mission Control"}.`,
			player.id,
		);
		return "awaiting-end";
	}

	clone.pendingDebt = {
		debtorId: player.id,
		creditorId: ownership.ownerId,
		amount: rent,
		reason: `rent on ${space.name}`,
	};
	log(
		"rent",
		`${player.name} cannot cover the ${rent} CR rent on ${space.name}. Liquidation required.`,
		player.id,
	);
	return "awaiting-liquidation";
}

/**
 * Resolve the economy interaction for the tile the active player ended up on.
 * Returns the phase the turn should enter next.
 */
function resolveSpaceInteraction(
	state: GameState,
	clone: ClonedState,
	player: Player,
	log: LogWriter,
	random: DiceRandom = Math.random,
	allowCardDraw = true,
): TurnPhase {
	const space = getSpace(player.position);
	if (space.kind === "card") {
		if (!allowCardDraw) {
			return "awaiting-end";
		}
		return resolveCardDraw(state, clone, player, space.deck, log, random);
	}
	if (!isPurchasable(space)) {
		return "awaiting-end";
	}

	const ownership = clone.ownership[space.index];
	const view = cloneView(state, clone);

	if (!ownership) {
		if (player.credits < space.price) {
			log(
				"purchase",
				`${player.name} cannot afford ${space.name} (${space.price} CR). Sector remains unclaimed.`,
				player.id,
			);
			return "awaiting-end";
		}
		log("purchase", `${player.name} may claim ${space.name} for ${space.price} CR.`, player.id);
		return "awaiting-purchase";
	}

	if (ownership.ownerId === player.id) {
		if (space.kind === "property") {
			const availability = getUpgradeAvailability(view, player.id, space);
			if (availability.allowed) {
				log(
					"upgrade",
					`${player.name} can upgrade ${space.name} (${availability.starbase ? "Starbase ready" : "Outpost available"}).`,
					player.id,
				);
				return "awaiting-upgrade";
			}
		}
		return "awaiting-end";
	}

	if (
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		ownership.upgrades === 0 &&
		!ownership.mortgaged
	) {
		const takeoverPrice = getHostileTakeoverPrice(space);
		const owner = clone.players[ownership.ownerId];
		if (player.credits >= takeoverPrice) {
			log(
				"takeover",
				`${player.name} can seize ${space.name} from ${owner?.name ?? "the owner"} for ${takeoverPrice} CR.`,
				player.id,
			);
			return "awaiting-takeover";
		}
	}

	return chargeRent(state, clone, player, ownership, space, log);
}

function releaseWithFuel(player: Player, log: LogWriter): void {
	const paid = Math.min(player.credits, BLACK_HOLE_FUEL_COST);
	player.credits -= paid;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	log(
		"black-hole",
		paid < BLACK_HOLE_FUEL_COST
			? `${player.name} burned every last credit on the ${BLACK_HOLE_FUEL_COST} CR fuel bill and broke free of the Event Horizon.`
			: `${player.name} paid ${BLACK_HOLE_FUEL_COST} CR fuel and escaped the Event Horizon.`,
		player.id,
	);
}

/**
 * Roll 2d6 for the active player and apply movement, Earth grants, wormholes,
 * Black Hole rules, and economy interactions. Returns a new state; the input
 * is never mutated.
 */
export function rollDiceAndMove(
	state: GameState,
	random: DiceRandom = Math.random,
	cardRandom: DiceRandom = randomUnit,
): GameState {
	if (state.status !== "playing" || state.phase !== "awaiting-roll") {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const active = clone.players[state.currentPlayerIndex];
	if (!active) {
		return state;
	}

	const roll = rollDice(random);
	const total = roll[0] + roll[1];
	const doubled = isDoubles(roll);

	log("dice", `${active.name} rolled ${roll[0]} + ${roll[1]} = ${total}.`, active.id);

	if (active.inBlackHole) {
		if (doubled) {
			active.inBlackHole = false;
			active.blackHoleTurns = 0;
			log(
				"black-hole",
				`Doubles! ${active.name} punched through the Event Horizon and launched free.`,
				active.id,
			);
			movePlayerForward(active, total, log);
		} else {
			active.blackHoleTurns += 1;
			if (active.blackHoleTurns >= BLACK_HOLE_MAX_TURNS) {
				log(
					"black-hole",
					`${active.name} failed ${active.blackHoleTurns} escape attempts. Mission Control auto-paid the fuel bill.`,
					active.id,
				);
				releaseWithFuel(active, log);
			} else {
				log(
					"black-hole",
					`No doubles. ${active.name} remains trapped in the Event Horizon (${active.blackHoleTurns}/${BLACK_HOLE_MAX_TURNS} failed attempts).`,
					active.id,
				);
			}
		}
	} else {
		movePlayerForward(active, total, log);
	}

	const phase = resolveSpaceInteraction(state, clone, active, log, cardRandom);

	return finishTransition(state, clone, {
		lastRoll: roll,
		phase,
	});
}

/**
 * Voluntarily pay the fuel bill while trapped. Frees the ship without moving
 * it; the player can continue their turn with a roll if they have not rolled.
 */
export function payBlackHoleFuel(state: GameState): GameState {
	if (state.status !== "playing") {
		return state;
	}

	const active = getActivePlayer(state);
	if (!active.inBlackHole) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const trapped = clone.players[state.currentPlayerIndex];
	if (!trapped) {
		return state;
	}
	releaseWithFuel(trapped, log);

	return finishTransition(state, clone, {});
}

/** Claim the unowned space the active player just landed on. */
export function buyProperty(state: GameState): GameState {
	if (state.status !== "playing" || state.phase !== "awaiting-purchase") {
		return state;
	}

	const active = getActivePlayer(state);
	const space = getSpace(active.position);
	if (!isPurchasable(space) || state.ownership[space.index]) {
		return state;
	}
	if (active.credits < space.price) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const buyer = clone.players[state.currentPlayerIndex];
	if (!buyer) {
		return state;
	}

	buyer.credits -= space.price;
	clone.ownership[space.index] = { ownerId: buyer.id, upgrades: 0, mortgaged: false };
	log("purchase", `${buyer.name} claimed ${space.name} for ${space.price} CR.`, buyer.id);

	return finishTransition(state, clone, { phase: "awaiting-end" });
}

/** Decline the purchase prompt. */
export function declinePurchase(state: GameState): GameState {
	if (state.status !== "playing" || state.phase !== "awaiting-purchase") {
		return state;
	}

	const active = getActivePlayer(state);
	const space = getSpace(active.position);
	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	log("purchase", `${active.name} passed on claiming ${space.name}.`, active.id);

	return finishTransition(state, clone, { phase: "awaiting-end" });
}

/** Claim an un-upgraded rival planet under the Hostile Takeover modifier. */
export function buyHostileTakeover(state: GameState): GameState {
	if (
		state.status !== "playing" ||
		state.phase !== "awaiting-takeover" ||
		!state.modifiers.hostileTakeover
	) {
		return state;
	}

	const active = getActivePlayer(state);
	const space = getSpace(active.position);
	if (space.kind !== "property") {
		return state;
	}

	const ownership = state.ownership[space.index];
	if (
		!ownership ||
		ownership.ownerId === active.id ||
		ownership.upgrades > 0 ||
		ownership.mortgaged
	) {
		return state;
	}

	const price = getHostileTakeoverPrice(space);
	if (active.credits < price) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const buyer = clone.players[state.currentPlayerIndex];
	const seller = clone.players[ownership.ownerId];
	const deed = clone.ownership[space.index];
	if (!buyer || !seller || !deed) {
		return state;
	}

	buyer.credits -= price;
	seller.credits += price;
	clone.ownership[space.index] = { ownerId: buyer.id, upgrades: 0, mortgaged: false };
	log(
		"takeover",
		`${buyer.name} seized ${space.name} from ${seller.name} for ${price} CR.`,
		buyer.id,
	);

	return finishTransition(state, clone, { phase: "awaiting-end" });
}

/** Decline the takeover and pay normal rent instead. */
export function declineHostileTakeover(state: GameState): GameState {
	if (
		state.status !== "playing" ||
		state.phase !== "awaiting-takeover" ||
		!state.modifiers.hostileTakeover
	) {
		return state;
	}

	const active = getActivePlayer(state);
	const space = getSpace(active.position);
	if (space.kind !== "property") {
		return state;
	}

	const ownership = state.ownership[space.index];
	const owner = ownership ? state.players[ownership.ownerId] : null;
	if (!ownership || ownership.ownerId === active.id) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const visitor = clone.players[state.currentPlayerIndex];
	const deed = clone.ownership[space.index];
	if (!visitor || !deed) {
		return state;
	}

	log(
		"takeover",
		`${visitor.name} declined the takeover and will pay rent to ${owner?.name ?? "the owner"}.`,
		visitor.id,
	);
	const phase = chargeRent(state, clone, visitor, deed, space, log);

	return finishTransition(state, clone, { phase });
}

/** Close the card presentation overlay and continue the turn. */
export function dismissCard(state: GameState): GameState {
	if (!state.activeCardDraw) {
		return state;
	}

	const clone = cloneForTransition(state);
	clone.activeCardDraw = null;
	return finishTransition(state, clone, {});
}

/** Spend a retained Escape Thrusters card to leave the Black Hole for free. */
export function useEscapeThrusters(state: GameState): GameState {
	if (state.status !== "playing") {
		return state;
	}

	const active = getActivePlayer(state);
	if (!active.inBlackHole || !active.heldCards.includes(ESCAPE_THRUSTERS_ID)) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const pilot = clone.players[state.currentPlayerIndex];
	if (!pilot) {
		return state;
	}

	pilot.heldCards = pilot.heldCards.filter((cardId) => cardId !== ESCAPE_THRUSTERS_ID);
	pilot.inBlackHole = false;
	pilot.blackHoleTurns = 0;
	clone.decks["subspace-transmission"] = addToDiscard(
		clone.decks["subspace-transmission"],
		ESCAPE_THRUSTERS_ID,
	);
	log(
		"black-hole",
		`${pilot.name} fired Escape Thrusters and left the Event Horizon without paying fuel.`,
		pilot.id,
	);

	return finishTransition(state, clone, {});
}

/**
 * Build one upgrade level on the property the active player landed on.
 * Outposts cap at three; the fourth level is a Starbase gated by the pair.
 */
export function buildUpgrade(state: GameState, spaceIndex?: number): GameState {
	if (state.status !== "playing" || state.phase !== "awaiting-upgrade") {
		return state;
	}

	const active = getActivePlayer(state);
	const target = spaceIndex ?? active.position;
	if (target !== active.position) {
		return state;
	}

	const space = getSpace(target);
	if (space.kind !== "property") {
		return state;
	}

	const availability = getUpgradeAvailability(state, active.id, space);
	if (!availability.allowed) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const builder = clone.players[state.currentPlayerIndex];
	const ownership = clone.ownership[target];
	if (!builder || !ownership) {
		return state;
	}

	builder.credits -= space.upgradeCost;
	ownership.upgrades += 1;
	const label = ownership.upgrades >= 4 ? "a Starbase" : `Outpost ${ownership.upgrades}`;
	log(
		"upgrade",
		`${builder.name} built ${label} on ${space.name} for ${space.upgradeCost} CR.`,
		builder.id,
	);

	const next = getUpgradeAvailability(cloneView(state, clone), builder.id, space);
	return finishTransition(state, clone, {
		phase: next.allowed ? "awaiting-upgrade" : "awaiting-end",
	});
}

/** Leave the upgrade prompt without building. */
export function finishUpgrade(state: GameState): GameState {
	if (state.status !== "playing" || state.phase !== "awaiting-upgrade") {
		return state;
	}

	const clone = cloneForTransition(state);
	return finishTransition(state, clone, { phase: "awaiting-end" });
}

/** Settle the pending debt if the debtor can now afford it. */
function settlePendingDebt(clone: ClonedState, log: LogWriter): boolean {
	const debt = clone.pendingDebt;
	if (!debt) {
		return true;
	}

	const debtor = clone.players[debt.debtorId];
	if (!debtor || debtor.credits < debt.amount) {
		return false;
	}

	debtor.credits -= debt.amount;
	const creditor = debt.creditorId === null ? null : clone.players[debt.creditorId];
	if (creditor) {
		creditor.credits += debt.amount;
	}

	log(
		"rent",
		`${debtor.name} settled ${debt.amount} CR with ${creditor?.name ?? "Mission Control"} for ${debt.reason}.`,
		debtor.id,
	);
	clone.pendingDebt = null;
	return true;
}

function requireLiquidation(state: GameState): PendingDebt | null {
	if (state.status !== "playing" || state.phase !== "awaiting-liquidation") {
		return null;
	}
	return state.pendingDebt;
}

/** Sell one upgrade level back to Mission Control at 50% value. */
export function sellUpgrade(state: GameState, spaceIndex: number): GameState {
	const debt = requireLiquidation(state);
	if (!debt) {
		return state;
	}

	const space = getSpace(spaceIndex);
	if (space.kind !== "property") {
		return state;
	}

	const ownership = state.ownership[spaceIndex];
	if (!ownership || ownership.ownerId !== debt.debtorId || ownership.upgrades <= 0) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const owned = clone.ownership[spaceIndex];
	const debtor = clone.players[debt.debtorId];
	if (!owned || !debtor) {
		return state;
	}

	owned.upgrades -= 1;
	const refund = getUpgradeSellValue(space);
	debtor.credits += refund;
	log("mortgage", `${debtor.name} sold one upgrade on ${space.name} for ${refund} CR.`, debtor.id);

	const settled = settlePendingDebt(clone, log);
	return finishTransition(state, clone, {
		phase: settled ? "awaiting-end" : "awaiting-liquidation",
	});
}

/** Mortgage a property for 50% of its price; mortgaged sectors collect no rent. */
export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	const debt = requireLiquidation(state);
	if (!debt) {
		return state;
	}

	const space = getSpace(spaceIndex);
	if (!isPurchasable(space)) {
		return state;
	}

	const ownership = state.ownership[spaceIndex];
	if (!ownership || ownership.ownerId !== debt.debtorId || ownership.mortgaged) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const owned = clone.ownership[spaceIndex];
	const debtor = clone.players[debt.debtorId];
	if (!owned || !debtor) {
		return state;
	}

	owned.mortgaged = true;
	const value = getMortgageValue(space as PurchasableSpace);
	debtor.credits += value;
	log("mortgage", `${debtor.name} mortgaged ${space.name} for ${value} CR.`, debtor.id);

	const settled = settlePendingDebt(clone, log);
	return finishTransition(state, clone, {
		phase: settled ? "awaiting-end" : "awaiting-liquidation",
	});
}

/**
 * Eliminate the debtor: hand remaining credits to the creditor, release all
 * sectors to unclaimed space, and advance past the eliminated pilot.
 */
export function declareBankruptcy(state: GameState): GameState {
	const debt = requireLiquidation(state);
	if (!debt) {
		return state;
	}

	const debtorState = state.players[debt.debtorId];
	if (!debtorState) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	const debtor = clone.players[debt.debtorId];
	const creditor = debt.creditorId === null ? null : clone.players[debt.creditorId];
	if (!debtor) {
		return state;
	}

	const remaining = debtor.credits;
	if (creditor) {
		creditor.credits += remaining;
	}
	debtor.credits = 0;
	debtor.bankrupt = true;
	debtor.inBlackHole = false;
	debtor.blackHoleTurns = 0;

	for (const index of Object.keys(clone.ownership)) {
		if (clone.ownership[Number(index)]?.ownerId === debtor.id) {
			delete clone.ownership[Number(index)];
		}
	}
	clone.pendingDebt = null;

	log(
		"bankruptcy",
		`${debtor.name} could not settle ${debt.amount} CR and is eliminated. ${remaining} CR went to ${
			creditor?.name ?? "Mission Control"
		} and their sectors are unclaimed.`,
		debtor.id,
	);

	return advanceTurn(state, clone, log);
}

/** Resolve the 20-round Turn Limit by net worth. */
function finishByNetWorth(state: GameState, clone: ClonedState, log: LogWriter): GameState {
	const view = cloneView(state, clone);
	const survivors = clone.players.filter((player) => !player.bankrupt);
	let winner: Player | null = null;
	let bestWorth = Number.NEGATIVE_INFINITY;

	for (const player of survivors) {
		const worth = getNetWorth(view, player.id);
		if (worth > bestWorth) {
			bestWorth = worth;
			winner = player;
		}
	}

	if (winner) {
		log(
			"victory",
			`Turn limit reached after ${TURN_LIMIT_ROUNDS} rounds. ${winner.name} wins on net worth with ${bestWorth} CR.`,
			winner.id,
		);
	}

	return finishTransition(state, clone, {
		currentPlayerIndex: winner?.id ?? state.currentPlayerIndex,
		winnerId: winner?.id ?? null,
		phase: "awaiting-roll",
		status: "finished",
		round: TURN_LIMIT_ROUNDS,
	});
}

/** Advance to the next non-bankrupt player, wrapping the table when needed. */
function advanceTurn(state: GameState, clone: ClonedState, log: LogWriter): GameState {
	const survivors = clone.players.filter((player) => !player.bankrupt);

	if (survivors.length <= 1) {
		const winner = survivors[0] ?? null;
		if (winner) {
			log("victory", `${winner.name} is the last ship standing. Mission complete.`, winner.id);
		}
		return finishTransition(state, clone, {
			currentPlayerIndex: winner?.id ?? state.currentPlayerIndex,
			winnerId: winner?.id ?? null,
			phase: "awaiting-roll",
			status: "finished",
		});
	}

	const count = clone.players.length;
	let nextIndex = state.currentPlayerIndex;
	let wrapped = false;

	for (let step = 1; step <= count; step += 1) {
		const candidate = (state.currentPlayerIndex + step) % count;
		if (!clone.players[candidate]?.bankrupt) {
			nextIndex = candidate;
			wrapped = state.currentPlayerIndex + step >= count;
			break;
		}
	}

	const nextRound = state.round + (wrapped ? 1 : 0);
	if (state.modifiers.turnLimit && nextRound > TURN_LIMIT_ROUNDS) {
		return finishByNetWorth(state, clone, log);
	}

	const nextPlayer = clone.players[nextIndex];
	if (nextPlayer) {
		log("turn", `Turn passes to ${nextPlayer.name}.`, nextPlayer.id);
	}

	return finishTransition(state, clone, {
		currentPlayerIndex: nextIndex,
		turn: state.turn + 1,
		round: nextRound,
		phase: "awaiting-roll",
		status: "playing",
	});
}

/** Hand the console to the next active pilot and start a fresh turn. */
export function endTurn(state: GameState): GameState {
	if (state.status !== "playing" || state.activeCardDraw) {
		return state;
	}
	if (
		state.phase === "awaiting-purchase" ||
		state.phase === "awaiting-takeover" ||
		state.phase === "awaiting-upgrade" ||
		state.phase === "awaiting-liquidation"
	) {
		return state;
	}

	const clone = cloneForTransition(state);
	const log = makeLogWriter(state, clone);
	return advanceTurn(state, clone, log);
}
