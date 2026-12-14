import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX, EARTH_GRANT, STARTING_CREDITS } from "./board";
import {
	applyCardDraw,
	COSMIC_CARD_IDS,
	COSMIC_CARDS,
	createDecks,
	dismissCard,
	drawFromDeck,
	ESCAPE_THRUSTER_IDS,
	getCard,
	hasEscapeThrusters,
	SUBSPACE_CARD_IDS,
	SUBSPACE_CARDS,
	setDeckOrder,
	shuffleDeck,
	useEscapeThrusters,
} from "./cards";
import { buyProperty, passPurchase } from "./economy";
import { createGame, rollDiceAndMove } from "./game";
import type { CardId, GameState, Holding, Player } from "./types";

function seededRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 0x100000000;
	};
}

function setHolding(state: GameState, spaceIndex: number, holding: Holding): GameState {
	return {
		...state,
		holdings: state.holdings.map((current, index) => (index === spaceIndex ? holding : current)),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	upgrades = 0,
	mortgaged = false,
): GameState {
	return setHolding(state, spaceIndex, { ownerId, upgrades, mortgaged });
}

function withPlayer(state: GameState, playerIndex: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === playerIndex ? { ...player, ...patch } : player,
		),
	};
}

function stack(state: GameState, deck: "cosmic-anomaly" | "subspace-transmission", ids: CardId[]) {
	return { ...state, decks: setDeckOrder(state.decks, deck, ids) };
}

function drawCosmic(state: GameState, cardId: CardId): GameState {
	return applyCardDraw(stack(state, "cosmic-anomaly", [cardId]), 0, "cosmic-anomaly").state;
}

function drawSubspace(state: GameState, cardId: CardId): GameState {
	return applyCardDraw(stack(state, "subspace-transmission", [cardId]), 0, "subspace-transmission")
		.state;
}

