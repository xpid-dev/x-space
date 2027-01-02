import { resolveDebt } from "./economy";
import { outpostCount } from "./holdings";
import { movePlayer, movePlayerTo, resolveMovement } from "./movement";
import { randomUnit, shuffle } from "./rng";
import { currentPlayer, endState } from "./turn";
import type { Card, CardActionResult, CardDeck, CardEffect, DeckPile, GameState } from "./types";

export const ESCAPE_THRUSTER_ID = "transmission-escape-thrusters" as const;

const anomaly: readonly Card[] = [
	{
		id: "anomaly-gravity-surge",
		deck: "anomaly",
		name: "Gravity Surge",
		summary: "Pulled by the shortest orbital path into the Black Hole.",
		effect: { type: "move", target: 14 },
	},
	{
		id: "anomaly-solar-flare",
		deck: "anomaly",
		name: "Solar Flare",
		summary: "Pay 25 CR for each Outpost you control.",
		effect: { type: "fee", amount: 0, perOutpost: 25 },
	},
	{
		id: "anomaly-hyperjump",
		deck: "anomaly",
		name: "Hyperjump",
		summary: "Fly by the shortest orbital path to The Moon at Sector 27.",
		effect: { type: "move", target: 27 },
	},
	{
		id: "anomaly-asteroid-impact",
		deck: "anomaly",
		name: "Asteroid Impact",
		summary: "Pay 75 CR in repair fees to Mission Control.",
		effect: { type: "fee", amount: 75 },
	},
	{
		id: "anomaly-wormhole-detour",
		deck: "anomaly",
		name: "Wormhole Detour",
		summary:
			"Fly by the shortest orbital path to Wormhole Alpha; its paired portal takes you to Sector 21.",
		effect: { type: "move", target: 7 },
	},
	{
		id: "anomaly-earthward-burn",
		deck: "anomaly",
		name: "Earthward Burn",
		summary: "Fly by the shortest orbital path to Earth and collect the Mission Grant on arrival.",
		effect: { type: "move", target: 0 },
	},
	{
		id: "anomaly-solar-wind",
		deck: "anomaly",
		name: "Solar Wind",
		summary: "Collect 150 CR in solar sail revenue.",
		effect: { type: "credit", amount: 150 },
	},
	{
		id: "anomaly-comet-tail",
		deck: "anomaly",
		name: "Comet Tail",
		summary: "Advance 6 sectors along the orbital ring.",
		effect: { type: "move", steps: 6 },
	},
	{
		id: "anomaly-deep-space-tax",
		deck: "anomaly",
		name: "Deep Space Tax",
		summary: "Pay 50 CR to Mission Control.",
		effect: { type: "fee", amount: 50 },
	},
	{
		id: "anomaly-warp-beacon",
		deck: "anomaly",
		name: "Warp Beacon",
		summary:
			"Fly by the shortest orbital path to Wormhole Beta at Sector 21; its paired portal warps you to Sector 7 and crosses Earth for +200 CR.",
		effect: { type: "move", target: 21 },
	},
	{
		id: "anomaly-lunar-shortcut",
		deck: "anomaly",
		name: "Lunar Shortcut",
		summary: "Advance 3 sectors along the orbital ring.",
		effect: { type: "move", steps: 3 },
	},
	{
		id: "anomaly-singularity-tax",
		deck: "anomaly",
		name: "Singularity Tax",
		summary: "Pay 100 CR to Mission Control for gravitational survey fees.",
		effect: { type: "fee", amount: 100 },
	},
	{
		id: "anomaly-solar-sail",
		deck: "anomaly",
		name: "Solar Sail",
		summary: "Advance 10 sectors along the orbital ring.",
		effect: { type: "move", steps: 10 },
	},
	{
		id: "anomaly-ion-storm",
		deck: "anomaly",
		name: "Ion Storm",
		summary: "Pay 10 CR for each Outpost you control.",
		effect: { type: "fee", amount: 0, perOutpost: 10 },
	},
];

