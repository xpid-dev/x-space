import { getSpace } from "./board";
import { cardById, createDecks, isCardId } from "./cards";
import { createHoldings } from "./holdings";
import { parseResolution, validateConservation } from "./save-resolution";
import type {
	CardDeck,
	DeckPile,
	GamePhase,
	GameState,
	Holding,
	Holdings,
	Player,
	PurchasableIndex,
	SeatController,
	SpeedModifiers,
	StructureTier,
} from "./types";
import { PURCHASABLE_INDICES as INDICES } from "./types";
import { isSpaceIndex, record, validId } from "./validation";

export interface SaveValidationOptions {
	/** E2E fixtures may normalize old shapes; versioned saves may not. */
	legacy?: boolean;
	/** A real v1 envelope may add Human controllers without legacy field defaults. */
	legacyControllers?: boolean;
}

type LegacyPlayer = Omit<Player, "escapeThrusters" | "controller"> & {
	escapeThrusters?: readonly string[];
	controller?: SeatController;
};

function fail(message: string): never {
	throw new Error(`Invalid game state: ${message}`);
}

function isGamePhase(value: unknown): value is GamePhase {
	return (
		typeof value === "string" &&
		[
			"roll",
			"end-turn",
			"purchase",
			"upgrade",
			"manage",
			"liquidation",
			"victory",
			"card",
			"takeover",
			"auction",
			"trade",
		].includes(value)
	);
}

function isSeatController(value: unknown): value is SeatController {
	const controller = record(value);
	if (!controller) return false;
	return (
		controller.type === "human" ||
		(controller.type === "ai" &&
			(controller.profile === "conservative" || controller.profile === "aggressive"))
	);
}

function isPlayer(
	value: unknown,
	legacy: boolean,
	addHumanControllers: boolean,
): value is LegacyPlayer {
	const player = record(value);
	if (!player) return false;
	const hull = player.hull;
	const kept = player.escapeThrusters;
	return (
		typeof player.id === "number" &&
		Number.isInteger(player.id) &&
		typeof player.name === "string" &&
		player.name.trim().length > 0 &&
		player.name.length <= 32 &&
		(hull === "vanguard" || hull === "cassini" || hull === "helios" || hull === "aegis") &&
		typeof player.livery === "string" &&
		/^#[0-9a-f]{6}$/i.test(player.livery) &&
		typeof player.credits === "number" &&
		Number.isSafeInteger(player.credits) &&
		player.credits >= 0 &&
		isSpaceIndex(player.position) &&
		typeof player.inBlackHole === "boolean" &&
		typeof player.blackHoleTurns === "number" &&
		Number.isInteger(player.blackHoleTurns) &&
		player.blackHoleTurns >= 0 &&
		player.blackHoleTurns <= 3 &&
		typeof player.active === "boolean" &&
		typeof player.bankrupt === "boolean" &&
		player.active === !player.bankrupt &&
		(kept === undefined ? legacy : Array.isArray(kept) && kept.every(isCardId)) &&
		(player.controller === undefined
			? legacy || addHumanControllers
			: isSeatController(player.controller))
	);
}

function parsePlayers(value: unknown, legacy: boolean, addHumanControllers: boolean): Player[] {
	if (!Array.isArray(value) || value.length < 2 || value.length > 4) fail("expected 2–4 players");
	return value.map((candidate, index) => {
		if (!isPlayer(candidate, legacy, addHumanControllers) || candidate.id !== index)
			fail("player records are inconsistent");
		return {
			id: index,
			name: candidate.name,
			hull: candidate.hull,
			livery: candidate.livery,
			controller: candidate.controller
				? candidate.controller.type === "ai"
					? { type: "ai", profile: candidate.controller.profile }
					: { type: "human" }
				: { type: "human" },
			credits: candidate.credits,
			position: candidate.position,
			inBlackHole: candidate.inBlackHole,
			blackHoleTurns: candidate.blackHoleTurns,
			escapeThrusters: candidate.escapeThrusters ? [...candidate.escapeThrusters] : [],
			active: candidate.active,
			bankrupt: candidate.bankrupt,
		};
	});
}