describe("card decks", () => {
	it("defines 12–16 unique cards in each deck with required archetypes", () => {
		expect(COSMIC_CARDS.length).toBeGreaterThanOrEqual(12);
		expect(COSMIC_CARDS.length).toBeLessThanOrEqual(16);
		expect(SUBSPACE_CARDS.length).toBeGreaterThanOrEqual(12);
		expect(SUBSPACE_CARDS.length).toBeLessThanOrEqual(16);
		expect(new Set(COSMIC_CARD_IDS).size).toBe(COSMIC_CARD_IDS.length);
		expect(new Set(SUBSPACE_CARD_IDS).size).toBe(SUBSPACE_CARD_IDS.length);

		for (const card of COSMIC_CARDS) expect(card.deck).toBe("cosmic-anomaly");
		for (const card of SUBSPACE_CARDS) expect(card.deck).toBe("subspace-transmission");

		const cosmicTitles = COSMIC_CARDS.map((card) => card.title);
		expect(cosmicTitles).toContain("Gravity Surge");
		expect(cosmicTitles).toContain("Solar Flare");
		expect(cosmicTitles).toContain("Hyperjump");

		const subspaceTitles = SUBSPACE_CARDS.map((card) => card.title);
		expect(subspaceTitles).toContain("Mining Dividend");
		expect(subspaceTitles).toContain("Escape Thrusters");
		expect(subspaceTitles).toContain("Hull Repair");
	});

	it("shuffles deterministically with an injected RNG and preserves every card", () => {
		const first = createDecks(seededRng(42));
		const second = createDecks(seededRng(42));
		expect(first).toEqual(second);
		expect([...first["cosmic-anomaly"].draw].sort()).toEqual([...COSMIC_CARD_IDS].sort());
		expect([...first["subspace-transmission"].draw].sort()).toEqual([...SUBSPACE_CARD_IDS].sort());
		expect(first["cosmic-anomaly"].discard).toEqual([]);
		expect(first["subspace-transmission"].discard).toEqual([]);

		const reverse = shuffleDeck([1, 2, 3, 4], () => 0.999999);
		expect(reverse).toEqual([1, 2, 3, 4]);
		const swap = shuffleDeck([1, 2], () => 0);
		expect(swap).toEqual([2, 1]);
	});

	it("draws without replacement and reshuffles the discard pile when exhausted", () => {
		let state = createGame(2, { rng: seededRng(7) });
		state = withPlayer(state, 0, { credits: 100000 });
		state = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, credits: 100000 } : player,
			),
		};
		const ordered = [...COSMIC_CARD_IDS];
		state = stack(state, "cosmic-anomaly", ordered);

		const firstCycle: CardId[] = [];
		for (let i = 0; i < COSMIC_CARD_IDS.length; i++) {
			const result = applyCardDraw(state, 0, "cosmic-anomaly", seededRng(99));
			state = result.state;
			firstCycle.push(result.draw.cardId);
			expect(result.draw.reshuffled).toBe(false);
		}
		expect(firstCycle).toEqual(ordered);
		expect(new Set(firstCycle).size).toBe(ordered.length);
		expect(state.decks["cosmic-anomaly"].draw).toHaveLength(0);
		expect(state.decks["cosmic-anomaly"].discard).toHaveLength(ordered.length);

		const next = applyCardDraw(state, 0, "cosmic-anomaly", seededRng(99));
		expect(next.draw.reshuffled).toBe(true);
		expect(next.draw.deckRemaining).toBe(ordered.length - 1);
		expect(ordered).toContain(next.draw.cardId);
		expect(next.state.decks["cosmic-anomaly"].discard).toEqual([next.draw.cardId]);

		const cycleTwo: CardId[] = [next.draw.cardId];
		state = next.state;
		for (let i = 1; i < ordered.length; i++) {
			const result = applyCardDraw(state, 0, "cosmic-anomaly", seededRng(123));
			state = result.state;
			cycleTwo.push(result.draw.cardId);
		}
		expect(new Set(cycleTwo).size).toBe(ordered.length);
	});

	it("keeps Escape Thrusters out of the discard pile until used", () => {
		let state = createGame(2, { rng: seededRng(11) });
		state = withPlayer(state, 0, { credits: 100000, position: 0 });
		state = stack(state, "subspace-transmission", [...SUBSPACE_CARD_IDS]);

		for (let i = 0; i < SUBSPACE_CARD_IDS.length; i++) {
			state = applyCardDraw(state, 0, "subspace-transmission", seededRng(5)).state;
		}
		const player = state.players[0];
		expect(player?.keptCards).toHaveLength(ESCAPE_THRUSTER_IDS.length);
		if (!player) throw new Error("Expected Player 1 to exist");
		expect(hasEscapeThrusters(player)).toBe(true);
		expect(state.decks["subspace-transmission"].draw).toHaveLength(0);
		expect(state.decks["subspace-transmission"].discard).toHaveLength(
			SUBSPACE_CARD_IDS.length - ESCAPE_THRUSTER_IDS.length,
		);

		const next = drawFromDeck(state.decks, "subspace-transmission", seededRng(8));
		expect(next.reshuffled).toBe(true);
		expect((ESCAPE_THRUSTER_IDS as readonly string[]).includes(next.cardId)).toBe(false);
	});

	it("uses a held Escape Thrusters card to leave the Black Hole free", () => {
		let state = createGame(2, { rng: seededRng(3) });
		state = withPlayer(state, 0, {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 2,
			keptCards: ["subspace-thrusters-a"],
		});
		state = {
			...state,
			decks: {
				...state.decks,
				"subspace-transmission": { draw: [], discard: [] },
			},
		};
		const freed = useEscapeThrusters(state);
		const player = freed.players[0];
		expect(player).toMatchObject({
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			keptCards: [],
		});
		expect(freed.decks["subspace-transmission"].discard).toEqual(["subspace-thrusters-a"]);
		expect(useEscapeThrusters(freed)).toBe(freed);

		const notTrapped = withPlayer(state, 0, {
			inBlackHole: false,
			position: 0,
			keptCards: ["subspace-thrusters-a"],
		});
		expect(useEscapeThrusters(notTrapped)).toBe(notTrapped);

		const emptyHand = withPlayer(state, 0, { keptCards: [] });
		expect(useEscapeThrusters(emptyHand)).toBe(emptyHand);
	});
});

