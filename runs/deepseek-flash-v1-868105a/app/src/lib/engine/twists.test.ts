import { describe, expect, it } from "vitest";
import { BOARD_SIZE, getSpace } from "./board";
import { ESCAPE_THRUSTERS_ID, getDeckCards } from "./cards";
import { getNetWorth } from "./economy";
import {
	buyHostileTakeover,
	createGame,
	type DiceRandom,
	declineHostileTakeover,
	dismissCard,
	endTurn,
	getActivePlayer,
	QUICK_START_PROPERTIES,
	rollDiceAndMove,
	TURN_LIMIT_ROUNDS,
	useEscapeThrusters,
} from "./game";
import type { CardDeck, DiceRoll, GameState, Player, PropertyOwnership } from "./types";

const VENUS = 2;
const THE_MOON = 27;
const ANDROMEDA = 3;
const WHIRLPOOL = 10;

function makeRandom(rolls: readonly DiceRoll[]): DiceRandom {
	const values = rolls.flatMap(([first, second]) => [(first - 0.5) / 6, (second - 0.5) / 6]);
	let index = 0;
	return () => values[index++] ?? 0;
}

function roll(state: GameState, first: number, second: number): GameState {
	return rollDiceAndMove(state, makeRandom([[first, second]]));
}

function withActive(
	state: GameState,
	patch: Partial<Pick<Player, "position" | "credits" | "bankrupt">>,
): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex ? { ...player, ...patch } : { ...player },
		),
	};
}

function withPlayers(state: GameState, update: (player: Player) => Player): GameState {
	return { ...state, players: state.players.map((player) => update({ ...player })) };
}

function withOwnership(state: GameState, ownership: Record<number, PropertyOwnership>): GameState {
	return { ...state, ownership };
}

function withCurrent(state: GameState, currentPlayerIndex: number): GameState {
	return { ...state, currentPlayerIndex };
}

function own(ownerId: number, upgrades = 0, mortgaged = false): PropertyOwnership {
	return { ownerId, upgrades, mortgaged };
}

function withDeckTop(state: GameState, deck: CardDeck, cardId: string): GameState {
	return {
		...state,
		decks: {
			...state.decks,
			[deck]: { drawPile: [cardId], discardPile: [], shuffled: true },
		},
	};
}

function cardId(deck: CardDeck, title: string): string {
	const card = getDeckCards(deck).find((candidate) => candidate.title === title);
	if (!card) throw new Error(`Missing ${title} in ${deck}.`);
	return card.id;
}

/** Land the active player on a card space with a deterministic, non-double roll. */
function rollToCard(state: GameState, cardSpace: number, first: number, second: number): GameState {
	const steps = first + second;
	const start = (cardSpace - steps + BOARD_SIZE) % BOARD_SIZE;
	return roll(withActive(state, { position: start }), first, second);
}

function hostileGame(): GameState {
	const base = createGame(2, { modifiers: { hostileTakeover: true } });
	const owned = withOwnership(base, { [VENUS]: own(0) });
	return withCurrent(owned, 1);
}

describe("New Game setup", () => {
	it("applies custom names, colours, and ship icons", () => {
		const state = createGame(3, {
			players: [
				{ name: "Astra", color: "lime", icon: "ufo" },
				{ name: "Borealis", color: "cyan", icon: "shuttle" },
				{ name: "Cinder", color: "amber", icon: "satellite" },
			],
		});

		expect(state.players.map((player) => player.name)).toEqual(["Astra", "Borealis", "Cinder"]);
		expect(state.players.map((player) => player.color)).toEqual(["lime", "cyan", "amber"]);
		expect(state.players.map((player) => player.icon)).toEqual(["ufo", "shuttle", "satellite"]);
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
	});

	it("falls back to default pilot names when call signs are blank", () => {
		const state = createGame(2, { players: [{ name: "   " }, {}] });
		expect(state.players[0]?.name).toBe("Vega");
		expect(state.players[1]?.name).toBe("Orion");
	});
});

describe("Quick Start modifier", () => {
	it("deals two unclaimed properties to every pilot without charging credits", () => {
		const state = createGame(4, { modifiers: { quickStart: true } }, () => 0.42);

		const deals = Object.entries(state.ownership);
		expect(deals).toHaveLength(4 * QUICK_START_PROPERTIES);

		for (const player of state.players) {
			const owned = deals.filter(([, ownership]) => ownership.ownerId === player.id);
			expect(owned).toHaveLength(QUICK_START_PROPERTIES);
			for (const [index] of owned) {
				expect(getSpace(Number(index)).kind).toBe("property");
			}
			expect(player.credits).toBe(1500);
		}

		expect(state.log.some((entry) => entry.message.includes("Quick Start online"))).toBe(true);
	});

	it("leaves the board unclaimed when Quick Start is off", () => {
		expect(createGame(4).ownership).toEqual({});
	});
});

