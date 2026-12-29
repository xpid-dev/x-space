import { describe, expect, it } from "vitest";
import { declineTakeover } from "./debt";
import { getLandingDecision, netWorth, takeoverOffer, takeoverSpace } from "./economy";
import { createGame, rollDiceAndMove } from "./game";
import type { GameState, Ownership, PlayerState } from "./types";

/**
 * Milestone 3 Fast-Pace Modifiers: Hostile Takeover (offer/accept/decline/
 * eligibility) plus the net-worth math behind the Turn Limit finish.
 * Board facts: Mercury(1) 60, Venus(2) 100 → base rent 10; takeover = 2× price.
 */

function place(
	state: GameState,
	playerId: string,
	pos: number,
	extra: Partial<PlayerState> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos, ...extra } : p)),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: string,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

function withTakeover(state: GameState): GameState {
	return { ...state, modifiers: { ...state.modifiers, hostileTakeover: true } };
}

/** p1 (active) stands on Venus, owned by p2 with deep pockets. */
function venusScenario(patch: Partial<Ownership> = {}): GameState {
	const state = createGame(2);
	return withTakeover(own(place(state, "p1", 2), 2, "p2", { ...patch }));
}

describe("hostile takeover eligibility", () => {
	it("is off by default: no offer, rent charged as usual", () => {
		const state = own(place(createGame(2), "p1", 2), 2, "p2");
		expect(state.modifiers.hostileTakeover).toBe(false);
		expect(takeoverOffer(state)).toBeNull();
		expect(getLandingDecision(state)).toBeNull();
	});

	it("offers 2× base price on an opponent's un-upgraded planet", () => {
		const offer = takeoverOffer(venusScenario());
		expect(offer).not.toBeNull();
		expect(offer?.spaceIndex).toBe(2);
		expect(offer?.ownerId).toBe("p2");
		expect(offer?.price).toBe(200); // Venus 100 × 2
		expect(getLandingDecision(venusScenario())?.kind).toBe("takeover");
	});

	it("never offers mortgaged, upgraded, own, or galaxy spaces", () => {
		expect(takeoverOffer(venusScenario({ mortgaged: true }))).toBeNull();
		expect(takeoverOffer(venusScenario({ outposts: 1 }))).toBeNull();
		expect(takeoverOffer(venusScenario({ starbase: true }))).toBeNull();
		// Own property: p1 stands on Mercury they own.
		const self = withTakeover(own(place(createGame(2), "p1", 1), 1, "p1"));
		expect(takeoverOffer(self)).toBeNull();
		// Galaxy (3) is takeover-immune.
		const galaxy = withTakeover(own(place(createGame(2), "p1", 3), 3, "p2"));
		expect(takeoverOffer(galaxy)).toBeNull();
	});
});

describe("hostile takeover resolution", () => {
	it("the roll pipeline defers rent while an offer stands", () => {
		const state = place(venusScenario(), "p1", 0); // roll [1,1] → Venus
		const res = rollDiceAndMove(state, [1, 1]);
		expect(res.events.some((e) => e.type === "rent-charged")).toBe(false);
		expect(res.state.pendingDebt).toBeNull();
		expect(res.state.players.find((p) => p.id === "p1")?.credits).toBe(
			state.players.find((p) => p.id === "p1")?.credits,
		);
		expect(getLandingDecision(res.state)?.kind).toBe("takeover");
	});

	it("accepting pays the owner 2× and transfers the planet", () => {
		const state = venusScenario();
		const res = takeoverSpace(state, 2);
		const p1 = res.state.players.find((p) => p.id === "p1");
		const p2 = res.state.players.find((p) => p.id === "p2");
		expect(p1?.credits).toBe(1500 - 200);
		expect(p2?.credits).toBe(1500 + 200);
		expect(res.state.ownership[2]?.ownerId).toBe("p1");
		expect(res.events.some((e) => e.type === "takeover")).toBe(true);
		expect(p1?.pos).toBe(2); // seized in place
	});

	it("declining charges the deferred rent instead", () => {
		const state = venusScenario();
		const res = declineTakeover(state);
		const p1 = res.state.players.find((p) => p.id === "p1");
		expect(res.events.some((e) => e.type === "rent-charged")).toBe(true);
		expect(p1?.credits).toBe(1500 - 10); // Venus base rent
		expect(res.state.ownership[2]?.ownerId).toBe("p2"); // still the owner's
	});

	it("refuses seizure without credits and offers nowhere else", () => {
		const poor = {
			...venusScenario(),
			players: venusScenario().players.map((p) => (p.id === "p1" ? { ...p, credits: 100 } : p)),
		};
		expect(() => takeoverSpace(poor, 2)).toThrow(/insufficient/);
		expect(() => takeoverSpace(createGame(2), 2)).toThrow(/no takeover offer/);
		expect(() => declineTakeover(createGame(2))).toThrow(/no takeover offer/);
	});
});

describe("net worth (turn limit scoring)", () => {
	it("counts credits plus base prices, mortgaged included, structures ignored", () => {
		let state = createGame(2);
		state = own(state, 1, "p1", { outposts: 2 }); // 60, structures ignored
		state = own(state, 2, "p1", { mortgaged: true }); // 100, mortgaged still counts
		expect(netWorth(state, "p1")).toBe(1500 + 60 + 100);
		expect(netWorth(state, "p2")).toBe(1500);
	});
});
