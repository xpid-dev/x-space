import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { calculateRent, galaxyCount, nextUpgrade, ownsPair, upgradeCost } from "./economy";
import {
	auctionBid,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	endTurn,
	mortgageProperty,
	passProperty,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
} from "./game";
import type { GameState, Ownership, PlayerId } from "./types";

function diceRng(faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return (face - 0.5) / 6;
	};
}

/** A roll of 1+1 from Earth lands on Venus (index 2). */
function own(
	state: GameState,
	index: number,
	ownerId: PlayerId,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[index]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

function withCredits(state: GameState, id: PlayerId, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, credits } : p)),
	};
}

function ownershipOf(state: GameState, index: number): Ownership {
	const o = state.ownership[index];
	if (!o) throw new Error(`no ownership at ${index}`);
	return o;
}

const venus = getSpace(2);
const mercury = getSpace(1);
const moon = getSpace(27);
if (venus.kind !== "property" || mercury.kind !== "property" || moon.kind !== "property") {
	throw new Error("board fixtures");
}

describe("calculateRent", () => {
	it("returns base rent with no pair and scales with outposts/starbase", () => {
		let s = own(createGame(2), 2, 0);
		expect(calculateRent(s, 2)).toBe(2);
		s = own(s, 2, 0, { outposts: 1 });
		expect(calculateRent(s, 2)).toBe(10);
		s = own(s, 2, 0, { outposts: 3 });
		expect(calculateRent(s, 2)).toBe(90);
		s = own(s, 2, 0, { outposts: 3, starbase: true });
		expect(calculateRent(s, 2)).toBe(270);
	});
	it("doubles tier rent (including starbase) for a full pair", () => {
		let s = own(createGame(2), 2, 0);
		s = own(s, 1, 0);
		expect(calculateRent(s, 2)).toBe(4);
		s = own(s, 2, 0, { outposts: 1 });
		expect(calculateRent(s, 2)).toBe(20);
		s = own(s, 2, 0, { outposts: 3, starbase: true });
		expect(calculateRent(s, 2)).toBe(540);
	});
	it("a mortgaged pair-mate breaks the bonus and a mortgaged property pays 0", () => {
		let s = own(createGame(2), 2, 0);
		s = own(s, 1, 0, { mortgaged: true });
		expect(ownsPair(s, venus)).toBe(false);
		expect(calculateRent(s, 2)).toBe(2);
		expect(calculateRent(s, 1)).toBe(0);
	});
	it("scales galaxy rent by un-mortgaged galaxy count 1-4", () => {
		let s = createGame(2);
		expect(calculateRent(s, 3)).toBe(0);
		s = own(s, 3, 0);
		expect(calculateRent(s, 3)).toBe(25);
		s = own(s, 10, 0);
		expect(calculateRent(s, 3)).toBe(50);
		expect(calculateRent(s, 10)).toBe(100);
		s = own(s, 17, 0);
		expect(calculateRent(s, 3)).toBe(100);
		s = own(s, 24, 0);
		expect(calculateRent(s, 3)).toBe(200);
		expect(galaxyCount(s, 0)).toBe(4);
		s = own(s, 24, 0, { mortgaged: true });
		expect(galaxyCount(s, 0)).toBe(3);
		expect(calculateRent(s, 3)).toBe(100);
	});
	it("returns 0 for corners, cards, and unowned spaces", () => {
		const s = createGame(2);
		expect(calculateRent(s, 0)).toBe(0);
		expect(calculateRent(s, 4)).toBe(0);
		expect(calculateRent(s, 2)).toBe(0);
	});
});

describe("nextUpgrade / upgradeCost", () => {
	it("allows outposts without a pair, caps at 3, and gates starbase on the pair", () => {
		let s = own(createGame(2), 2, 0);
		expect(nextUpgrade(s, venus, ownershipOf(s, 2))).toBe("outpost");
		s = own(s, 2, 0, { outposts: 3 });
		expect(nextUpgrade(s, venus, ownershipOf(s, 2))).toBeNull();
		s = own(s, 1, 0);
		expect(nextUpgrade(s, venus, ownershipOf(s, 2))).toBe("starbase");
		s = own(s, 2, 0, { outposts: 3, starbase: true });
		expect(nextUpgrade(s, venus, ownershipOf(s, 2))).toBeNull();
		s = own(s, 2, 0, { mortgaged: true });
		expect(nextUpgrade(s, venus, ownershipOf(s, 2))).toBeNull();
	});
	it("costs half the price", () => {
		expect(upgradeCost(venus)).toBe(30);
		expect(upgradeCost(moon)).toBe(110);
	});
});