const transmission: readonly Card[] = [
	{
		id: "transmission-mining-dividend",
		deck: "transmission",
		name: "Mining Dividend",
		summary: "Collect 100 CR from the mining cooperative.",
		effect: { type: "credit", amount: 100 },
	},
	{
		id: "transmission-hull-repair",
		deck: "transmission",
		name: "Hull Repair",
		summary: "Pay 50 CR for hull repairs to Mission Control.",
		effect: { type: "fee", amount: 50 },
	},
	{
		id: "transmission-escape-thrusters",
		deck: "transmission",
		name: "Escape Thrusters",
		summary: "Keep this card to exit the Black Hole free once.",
		effect: { type: "keep" },
	},
	{
		id: "transmission-research-grant",
		deck: "transmission",
		name: "Research Grant",
		summary: "Collect 75 CR for completed research.",
		effect: { type: "credit", amount: 75 },
	},
	{
		id: "transmission-outpost-dividend",
		deck: "transmission",
		name: "Outpost Dividend",
		summary: "Collect 40 CR for each Outpost you control.",
		effect: { type: "credit", amount: 0, perOutpost: 40 },
	},
	{
		id: "transmission-deep-space-salvage",
		deck: "transmission",
		name: "Deep Space Salvage",
		summary: "Collect 125 CR from recovered salvage.",
		effect: { type: "credit", amount: 125 },
	},
	{
		id: "transmission-supply-drop",
		deck: "transmission",
		name: "Supply Drop",
		summary: "Collect 50 CR for mission supplies.",
		effect: { type: "credit", amount: 50 },
	},
	{
		id: "transmission-repair-crew",
		deck: "transmission",
		name: "Repair Crew",
		summary: "Pay 25 CR for emergency crew services.",
		effect: { type: "fee", amount: 25 },
	},
	{
		id: "transmission-data-relay",
		deck: "transmission",
		name: "Data Relay",
		summary: "Collect 60 CR for relayed telemetry.",
		effect: { type: "credit", amount: 60 },
	},
	{
		id: "transmission-orbital-grant",
		deck: "transmission",
		name: "Orbital Grant",
		summary: "Collect a 200 CR orbital operations grant.",
		effect: { type: "credit", amount: 200 },
	},
	{
		id: "transmission-hull-overhaul",
		deck: "transmission",
		name: "Hull Overhaul",
		summary: "Pay 100 CR for a complete hull overhaul.",
		effect: { type: "fee", amount: 100 },
	},
	{
		id: "transmission-signal-survey",
		deck: "transmission",
		name: "Signal Survey",
		summary: "Collect 90 CR for a successful signal survey.",
		effect: { type: "credit", amount: 90 },
	},
	{
		id: "transmission-emergency-reserve",
		deck: "transmission",
		name: "Emergency Reserve",
		summary: "Collect 150 CR from the emergency reserve.",
		effect: { type: "credit", amount: 150 },
	},
	{
		id: "transmission-cartography",
		deck: "transmission",
		name: "Cartography",
		summary: "Collect 110 CR for updated star charts.",
		effect: { type: "credit", amount: 110 },
	},
];

export const CARD_CATALOG: readonly Card[] = [...anomaly, ...transmission];

export function cardsForDeck(deck: CardDeck): readonly Card[] {
	return deck === "anomaly" ? anomaly : transmission;
}

export function cardById(cardId: string): Card {
	const card = CARD_CATALOG.find((candidate) => candidate.id === cardId);
	if (!card) throw new Error(`Unknown card: ${cardId}`);
	return card;
}

export function isCardId(value: unknown): value is string {
	return typeof value === "string" && CARD_CATALOG.some((card) => card.id === value);
}

export function createDecks(rng: () => number = randomUnit): Record<CardDeck, DeckPile> {
	return {
		anomaly: {
			draw: shuffle(
				anomaly.map((card) => card.id),
				rng,
			),
			discard: [],
		},
		transmission: {
			draw: shuffle(
				transmission.map((card) => card.id),
				rng,
			),
			discard: [],
		},
	};
}

function effectAmount(
	effect: Extract<CardEffect, { type: "credit" | "fee" }>,
	state: GameState,
	playerId: number,
): number {
	return effect.amount + (effect.perOutpost ?? 0) * outpostCount(state, playerId);
}

function withDiscard(state: GameState, deck: CardDeck, cardId: string): GameState {
	const pile = state.decks[deck];
	return {
		...state,
		decks: {
			...state.decks,
			[deck]: { ...pile, discard: [...pile.discard, cardId] },
		},
	};
}

/** Draw one card, recycling the discard pile only when the draw pile is empty. */
export function drawCard(
	state: GameState,
	deck: CardDeck,
	rng: () => number = randomUnit,
): GameState {
	if (state.phase !== "roll" && state.phase !== "end-turn") {
		throw new Error(`Cannot draw a card during ${state.phase}`);
	}
	const player = currentPlayer(state);
	let pile = state.decks[deck];
	if (pile.draw.length === 0) {
		if (pile.discard.length === 0) throw new Error(`The ${deck} deck is empty`);
		pile = { draw: shuffle(pile.discard, rng), discard: [] };
	}
	const cardId = pile.draw[0];
	if (!cardId || cardById(cardId).deck !== deck) throw new Error(`Invalid ${deck} draw pile`);
	const nextPile: DeckPile = { draw: pile.draw.slice(1), discard: pile.discard };
	return {
		...state,
		phase: "card",
		resolution: { kind: "card", playerId: player.id, cardId, deck },
		decks: { ...state.decks, [deck]: nextPile },
	};
}