describe("Turn Limit modifier", () => {
	it("ends after 20 full rounds and awards the highest net worth", () => {
		const base = createGame(2, { modifiers: { turnLimit: true } });
		let state = withOwnership(base, { [THE_MOON]: own(1) });

		for (let turn = 0; turn < TURN_LIMIT_ROUNDS * 2 - 1; turn += 1) {
			state = endTurn(state);
		}

		expect(state.status).toBe("playing");
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);

		const finished = endTurn(state);
		expect(finished.status).toBe("finished");
		expect(finished.round).toBe(TURN_LIMIT_ROUNDS);
		expect(finished.winnerId).toBe(1);
		expect(getNetWorth(finished, 1)).toBeGreaterThan(getNetWorth(finished, 0));
		expect(finished.log.some((entry) => entry.message.includes("Turn limit reached"))).toBe(true);
	});

	it("does not end matches before the limit", () => {
		let state = createGame(2, { modifiers: { turnLimit: true } });
		for (let turn = 0; turn < TURN_LIMIT_ROUNDS * 2 - 2; turn += 1) {
			state = endTurn(state);
		}
		expect(state.status).toBe("playing");
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
	});
});

describe("Hostile Takeover modifier", () => {
	it("offers an un-upgraded rival planet at twice the base price", () => {
		const state = roll(hostileGame(), 1, 1);

		expect(getActivePlayer(state).position).toBe(VENUS);
		expect(state.phase).toBe("awaiting-takeover");
		expect(state.pendingDebt).toBeNull();
		expect(state.log.at(-1)?.kind).toBe("takeover");
		expect(state.log.at(-1)?.message).toContain("seize Venus");
	});

	it("transfers ownership and credits when the takeover is accepted", () => {
		const offered = roll(hostileGame(), 1, 1);
		const bought = buyHostileTakeover(offered);

		expect(bought.phase).toBe("awaiting-end");
		expect(bought.ownership[VENUS]?.ownerId).toBe(1);
		expect(bought.ownership[VENUS]?.upgrades).toBe(0);
		expect(bought.players[1]?.credits).toBe(1500 - 160);
		expect(bought.players[0]?.credits).toBe(1660);
		expect(bought.log.at(-1)?.message).toContain("seized Venus");
	});

	it("pays normal rent when the takeover is declined", () => {
		const offered = roll(hostileGame(), 1, 1);
		const declined = declineHostileTakeover(offered);

		expect(declined.phase).toBe("awaiting-end");
		expect(declined.ownership[VENUS]?.ownerId).toBe(0);
		expect(declined.players[1]?.credits).toBe(1480);
		expect(declined.players[0]?.credits).toBe(1520);
		expect(declined.log.some((entry) => entry.kind === "rent")).toBe(true);
	});

	it("does not offer upgraded or unaffordable planets", () => {
		const upgraded = roll(
			withCurrent(
				withOwnership(createGame(2, { modifiers: { hostileTakeover: true } }), {
					[VENUS]: own(0, 1),
				}),
				1,
			),
			1,
			1,
		);
		expect(upgraded.phase).toBe("awaiting-end");
		expect(upgraded.players[1]?.credits).toBe(1460);

		const broke = roll(withActive(hostileGame(), { credits: 100 }), 1, 1);
		expect(broke.phase).toBe("awaiting-end");
		expect(broke.players[1]?.credits).toBe(80);
	});

	it("does not offer takeovers when the modifier is off", () => {
		const state = roll(withCurrent(withOwnership(createGame(2), { [VENUS]: own(0) }), 1), 1, 1);
		expect(state.phase).toBe("awaiting-end");
		expect(state.players[1]?.credits).toBe(1480);
	});

	it("ignores takeover actions outside the offer phase", () => {
		const base = createGame(2, { modifiers: { hostileTakeover: true } });
		expect(buyHostileTakeover(base)).toBe(base);
		expect(declineHostileTakeover(base)).toBe(base);
	});
});

