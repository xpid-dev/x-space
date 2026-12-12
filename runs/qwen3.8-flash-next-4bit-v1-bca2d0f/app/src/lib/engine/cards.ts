/**
 * The two interstellar draw piles: **Cosmic Anomaly** (high-variance events)
 * and **Subspace Transmission** (economy and utility traffic).
 *
 * A pile is *cyclical*: a drawn card leaves the draw pile and lands in the
 * discard pile, and the pile only reshuffles once it has been emptied, so no
 * card can be drawn twice while the pile still holds it. Reshuffling consumes
 * one `Rng` value per card slot, which keeps a seeded match — and every
 * Playwright scenario — reproducible.
 *
 * Everything here is pure: cards are data, their effects are applied through
 * the canonical money helpers in `economy.ts`, and the copy a card shows is
 * derived from those same helpers, so the Dialog can never disagree with the
 * maths that ran.
 */

import {
	BLACK_HOLE_INDEX,
	describeFlight,
	log,
	moveShip,
	normalise,
	spaceAtWrapped,
} from "./board";
import {
	collectFromBank,
	collectFromCrews,
	countOutposts,
	payCrews,
	payDebt,
	payRent,
	rentFor,
} from "./economy";
import type {
	Card,
	CardEffect,
	Deck,
	DeckId,
	DrawnCard,
	GameState,
	Movement,
	Rng,
	Ship,
} from "./types";

/* -------------------------------------------------------------------------- */
/* The cards                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * What a card does is described by `CardEffect` (see `types.ts`): one card can
 * carry several effects and they resolve in order, which is how "pay 30 CR of
 * hull damage, then fall back 3 spaces" stays a single piece of data instead of
 * a special case somewhere in the turn engine.
 */

/** The 14 Cosmic Anomaly cards: rent, ransoms and the occasional gravity pit. */
export const ANOMALY_DECK: readonly Card[] = Object.freeze([
	card("gravity-surge", "Gravity Surge", "anomaly", [
		{ kind: "blackHole" },
		{ kind: "fine", credits: 40 },
	]),
	card("solar-flare", "Solar Flare", "anomaly", [{ kind: "outpostTax", credits: 25 }]),
	card("hyper-jump", "Hyperjump", "anomaly", [{ kind: "jump", index: 27 }]),
	card("asteroid-field", "Asteroid Field", "anomaly", [
		{ kind: "fine", credits: 30 },
		{ kind: "retreat", steps: 3 },
	]),
	card("ion-storm", "Ion Storm", "anomaly", [{ kind: "advance", steps: 4 }]),
	card("wormhole-echo", "Wormhole Echo", "anomaly", [{ kind: "jump", index: 21 }]),
	card("perimeter-breach", "Perimeter Breach", "anomaly", [{ kind: "fine", credits: 80 }]),
	card("mining-rights", "Mining Rights Revoked", "anomaly", [{ kind: "scatter", credits: 40 }]),
	card("dark-matter-wake", "Dark Matter Wake", "anomaly", [{ kind: "retreat", steps: 4 }]),
	card("solar-wind-surge", "Solar Wind Surge", "anomaly", [{ kind: "advance", steps: 7 }]),
	card("fuel-line-rupture", "Fuel Line Rupture", "anomaly", [{ kind: "scatter", credits: 25 }]),
	card("cryo-leak", "Cryo Leak", "anomaly", [{ kind: "fine", credits: 45 }]),
	card("emergency-burn", "Emergency Burn", "anomaly", [{ kind: "advance", steps: 5 }]),
	card("gravity-lens", "Gravity Lens", "anomaly", [
		{ kind: "grant", credits: 50 },
		{ kind: "retreat", steps: 2 },
	]),
]);

/** The 14 Subspace Transmission cards: grants, dividends, fees and one keeper. */
export const TRANSMISSION_DECK: readonly Card[] = Object.freeze([
	card("mining-dividend", "Mining Dividend", "transmission", [{ kind: "grant", credits: 100 }]),
	card("escape-thrusters", "Escape Thrusters", "transmission", [{ kind: "thrusters" }], {
		keepable: true,
	}),
	card("hull-repair", "Hull Repair", "transmission", [{ kind: "fine", credits: 50 }]),
	card("science-dividend", "Science Dividend", "transmission", [{ kind: "grant", credits: 60 }]),
	card("fuel-ration", "Fuel Ration", "transmission", [{ kind: "fine", credits: 25 }]),
	card("defence-bonds", "Defence Bonds", "transmission", [{ kind: "grant", credits: 150 }]),
	card("relay-link", "Relay Link", "transmission", [{ kind: "advance", steps: 3 }]),
	card("smuggler-fine", "Smuggler's Fine", "transmission", [{ kind: "fine", credits: 75 }]),
	card("salvage-rights", "Salvage Rights", "transmission", [{ kind: "grant", credits: 80 }]),
	card("drift-alarms", "Drift Alarms", "transmission", [{ kind: "retreat", steps: 2 }]),
	card("fleet-salute", "Fleet Salute", "transmission", [{ kind: "gather", credits: 25 }]),
	card("distress-beacon", "Distress Beacon", "transmission", [{ kind: "scatter", credits: 30 }]),
	card("outpost-subsidy", "Outpost Subsidy", "transmission", [
		{ kind: "outpostDividend", credits: 15 },
	]),
	card("deep-space-scan", "Deep Space Scan", "transmission", [{ kind: "jump", index: 0 }]),
]);