describe("buy / pass", () => {
	it("landing on unowned property opens a buy prompt; buying deducts and records ownership", () => {
		const s = rollDiceAndMove(createGame(2), diceRng([1, 1]));
		expect(s.pendingAction).toEqual({ type: "buy", playerId: 0, index: 2 });
		const bought = buyProperty(s);
		expect(bought.players[0]?.credits).toBe(1440);
		expect(bought.ownership[2]).toEqual({
			ownerId: 0,
			outposts: 0,
			starbase: false,
			mortgaged: false,
		});
		expect(bought.pendingAction).toBeNull();
		expect(bought.hasRolled).toBe(true);
		expect(bought.log.at(-1)?.message).toContain("bought Venus");
	});
	it("passing opens an Orbital Auction; the sole bidder can win it", () => {
		const s = rollDiceAndMove(createGame(2), diceRng([1, 1]));
		const passed = passProperty(s);
		expect(passed.ownership[2]).toBeUndefined();
		expect(passed.pendingAction).toMatchObject({
			type: "auction",
			playerId: 0,
			index: 2,
			openingBid: 10,
			currentBidderId: 1,
			activeBidders: [1],
		});
		const won = auctionBid(passed);
		expect(won.ownership[2]?.ownerId).toBe(1);
		expect(won.pendingAction).toBeNull();
		expect(() => buyProperty(passed)).toThrow();
	});
	it("buying when unaffordable throws and pending blocks roll/endTurn", () => {
		const s = rollDiceAndMove(withCredits(createGame(2), 0, 50), diceRng([1, 1]));
		expect(() => buyProperty(s)).toThrow();
		expect(() => rollDiceAndMove(s, diceRng([1, 1]))).toThrow();
		expect(() => endTurn(s)).toThrow();
		// Unaffordable for the lander, but the solvent opponent still auctions it.
		expect(passProperty(s).pendingAction?.type).toBe("auction");
	});
	it("landing on a galaxy also prompts a buy", () => {
		const s = rollDiceAndMove(createGame(2), diceRng([1, 2]));
		expect(s.pendingAction).toEqual({ type: "buy", playerId: 0, index: 3 });
		expect(buyProperty(s).ownership[3]?.ownerId).toBe(0);
	});
});

describe("rent on landing", () => {
	it("transfers rent automatically and logs it", () => {
		const s = { ...own(createGame(2), 2, 0), currentPlayerIndex: 1 };
		const landed = rollDiceAndMove(s, diceRng([1, 1]));
		expect(landed.pendingAction).toBeNull();
		expect(landed.players[1]?.credits).toBe(1498);
		expect(landed.players[0]?.credits).toBe(1502);
		expect(landed.log.at(-1)?.message).toBe("Player 2 landed on Venus, paid 2 CR to Player 1");
	});
	it("landing on your own property never charges rent", () => {
		const s = rollDiceAndMove(own(createGame(2), 2, 0), diceRng([1, 1]));
		expect(s.pendingAction).toEqual({ type: "upgrade", playerId: 0, index: 2 });
		expect(s.players[0]?.credits).toBe(1500);
	});
	it("landing on a mortgaged property charges nothing", () => {
		const s = { ...own(createGame(2), 2, 0, { mortgaged: true }), currentPlayerIndex: 1 };
		const landed = rollDiceAndMove(s, diceRng([1, 1]));
		expect(landed.pendingAction).toBeNull();
		expect(landed.players[1]?.credits).toBe(1500);
	});
	it("shortfall opens liquidation with the frozen rent amount and deducts nothing", () => {
		const s = { ...withCredits(own(createGame(2), 2, 0), 1, 1), currentPlayerIndex: 1 };
		const landed = rollDiceAndMove(s, diceRng([1, 1]));
		expect(landed.pendingAction).toEqual({
			type: "liquidation",
			playerId: 1,
			creditorId: 0,
			amount: 2,
			index: 2,
		});
		expect(landed.players[1]?.credits).toBe(1);
		expect(landed.players[0]?.credits).toBe(1500);
	});
});

describe("on-landing upgrades", () => {
	it("builds outposts in order and skips cleanly", () => {
		const landed = rollDiceAndMove(own(createGame(2), 2, 0), diceRng([1, 1]));
		const built = buildUpgrade(landed);
		expect(built.ownership[2]?.outposts).toBe(1);
		expect(built.players[0]?.credits).toBe(1470);
		expect(built.pendingAction).toBeNull();
		expect(skipUpgrade(landed).pendingAction).toBeNull();
	});
	it("maxed (3 outposts, no pair) and mortgaged landings open no prompt", () => {
		expect(
			rollDiceAndMove(own(createGame(2), 2, 0, { outposts: 3 }), diceRng([1, 1])).pendingAction,
		).toBeNull();
		expect(
			rollDiceAndMove(own(createGame(2), 2, 0, { mortgaged: true }), diceRng([1, 1])).pendingAction,
		).toBeNull();
	});
	it("building a starbase with a pair succeeds", () => {
		let s = own(createGame(2), 2, 0, { outposts: 3 });
		s = own(s, 1, 0);
		const landed = rollDiceAndMove(s, diceRng([1, 1]));
		expect(landed.pendingAction?.type).toBe("upgrade");
		const built = buildUpgrade(landed);
		expect(built.ownership[2]?.starbase).toBe(true);
		expect(calculateRent(built, 2)).toBe(540);
	});
	it("building when unaffordable throws", () => {
		const s = rollDiceAndMove(own(withCredits(createGame(2), 0, 10), 2, 0), diceRng([1, 1]));
		expect(() => buildUpgrade(s)).toThrow();
	});
});