function parseModifiers(value: unknown, legacy: boolean): SpeedModifiers {
	if (value === undefined && legacy)
		return { quickStart: false, turnLimit: false, hostileTakeover: false };
	const modifiers = record(value);
	if (!modifiers) fail("modifiers");
	const quickStart = modifiers.quickStart ?? (legacy ? false : undefined);
	const turnLimit = modifiers.turnLimit ?? (legacy ? false : undefined);
	const hostileTakeover = modifiers.hostileTakeover ?? (legacy ? false : undefined);
	if (
		typeof quickStart !== "boolean" ||
		typeof turnLimit !== "boolean" ||
		typeof hostileTakeover !== "boolean"
	) {
		fail("modifiers");
	}
	return { quickStart, turnLimit, hostileTakeover };
}

function withHolding(holdings: Holdings, index: PurchasableIndex, holding: Holding): Holdings {
	return { ...holdings, [index]: holding };
}

function parseHoldings(value: unknown, players: readonly Player[]): Holdings {
	const source = record(value);
	if (!source) fail("holdings");
	const ids = new Set(players.map((player) => player.id));
	let holdings = createHoldings();
	for (const index of INDICES) {
		const holding = record(source[index]);
		if (!holding) fail(`holding ${index}`);
		if (holding.status === "unowned") {
			holdings = withHolding(holdings, index, { status: "unowned" });
			continue;
		}
		if (
			holding.status !== "owned" ||
			!validId(holding.ownerId, ids) ||
			typeof holding.mortgaged !== "boolean"
		) {
			fail(`holding ${index}`);
		}
		const owner = players[holding.ownerId];
		if (!owner?.active || owner.bankrupt) fail(`holding ${index} owner`);
		const space = getSpace(index);
		if (holding.kind !== space.kind) fail(`holding ${index} kind`);
		if (space.kind === "galaxy") {
			if (holding.kind !== "galaxy") fail(`holding ${index} kind`);
			holdings = withHolding(holdings, index, {
				status: "owned",
				ownerId: holding.ownerId,
				kind: "galaxy",
				mortgaged: holding.mortgaged,
			});
			continue;
		}
		if (space.kind !== "property" || holding.kind !== "property") fail(`holding ${index} kind`);
		if (
			typeof holding.tier !== "number" ||
			!Number.isInteger(holding.tier) ||
			holding.tier < 0 ||
			holding.tier > 4 ||
			(holding.mortgaged && holding.tier !== 0)
		) {
			fail(`holding ${index} tier`);
		}
		holdings = withHolding(holdings, index, {
			status: "owned",
			ownerId: holding.ownerId,
			kind: "property",
			tier: holding.tier as StructureTier,
			mortgaged: holding.mortgaged,
		});
	}
	return holdings;
}

function parsePile(value: unknown, deck: CardDeck): DeckPile {
	const pile = record(value);
	if (!pile || !Array.isArray(pile.draw) || !Array.isArray(pile.discard)) fail(`${deck} deck`);
	const draw = pile.draw.filter(isCardId);
	const discard = pile.discard.filter(isCardId);
	const ids = [...draw, ...discard];
	if (
		draw.length !== pile.draw.length ||
		discard.length !== pile.discard.length ||
		!ids.every((id) => cardById(id).deck === deck) ||
		new Set(ids).size !== ids.length
	) {
		fail(`${deck} deck`);
	}
	return { draw, discard };
}

function parseDecks(value: unknown, legacy: boolean): Record<CardDeck, DeckPile> {
	const source = value === undefined && legacy ? createDecks(() => 0) : record(value);
	if (!source) fail("card decks");
	const anomaly = parsePile(source.anomaly, "anomaly");
	const transmission = parsePile(source.transmission, "transmission");
	const ids = [...anomaly.draw, ...anomaly.discard, ...transmission.draw, ...transmission.discard];
	if (new Set(ids).size !== ids.length) fail("card deck conservation");
	return { anomaly, transmission };
}