/** Every card in both piles, keyed by id. */
export const CARDS: Readonly<Record<string, Card>> = Object.freeze(
	Object.fromEntries([...ANOMALY_DECK, ...TRANSMISSION_DECK].map((entry) => [entry.id, entry])),
);

/** The one keepable card in the game, and what spending it buys. */
export const THRUSTERS_ID = "escape-thrusters";

function card(
	id: string,
	name: string,
	deck: DeckId,
	effects: readonly CardEffect[],
	extra: Partial<Card> = {},
): Card {
	return Object.freeze({ id, name, deck, effects, brief: briefFor(effects), ...extra });
}

/** Look a card up by id (`undefined` once a save references a removed card). */
export function cardById(id: string): Card | undefined {
	return CARDS[id];
}

/** The pile a board space draws from (`undefined` for anything but a pile). */
export function deckAt(index: number): DeckId | undefined {
	const kind = spaceAtWrapped(index).kind;
	if (kind === "anomaly") return "anomaly";
	if (kind === "transmission") return "transmission";
	return undefined;
}

/* -------------------------------------------------------------------------- */
/* Effect copy                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The one-line brief a drawn card shows in the Dialog and the event feed. It is
 * derived from the effects, so the copy can never drift away from what the
 * engine actually charges.
 */
export function briefFor(effects: readonly CardEffect[]): string {
	return effects.map(briefForEffect).join(" ");
}

function briefForEffect(effect: CardEffect): string {
	switch (effect.kind) {
		case "grant":
			return `Collect ${effect.credits} CR from the bank.`;
		case "fine":
			return `Pay ${effect.credits} CR in repairs.`;
		case "scatter":
			return `Pay ${effect.credits} CR to every other crew.`;
		case "gather":
			return `Every other crew pays you ${effect.credits} CR.`;
		case "outpostTax":
			return `Burn ${effect.credits} CR of fuel for every Outpost you own.`;
		case "outpostDividend":
			return `Collect ${effect.credits} CR for every Outpost you own.`;
		case "advance":
			return `Jump ${effect.steps} spaces forward.`;
		case "retreat":
			return `Fall back ${effect.steps} spaces.`;
		case "jump":
			return `Burn clear to ${spaceAtWrapped(effect.index).name} and pay the rent owed there.`;
		case "blackHole":
			return "Dragged into the Black Hole, where you are trapped and owe a repair fee.";
		case "thrusters":
			return "Kept in your hand: spend it to fly clear of the Event Horizon for free.";
	}
}

/**
 * What a card is worth *right now*, quoted from the state it ran on: the
 * per-Outpost tax a crew actually owes, the number of crews a ransom has to go
 * round, the space a jump finally lands on. The Dialog, the event feed and the
 * tile tooltips all print this one string, so no two of them can disagree.
 */
export function cardText(state: GameState, card: Card, playerId: string): string {
	const crew = state.players.find((ship) => ship.id === playerId);
	if (crew === undefined) return card.brief;

	const outposts = countOutposts(state, playerId);
	const rivals = state.players.filter((ship) => !ship.bankrupt && ship.id !== playerId).length;

	return card.effects.map((effect) => textFor(effect, crew, outposts, rivals)).join(" ");
}

/** One effect, in credits and spaces, as the crew that owes it reads it. */
function textFor(effect: CardEffect, crew: Ship, outposts: number, rivals: number): string {
	switch (effect.kind) {
		case "grant":
			return `Collect ${effect.credits} CR from the bank.`;
		case "fine":
			return `Pay ${effect.credits} CR in repairs.`;
		case "scatter":
			return rivals === 0
				? "Nobody left to pay, so the ransom is waived."
				: `Pay ${effect.credits} CR to each of the other ${rivals} crews.`;
		case "gather":
			return rivals === 0
				? "Nobody left to pay you."
				: `Collect ${effect.credits} CR from each of the other ${rivals} crews.`;
		case "outpostTax":
			return outposts === 0
				? "You own no Outposts, so there is nothing to tax."
				: `Burn ${effect.credits} CR of fuel for each of your ${outposts} Outposts (${
						effect.credits * outposts
					} CR).`;
		case "outpostDividend":
			return outposts === 0
				? "You own no Outposts, so there is no dividend."
				: `Collect ${effect.credits} CR for each of your ${outposts} Outposts (${
						effect.credits * outposts
					} CR).`;
		case "advance":
			return `Jump ${effect.steps} spaces forward to ${where(crew)}.`;
		case "retreat":
			return `Fall back ${effect.steps} spaces to ${where(crew)}.`;
		case "jump":
			return `Burn clear to ${spaceAtWrapped(effect.index).name}.`;
		case "blackHole":
			return "Dragged into the Black Hole, where you are trapped and owe a repair fee.";
		case "thrusters":
			return "Kept in your hand: spend it any turn to fly clear of the Event Horizon for free.";
	}
}