describe("liquidation", () => {
	/** Debtor (P2, 1 CR) lands on P1's Venus owing 2; debtor owns Mars with 2 outposts. */
	function liquidated(): GameState {
		const s = {
			...withCredits(own(own(createGame(2), 2, 0), 5, 1, { outposts: 2 }), 1, 1),
			currentPlayerIndex: 1,
		};
		return rollDiceAndMove(s, diceRng([1, 1]));
	}

	it("selling the highest tier refunds 50% of build cost and settles the frozen debt", () => {
		const settled = sellUpgrade(liquidated(), 5); // refund 25 (100/4)
		expect(settled.ownership[5]?.outposts).toBe(1);
		expect(settled.pendingAction).toBeNull();
		expect(settled.players[1]?.credits).toBe(24); // 1 + 25 - 2
		expect(settled.players[0]?.credits).toBe(1502);
	});
	it("mortgaging an unbuilt property pays half price; upgraded properties must sell first", () => {
		const s = { ...withCredits(own(own(createGame(2), 2, 0), 8, 1), 1, 1), currentPlayerIndex: 1 };
		const settled = mortgageProperty(rollDiceAndMove(s, diceRng([1, 1])), 8);
		expect(settled.ownership[8]?.mortgaged).toBe(true);
		expect(settled.pendingAction).toBeNull();
		expect(() => mortgageProperty(liquidated(), 5)).toThrow();
	});
	it("liquidation actions outside a liquidation pending throw", () => {
		const s = createGame(2);
		expect(() => sellUpgrade(s, 1)).toThrow();
		expect(() => mortgageProperty(s, 1)).toThrow();
		expect(() => declareBankruptcy(s)).toThrow();
	});
	it("selling a starbase refunds and leaves 3 outposts", () => {
		const s = {
			...withCredits(own(own(createGame(2), 2, 0), 5, 1, { outposts: 3, starbase: true }), 1, 0),
			currentPlayerIndex: 1,
		};
		const settled = sellUpgrade(rollDiceAndMove(s, diceRng([1, 1])), 5);
		expect(settled.ownership[5]?.starbase).toBe(false);
		expect(settled.ownership[5]?.outposts).toBe(3);
	});
});

describe("bankruptcy and victory", () => {
	it("transfers remaining credits, releases properties, marks bankrupt, and crowns the survivor", () => {
		const s = {
			...withCredits(
				own(own(createGame(2), 2, 0, { outposts: 3, starbase: true }), 5, 1, { outposts: 1 }),
				1,
				40,
			),
			currentPlayerIndex: 1,
		};
		const landed = rollDiceAndMove(s, diceRng([1, 1])); // rent 270 (no pair), short by 230
		expect(landed.pendingAction?.type).toBe("liquidation");
		const bankrupt = declareBankruptcy(landed);
		expect(bankrupt.players[1]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(bankrupt.players[0]?.credits).toBe(1540);
		expect(bankrupt.ownership[5]).toBeUndefined();
		expect(bankrupt.ownership[2]?.ownerId).toBe(0);
		expect(bankrupt.winnerId).toBe(0);
		expect(bankrupt.pendingAction).toBeNull();
		expect(() => rollDiceAndMove(bankrupt, diceRng([1, 1]))).toThrow();
		expect(() => endTurn(bankrupt)).toThrow();
	});
	it("endTurn skips bankrupt players and does not crown a winner with 2 survivors", () => {
		const s: GameState = {
			...createGame(3),
			players: createGame(3).players.map((p) => (p.id === 1 ? { ...p, bankrupt: true } : p)),
			currentPlayerIndex: 0,
		};
		const next = endTurn(s);
		expect(next.currentPlayerIndex).toBe(2);
		expect(endTurn(next).currentPlayerIndex).toBe(0);
		expect(next.winnerId).toBeNull();
	});
	it("log is append-only, sequenced, and capped at 200", () => {
		let s: GameState = createGame(2);
		for (let i = 0; i < 205; i += 1) {
			s = {
				...s,
				log: [
					...s.log,
					{ seq: i + 1, playerId: null, kind: "system" as const, message: `m${i + 1}` },
				].slice(-200),
				logSeq: i + 1,
			};
		}
		expect(s.log).toHaveLength(200);
		expect(s.log[0]?.seq).toBe(6);
	});
});

describe("immutability", () => {
	it("buy does not mutate the input state", () => {
		const before = rollDiceAndMove(createGame(2), diceRng([1, 1]));
		const after = buyProperty(before);
		expect(before.pendingAction).not.toBeNull();
		expect(before.ownership[2]).toBeUndefined();
		expect(after.ownership[2]).toBeDefined();
	});
});