/** Strictly validates a complete GameState; legacy defaults are fixture-only. */
export function validateGameState(value: unknown, options: SaveValidationOptions = {}): GameState {
	const legacy = options.legacy === true;
	const addHumanControllers = legacy || options.legacyControllers === true;
	const state = record(value);
	if (!state) fail("expected an object");
	const players = parsePlayers(state.players, legacy, addHumanControllers);
	const currentPlayerIndex = state.currentPlayerIndex;
	if (
		typeof currentPlayerIndex !== "number" ||
		!Number.isInteger(currentPlayerIndex) ||
		!players[currentPlayerIndex]
	) {
		fail("current player index");
	}
	const current = players[currentPlayerIndex];
	if (!current.active || current.bankrupt) fail("current player is eliminated");
	for (const player of players) {
		if (player.inBlackHole && (player.position !== 14 || !player.active)) fail("black-hole state");
		if (!player.inBlackHole && player.blackHoleTurns !== 0) fail("black-hole turns");
	}
	const holdings = parseHoldings(state.holdings, players);
	const modifiers = parseModifiers(state.modifiers, legacy);
	const roundValue = state.round ?? (legacy ? 1 : undefined);
	if (typeof roundValue !== "number" || !Number.isSafeInteger(roundValue) || roundValue < 1)
		fail("round");
	const round = roundValue;
	const decks = parseDecks(state.decks, legacy);
	if (!isGamePhase(state.phase)) fail("phase");
	const phase = state.phase;
	const resolution = parseResolution(state.resolution, phase, {
		players,
		holdings,
		modifiers,
		round,
		legacy,
	});
	validateConservation(players, decks, resolution);
	const active = players.filter((player) => player.active && !player.bankrupt);
	if (phase === "victory") {
		if (
			resolution?.kind !== "victory" ||
			!players[resolution.winnerId]?.active ||
			current.id !== resolution.winnerId
		) {
			fail("victory winner");
		}
		if (resolution.reason === "elimination" && active.length !== 1) fail("elimination victory");
		if (
			resolution.reason === "turn-limit" &&
			(!modifiers.turnLimit || round < 20 || active.length <= 1)
		) {
			fail("turn-limit victory");
		}
	} else {
		if (active.length < 2) fail("active commanders");
		const resolutionPlayer = resolution && "playerId" in resolution ? resolution.playerId : null;
		if (
			["purchase", "upgrade", "manage", "card", "takeover"].includes(phase) &&
			resolutionPlayer !== current.id
		) {
			fail("resolution belongs to another player");
		}
		if (phase === "purchase" || phase === "upgrade" || phase === "manage" || phase === "takeover") {
			if (resolution && "space" in resolution && resolution.space !== current.position)
				fail("resolution location");
		}
		if (phase === "card") {
			const landing = getSpace(current.position);
			if (
				resolution?.kind !== "card" ||
				landing.kind !== "card" ||
				landing.deck !== resolution.deck
			) {
				fail("card resolution location");
			}
		}
		if (phase === "liquidation") {
			if (resolution?.kind !== "liquidation" || resolution.debtorId !== current.id)
				fail("liquidation player");
			if (resolution.space !== current.position) fail("liquidation location");
		}
		if (
			phase === "auction" &&
			(resolution?.kind !== "auction" ||
				resolution.originPlayerId !== current.id ||
				resolution.space !== current.position)
		)
			fail("auction origin or location");
		if (phase === "trade" && (resolution?.kind !== "trade" || resolution.proposerId !== current.id))
			fail("trade proposer");
	}
	const base = { players, currentPlayerIndex, holdings, modifiers, round, decks };
	switch (phase) {
		case "roll":
		case "end-turn":
			return { ...base, phase, resolution: null };
		case "purchase":
			if (resolution?.kind !== "purchase") fail("purchase resolution");
			return { ...base, phase, resolution };
		case "upgrade":
			if (resolution?.kind !== "upgrade") fail("upgrade resolution");
			return { ...base, phase, resolution };
		case "manage":
			if (resolution?.kind !== "manage") fail("manage resolution");
			return { ...base, phase, resolution };
		case "liquidation":
			if (resolution?.kind !== "liquidation") fail("liquidation resolution");
			return { ...base, phase, resolution };
		case "victory":
			if (resolution?.kind !== "victory") fail("victory resolution");
			return { ...base, phase, resolution };
		case "card":
			if (resolution?.kind !== "card") fail("card resolution");
			return { ...base, phase, resolution };
		case "takeover":
			if (resolution?.kind !== "takeover") fail("takeover resolution");
			return { ...base, phase, resolution };
		case "auction":
			if (resolution?.kind !== "auction") fail("auction resolution");
			return { ...base, phase, resolution };
		case "trade":
			if (resolution?.kind !== "trade") fail("trade resolution");
			return { ...base, phase, resolution };
	}
}