/** Where a ship stands now, or where the flight that just ran left it. */
function where(crew: Ship): string {
	return spaceAtWrapped(crew.path === null ? crew.position : crew.path.position).name;
}

/* -------------------------------------------------------------------------- */
/* Piles                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Fisher-Yates over a copy of `pile`, drawing exactly one `Rng` value per card
 * slot. A pile with one card in it is handed back untouched.
 */
export function reshuffle(pile: Deck, rng: Rng = Math.random): Deck {
	const draw = [...pile.draw];

	for (let slot = draw.length - 1; slot > 0; slot--) {
		const pick = Math.floor(rng() * (slot + 1));
		const swap = draw[slot] as string;
		draw[slot] = draw[pick] as string;
		draw[pick] = swap;
	}

	return { id: pile.id, draw, discard: [...pile.discard] };
}

/** Both piles, shuffled from `rng`. Called once per match, by `createGame`. */
export function createDecks(rng: Rng = Math.random): Record<DeckId, Deck> {
	return {
		anomaly: reshuffle(pileOf("anomaly", ANOMALY_DECK), rng),
		transmission: reshuffle(pileOf("transmission", TRANSMISSION_DECK), rng),
	};
}

function pileOf(id: DeckId, deck: readonly Card[]): Deck {
	return { id, draw: deck.map((entry) => entry.id), discard: [] };
}

/** A crew's kept cards, by id (Escape Thrusters is the only keeper). */
export function heldCards(state: GameState, playerId: string): readonly string[] {
	return state.players.find((ship) => ship.id === playerId)?.kept ?? [];
}

/** True while `playerId` still holds `cardId` in hand. */
export function holdsCard(state: GameState, playerId: string, cardId: string): boolean {
	return heldCards(state, playerId).includes(cardId);
}

/**
 * Draw the top card of one pile, apply it to `state`, and record it as the card
 * the UI has to show. A drawn card leaves the pile for the discard pile (a
 * *kept* card leaves the cycle entirely); an empty pile is reshuffled from the
 * discard pile first, which is what makes the decks non-repeating.
 */
export function drawCard(
	state: GameState,
	deckId: DeckId,
	playerId: string,
	rng: Rng = Math.random,
): GameState {
	const crew = state.players.find((ship) => ship.id === playerId);
	if (crew === undefined) return state;

	const pile = state.decks[deckId];
	// The pile only recycles once it is empty: until then, no card repeats.
	const source = pile.draw.length === 0 ? reshuffle(pile, rng) : pile;
	const cardId = source.draw[0];
	const card = cardId === undefined ? undefined : CARDS[cardId];
	if (card === undefined) return state;

	const drawn: GameState = {
		...state,
		decks: {
			...state.decks,
			[deckId]: {
				id: deckId,
				draw: source.draw.slice(1),
				discard: card.keepable === true ? source.discard : [...source.discard, cardId],
			},
		},
	};

	const applied = applyCard(drawn, card, playerId);

	// The feed quotes the card in one line, ahead of the transactions it caused.
	const logged = log(
		applied,
		playerId,
		`Drew ${deckId === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"}: ${card.brief}`,
	);

	// The summary is quoted from the state *before* the card resolved, because
	// that is the only moment a destination such as "jump 4 spaces forward to
	// Ceres" still names the right space.
	const shown: DrawnCard = {
		id: card.id,
		name: card.name,
		deck: deckId,
		text: cardText(applied, card, playerId),
		playerId: playerId,
		turn: state.turn,
	};

	return { ...logged, lastCard: shown };
}

/**
 * Spend a kept Escape Thrusters card. The engine only ever takes the card out of
 * a crew's hand here, so the HUD's button and any future automation all spend
 * the same single copy.
 */