describe("Cosmic Anomaly effects", () => {
	it("applies a flat credit gain when Mining Dividend is drawn", () => {
		const state = rollToCard(
			withDeckTop(
				createGame(2),
				"subspace-transmission",
				cardId("subspace-transmission", "Mining Dividend"),
			),
			11,
			1,
			1,
		);

		expect(state.activeCardDraw?.cardId).toBe(cardId("subspace-transmission", "Mining Dividend"));
		expect(state.activeCardDraw?.summary).toBe("+100 CR");
		expect(getActivePlayer(state).credits).toBe(1600);
		expect(state.phase).toBe("awaiting-end");
		expect(state.decks["subspace-transmission"].discardPile).toContain(
			cardId("subspace-transmission", "Mining Dividend"),
		);
	});

	it("charges Solar Flare per upgrade level", () => {
		const base = withOwnership(createGame(2), {
			1: own(0, 2),
			[VENUS]: own(0, 1),
		});
		const state = rollToCard(
			withDeckTop(base, "cosmic-anomaly", cardId("cosmic-anomaly", "Solar Flare")),
			4,
			1,
			1,
		);

		expect(getActivePlayer(state).credits).toBe(1500 - 75);
		expect(state.activeCardDraw?.summary).toContain("3 upgrades");
	});

	it("charges Meteor Shower per owned sector", () => {
		const base = withOwnership(createGame(2), {
			1: own(0),
			[VENUS]: own(0),
		});
		const state = rollToCard(
			withDeckTop(base, "cosmic-anomaly", cardId("cosmic-anomaly", "Meteor Shower")),
			4,
			1,
			1,
		);

		expect(getActivePlayer(state).credits).toBe(1500 - 60);
	});

	it("pays Quantum Echo per owned Galaxy", () => {
		const base = withOwnership(createGame(2), {
			[ANDROMEDA]: own(0),
			[WHIRLPOOL]: own(0),
		});
		const state = rollToCard(
			withDeckTop(base, "cosmic-anomaly", cardId("cosmic-anomaly", "Quantum Echo")),
			4,
			1,
			1,
		);

		expect(getActivePlayer(state).credits).toBe(1580);
	});

	it("pulls Gravity Surge victims into the Black Hole", () => {
		const state = rollToCard(
			withDeckTop(createGame(2), "cosmic-anomaly", cardId("cosmic-anomaly", "Gravity Surge")),
			4,
			1,
			1,
		);

		const player = getActivePlayer(state);
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(true);
		expect(state.activeCardDraw?.summary).toContain("Black Hole");
		expect(state.log.some((entry) => entry.kind === "black-hole")).toBe(true);
	});

	it("Hyperjump advances to The Moon and resolves its landing", () => {
		const state = rollToCard(
			withDeckTop(createGame(2), "cosmic-anomaly", cardId("cosmic-anomaly", "Hyperjump")),
			4,
			2,
			2,
		);

		const player = getActivePlayer(state);
		expect(player.position).toBe(THE_MOON);
		expect(player.credits).toBe(1500);
		expect(state.phase).toBe("awaiting-purchase");
	});

	it("Ion Storm drifts backward and resolves the new landing", () => {
		const state = rollToCard(
			withDeckTop(createGame(2), "cosmic-anomaly", cardId("cosmic-anomaly", "Ion Storm")),
			18,
			1,
			1,
		);

		expect(getActivePlayer(state).position).toBe(15);
		expect(state.phase).toBe("awaiting-purchase");
		expect(state.activeCardDraw?.summary).toContain("Drifted 3 sectors");
	});

	it("routes unpayable card fees into liquidation and keeps the phase after dismissal", () => {
		const base = withActive(createGame(2), { credits: 40 });
		const state = rollToCard(
			withDeckTop(base, "cosmic-anomaly", cardId("cosmic-anomaly", "Supernova Shockwave")),
			4,
			1,
			1,
		);

		expect(state.phase).toBe("awaiting-liquidation");
		expect(state.pendingDebt).toEqual({
			debtorId: 0,
			creditorId: null,
			amount: 100,
			reason: "Supernova Shockwave",
		});
		expect(state.activeCardDraw?.summary).toContain("liquidation required");

		const dismissed = dismissCard(state);
		expect(dismissed.activeCardDraw).toBeNull();
		expect(dismissed.phase).toBe("awaiting-liquidation");
	});

	it("blocks ending the turn until the drawn card is acknowledged", () => {
		const state = rollToCard(
			withDeckTop(createGame(2), "cosmic-anomaly", cardId("cosmic-anomaly", "Gravity Surge")),
			4,
			1,
			1,
		);
		expect(endTurn(state)).toBe(state);

		const dismissed = dismissCard(state);
		expect(dismissed.activeCardDraw).toBeNull();
		expect(endTurn(dismissed).currentPlayerIndex).toBe(1);
	});
});

describe("Escape Thrusters", () => {
	it("keeps the card in cargo instead of discarding it", () => {
		const state = rollToCard(
			withDeckTop(createGame(2), "subspace-transmission", ESCAPE_THRUSTERS_ID),
			11,
			1,
			1,
		);

		expect(getActivePlayer(state).heldCards).toEqual([ESCAPE_THRUSTERS_ID]);
		expect(state.activeCardDraw?.kept).toBe(true);
		expect(state.decks["subspace-transmission"].discardPile).not.toContain(ESCAPE_THRUSTERS_ID);
	});

	it("frees a trapped pilot for free and returns the card to the discard pile", () => {
		const held = withPlayers(createGame(2), (player) =>
			player.id === 0
				? {
						...player,
						position: 14,
						inBlackHole: true,
						blackHoleTurns: 2,
						heldCards: [ESCAPE_THRUSTERS_ID],
					}
				: player,
		);
		const freed = useEscapeThrusters(held);

		const player = getActivePlayer(freed);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.position).toBe(14);
		expect(player.credits).toBe(1500);
		expect(player.heldCards).toEqual([]);
		expect(freed.decks["subspace-transmission"].discardPile).toContain(ESCAPE_THRUSTERS_ID);
	});

	it("does nothing without a card or while not trapped", () => {
		const noCard = withPlayers(createGame(2), (player) => ({ ...player, inBlackHole: true }));
		expect(useEscapeThrusters(noCard)).toBe(noCard);

		const notTrapped = withPlayers(createGame(2), (player) =>
			player.id === 0 ? { ...player, heldCards: [ESCAPE_THRUSTERS_ID] } : player,
		);
		expect(useEscapeThrusters(notTrapped)).toBe(notTrapped);
	});
});