/** Acknowledge a drawn card and apply its effect exactly once. */
export function resolveCard(state: GameState): CardActionResult {
	if (state.phase !== "card") throw new Error(`Cannot resolve a card during ${state.phase}`);
	const resolution = state.resolution;
	const player = currentPlayer(state);
	if (resolution.playerId !== player.id) throw new Error("Card belongs to another player");
	const card = cardById(resolution.cardId);
	if (card.deck !== resolution.deck) throw new Error("Card deck does not match its resolution");
	const baseEvent = {
		type: "card-resolved",
		playerId: player.id,
		cardId: card.id,
		deck: card.deck,
	} as const;
	if (card.effect.type === "keep") {
		const players = state.players.map((candidate) =>
			candidate.id === player.id
				? { ...candidate, escapeThrusters: [...candidate.escapeThrusters, card.id] }
				: candidate,
		);
		return {
			state: endState({ ...state, players }),
			events: [baseEvent, { type: "card-kept", playerId: player.id, cardId: card.id }],
			flight: null,
		};
	}
	const working = withDiscard(state, card.deck, card.id);
	if (card.effect.type === "credit" || card.effect.type === "fee") {
		const amount = effectAmount(card.effect, working, player.id);
		if (card.effect.type === "credit") {
			const players = state.players.map((candidate) =>
				candidate.id === player.id
					? { ...candidate, credits: candidate.credits + amount }
					: candidate,
			);
			return {
				state: endState(working, players),
				events: [baseEvent, { type: "card-awarded", playerId: player.id, cardId: card.id, amount }],
				flight: null,
			};
		}
		if (player.credits < amount) {
			const debt = resolveDebt(working, player.id, null, player.position, amount, "fee");
			return { state: debt.state, events: [baseEvent, ...debt.events], flight: null };
		}
		const players = state.players.map((candidate) =>
			candidate.id === player.id
				? { ...candidate, credits: candidate.credits - amount }
				: candidate,
		);
		return {
			state: endState(working, players),
			events: [
				baseEvent,
				{ type: "card-fee-paid", playerId: player.id, cardId: card.id, creditorId: null, amount },
			],
			flight: null,
		};
	}
	const outcome =
		card.effect.target !== undefined
			? movePlayerTo(player, card.effect.target)
			: movePlayer(player, card.effect.steps ?? 0);
	const flight = resolveMovement(working, player, outcome);
	return { state: flight.state, events: [baseEvent], flight };
}

/** Spend a kept Escape Thruster, including cancelling an active fuel debt. */
export function useEscapeThruster(state: GameState): CardActionResult {
	const player = currentPlayer(state);
	const fuelDebt =
		state.phase === "liquidation" &&
		state.resolution.debtorId === player.id &&
		state.resolution.reason === "fee" &&
		state.resolution.space === 14;
	if (state.phase !== "roll" && !fuelDebt)
		throw new Error("Escape Thrusters are only available in the Black Hole");
	if (!player.inBlackHole && !(state.phase === "liquidation" && fuelDebt)) {
		throw new Error("Escape Thrusters are only available while trapped");
	}
	const cardIndex = player.escapeThrusters.indexOf(ESCAPE_THRUSTER_ID);
	if (cardIndex < 0) throw new Error("No Escape Thruster card is available");
	const escapeThrusters = player.escapeThrusters.filter((_, index) => index !== cardIndex);
	const players = state.players.map((candidate) =>
		candidate.id === player.id
			? { ...candidate, escapeThrusters, inBlackHole: false, blackHoleTurns: 0 }
			: candidate,
	);
	const pile = state.decks.transmission;
	const next = endState({
		...state,
		players,
		decks: {
			...state.decks,
			transmission: { ...pile, discard: [...pile.discard, ESCAPE_THRUSTER_ID] },
		},
	});
	const events: CardActionResult["events"] = [
		{ type: "thruster-used", playerId: player.id, cardId: ESCAPE_THRUSTER_ID },
	];
	if (state.phase === "liquidation") {
		events.push({
			type: "debt-cancelled",
			debtorId: player.id,
			creditorId: state.resolution.creditorId,
			space: state.resolution.space,
			amount: state.resolution.amount,
			reason: state.resolution.reason,
		});
	}
	return { state: next, events, flight: null };
}