describe("card effects", () => {
	it("applies collect, flat fee, and insufficient-fee debt", () => {
		const collected = drawCosmic(createGame(2), "cosmic-plasma-windfall");
		expect(collected.players[0]?.credits).toBe(STARTING_CREDITS + 120);
		expect(collected.pendingCard).toMatchObject({
			cardId: "cosmic-plasma-windfall",
			creditsDelta: 120,
			kept: false,
		});

		const paid = drawSubspace(createGame(2), "subspace-hull-repair");
		expect(paid.players[0]?.credits).toBe(STARTING_CREDITS - 50);
		expect(paid.pending).toBeNull();

		const broke = withPlayer(createGame(2), 0, { credits: 10 });
		const debt = drawSubspace(broke, "subspace-hull-repair");
		expect(debt.players[0]?.credits).toBe(10);
		expect(debt.pending).toMatchObject({
			kind: "debt",
			playerId: 0,
			creditorId: null,
			amount: 50,
			reason: "fee",
		});
		expect(debt.pendingCard?.outcome).toContain("Owes 50 CR");
		expect(debt.pendingCard?.creditsDelta).toBe(0);
	});

	it("charges per upgrade tier, per holding, and per galaxy", () => {
		let flareState = createGame(2);
		flareState = own(flareState, 5, 0, 2);
		flareState = own(flareState, 6, 0, 1);
		const flare = drawCosmic(flareState, "cosmic-solar-flare");
		expect(flare.players[0]?.credits).toBe(STARTING_CREDITS - 75);
		expect(flare.pendingCard?.outcome).toContain("3 upgrade tiers");

		let pulseState = createGame(2);
		pulseState = own(pulseState, 5, 0);
		pulseState = own(pulseState, 3, 0);
		pulseState = own(pulseState, 10, 1);
		const pulse = drawCosmic(pulseState, "cosmic-em-pulse");
		expect(pulse.players[0]?.credits).toBe(STARTING_CREDITS - 40);
		expect(pulse.players[1]?.credits).toBe(STARTING_CREDITS);

		let tollState = createGame(2);
		tollState = own(tollState, 3, 0);
		tollState = own(tollState, 10, 0);
		tollState = own(tollState, 5, 0);
		const toll = drawCosmic(tollState, "cosmic-galaxy-toll");
		expect(toll.players[0]?.credits).toBe(STARTING_CREDITS - 60);

		const noToll = drawCosmic(createGame(2), "cosmic-galaxy-toll");
		expect(noToll.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(noToll.pendingCard?.outcome).toContain("No Warp Gates");
	});

	it("grants credits per holding", () => {
		let state = createGame(2);
		state = own(state, 5, 0);
		state = own(state, 3, 0);
		state = own(state, 10, 1);
		const manifest = drawSubspace(state, "subspace-shipping-manifest");
		expect(manifest.players[0]?.credits).toBe(STARTING_CREDITS + 60);
		expect(manifest.pendingCard?.outcome).toContain("2 holdings");
	});

	it("applies Gravity Surge by sending the pilot into the Event Horizon", () => {
		let state = createGame(2, { rng: seededRng(2) });
		state = stack(state, "cosmic-anomaly", ["cosmic-gravity-surge"]);
		// Position 2 + [1,1] = space 4 (Cosmic Anomaly).
		state = withPlayer(state, 0, { position: 2 });
		const next = rollDiceAndMove(state, { dice: [1, 1] });
		const player = next.players[0];
		expect(player?.position).toBe(BLACK_HOLE_INDEX);
		expect(player?.inBlackHole).toBe(true);
		expect(next.lastMove).toMatchObject({
			to: BLACK_HOLE_INDEX,
			enteredBlackHole: true,
			path: [3, 4, BLACK_HOLE_INDEX],
		});
		expect(next.pendingCard).toMatchObject({
			cardId: "cosmic-gravity-surge",
			movement: { from: 4, to: BLACK_HOLE_INDEX, mode: "teleport" },
		});
		expect(next.turnPhase).toBe("end");
		expect(dismissCard(next).pendingCard).toBeNull();
	});

	it("applies Hyperjump to The Moon and defers the landing purchase until dismissal", () => {
		let state = createGame(2);
		state = stack(state, "cosmic-anomaly", ["cosmic-hyperjump"]);
		state = withPlayer(state, 0, { position: 4 });
		const result = applyCardDraw(state, 0, "cosmic-anomaly");
		expect(result.state.players[0]?.position).toBe(27);
		expect(result.state.pending).toMatchObject({
			kind: "buy",
			playerId: 0,
			spaceIndex: 27,
			price: 400,
		});
		expect(result.draw.movement).toMatchObject({ from: 4, to: 27, mode: "advance" });
		expect(result.draw.outcome).toContain("The Moon (27)");
		expect(result.draw.outcome).toContain("purchase decision follows");
		expect(result.state.pendingCard?.cardId).toBe("cosmic-hyperjump");

		const dismissed = dismissCard(result.state);
		expect(dismissed.pendingCard).toBeNull();
		expect(dismissed.pending?.kind).toBe("buy");
		const bought = buyProperty(dismissed);
		expect(bought.holdings[27]?.ownerId).toBe(0);
		expect(bought.players[0]?.credits).toBe(STARTING_CREDITS - 400);
	});

	it("applies Quantum Rift teleport with the Earth Mission Grant", () => {
		let state = createGame(2);
		state = withPlayer(state, 0, { position: 10 });
		const next = drawCosmic(state, "cosmic-quantum-rift");
		expect(next.players[0]?.position).toBe(0);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(next.pendingCard?.creditsDelta).toBe(EARTH_GRANT);
		expect(next.pendingCard?.outcome).toContain("Mission Grant");
	});

	it("applies Subspace Relay advance to Earth with the Earth Grant", () => {
		let state = createGame(2);
		state = withPlayer(state, 0, { position: 11 });
		const next = drawSubspace(state, "subspace-relay-beacon");
		expect(next.players[0]?.position).toBe(0);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(next.pendingCard?.movement).toMatchObject({
			from: 11,
			to: 0,
			mode: "advance",
		});
	});

	it("resolves landing rent and hostile takeover prompts when a card moves the pilot", () => {
		let rentState = createGame(2);
		rentState = own(rentState, 22, 1);
		const rogue = drawCosmic(rentState, "cosmic-rogue-beacon");
		expect(rogue.players[0]?.position).toBe(22);
		expect(rogue.players[0]?.credits).toBe(STARTING_CREDITS - 30);
		expect(rogue.players[1]?.credits).toBe(STARTING_CREDITS + 30);
		expect(rogue.pendingCard?.outcome).toContain("Paid 30 CR rent to Player 2");

		let takeoverState = createGame(2, { modifiers: { hostileTakeover: true } });
		takeoverState = own(takeoverState, 22, 1);
		const takeover = drawCosmic(takeoverState, "cosmic-rogue-beacon");
		expect(takeover.pending).toMatchObject({
			kind: "takeover",
			playerId: 0,
			spaceIndex: 22,
			ownerId: 1,
			price: 600,
		});
		expect(takeover.pendingCard?.outcome).toContain("Hostile takeover available");
	});

	it("keeps Escape Thrusters in the pilot's cargo and marks the draw as kept", () => {
		const state = drawSubspace(createGame(2), "subspace-thrusters-a");
		expect(state.players[0]?.keptCards).toEqual(["subspace-thrusters-a"]);
		expect(state.decks["subspace-transmission"].discard).toEqual([]);
		expect(state.pendingCard).toMatchObject({
			cardId: "subspace-thrusters-a",
			kept: true,
		});
		expect(state.pendingCard?.outcome).toContain("Kept Escape Thrusters");
	});

	it("exposes a definition for every card with copy and an icon", () => {
		for (const id of [...COSMIC_CARD_IDS, ...SUBSPACE_CARD_IDS]) {
			const card = getCard(id);
			expect(card.id).toBe(id);
			expect(card.title.length).toBeGreaterThan(0);
			expect(card.text.length).toBeGreaterThan(0);
			expect(card.flavor.length).toBeGreaterThan(0);
			expect(card.icon.length).toBeGreaterThan(0);
		}
	});

	it("dismissCard is a no-op when no card is pending", () => {
		const state = createGame(2);
		expect(dismissCard(state)).toBe(state);
	});

	it("passes a pending buy after a movement card when declined", () => {
		let state = createGame(2);
		state = stack(state, "cosmic-anomaly", ["cosmic-hyperjump"]);
		state = withPlayer(state, 0, { position: 4 });
		const drawn = applyCardDraw(state, 0, "cosmic-anomaly").state;
		const passed = passPurchase(dismissCard(drawn));
		expect(passed.pending).toBeNull();
		expect(passed.holdings[27]?.ownerId).toBeNull();
	});
});