export function spendKeptCard(state: GameState, playerId: string, cardId: string): GameState {
	const crew = state.players.find((ship) => ship.id === playerId);
	if (crew === undefined || !crew.kept.includes(cardId)) return state;

	const deckId = CARDS[cardId]?.deck ?? "transmission";
	const pile = state.decks[deckId];

	return {
		...state,
		players: state.players.map((ship) =>
			ship.id === playerId ? { ...ship, kept: ship.kept.filter((id) => id !== cardId) } : ship,
		),
		// A spent card drops back into the cycle at the bottom of the pile.
		decks: {
			...state.decks,
			[deckId]: { id: deckId, draw: [...pile.draw], discard: [...pile.discard, cardId] },
		},
	};
}

/* -------------------------------------------------------------------------- */
/* Applying a card                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Apply one card to the crew that drew it. Effects resolve in order; a crew
 * that is wiped out by an effect stops resolving the rest, because the turn
 * engine takes over the moment a ship is out of the match.
 */
export function applyCard(state: GameState, card: Card, playerId: string): GameState {
	let next = keepCard(state, card, playerId);

	for (const effect of card.effects) {
		const crew = next.players.find((ship) => ship.id === playerId);
		if (crew === undefined || crew.bankrupt) return next;
		next = applyEffect(next, effect, crew);
	}

	return next;
}

/** A kept card leaves the draw pile while the crew holds it in hand. */
function keepCard(state: GameState, card: Card, playerId: string): GameState {
	if (card.keepable !== true) return state;

	return {
		...state,
		players: state.players.map((ship) =>
			ship.id === playerId ? { ...ship, kept: [...ship.kept, card.id] } : ship,
		),
	};
}

function applyEffect(state: GameState, effect: CardEffect, crew: Ship): GameState {
	switch (effect.kind) {
		case "grant":
			return log(
				collectFromBank(state, crew.id, effect.credits),
				crew.id,
				`Collected ${effect.credits} CR from the bank.`,
			);

		case "fine":
			return payDebt(state, crew.id, effect.credits, "", `the ${effect.credits} CR repair bill`);

		case "scatter":
			return payCrews(state, crew.id, effect.credits, "the Anomaly ransom");

		case "gather":
			return collectFromCrews(state, crew.id, effect.credits, "the fleet salute");

		case "outpostTax":
		case "outpostDividend": {
			const outposts = countOutposts(state, crew.id);
			if (outposts === 0) return state;

			const amount = effect.credits * outposts;
			return effect.kind === "outpostTax"
				? payDebt(
						state,
						crew.id,
						amount,
						"",
						`a ${amount} CR fuel burn across ${outposts} Outpost${outposts === 1 ? "" : "s"}`,
					)
				: log(
						collectFromBank(state, crew.id, amount),
						crew.id,
						`Collected ${amount} CR in Outpost dividends.`,
					);
		}

		case "advance":
			return fly(state, crew, effect.steps);

		case "retreat":
			return fly(state, crew, -effect.steps);

		case "jump":
			return fly(state, crew, normalise(effect.index - crew.position));

		case "blackHole":
			return dive(state, crew);

		case "thrusters":
			return log(
				state,
				crew.id,
				`Kept Escape Thrusters: it can now fly clear of the Event Horizon for free.`,
			);
	}
}

/**
 * Fly a ship `steps` spaces (negative = counter-clockwise) and bill whatever
 * that landing owes: the Mission Grant when the route crosses Earth, then the
 * rent of the space it finally stood on, charged by the same `rentFor` the rest
 * of the board bills with.
 */
function fly(state: GameState, crew: Ship, steps: number): GameState {
	const flight = moveShip(state, crew.position, steps);
	const flown = park(state, crew, flight, false);
	const told = log(flown, crew.id, describeFlight(flight));
	const withGrant =
		flight.grant > 0 ? log(told, crew.id, `Mission Grant: +${flight.grant} CR.`) : told;
	const rent = rentFor(withGrant, flight.position);

	return rent === 0 ? withGrant : payRent(withGrant, flight.position, crew.id);
}

/** Drag a ship into the Event Horizon (space 14) and trap it there. */
function dive(state: GameState, crew: Ship): GameState {
	const flight = moveShip(state, crew.position, normalise(BLACK_HOLE_INDEX - crew.position), false);
	const trapped = park(state, crew, flight, true);

	return log(trapped, crew.id, `${describeFlight(flight)} Trapped inside the Event Horizon.`);
}

/**
 * Park a ship at the end of `flight`: a new place to stand and the Mission
 * Grant it collected on the way. A trapped flight parks *inside* the Event
 * Horizon and starts a fresh stay there, which is why the pit bills no rent.
 */
function park(state: GameState, crew: Ship, flight: Movement, trapped: boolean): GameState {
	return {
		...state,
		players: state.players.map((ship) =>
			ship.id === crew.id
				? {
						...ship,
						credits: ship.credits + flight.grant,
						zone: "orbit" as const,
						position: flight.position,
						inBlackHole: trapped,
						blackHoleTurns: trapped ? 0 : ship.blackHoleTurns,
						path: flight,
					}
				: ship,
		),
	};
}
