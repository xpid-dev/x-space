import { describe, expect, it } from "vitest";
import { type AiAction, chooseAiAction, evaluateAiTrade } from "./ai";
import { spaceAt } from "./board";
import { cardsForDeck, seededRng } from "./cards";
import { isPurchasable, netWorth } from "./economy";
import {
	acceptTakeover,
	acceptTrade,
	acknowledgeCard,
	auctionBid,
	auctionDropOut,
	auctionMinBid,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineTakeover,
	declineTrade,
	declineUpgrade,
	endTurn,
	mortgage,
	passProperty,
	payBlackHoleEscape,
	proposeTrade,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { GameState, PlayerConfig, SpeedModifiers, TradeOffer } from "./types";

/** Diagnosis-only fail-fast ceiling — a hit means the sim deadlocked. */
const MAX_STEPS = 8000;

type Profile = "human" | "conservative" | "aggressive";
type AuctionPolicy = "all-drop" | "human-min-bid" | "ai-or-drop";

interface SimResult {
	winnerId: string | null;
	rounds: number;
	turns: number;
	finalCredits: number[];
}

const PHASE_PENDING: Record<GameState["phase"], string | null> = {
	awaitingRoll: null,
	awaitingBuy: "buy",
	awaitingUpgrade: "upgrade",
	awaitingCard: null,
	awaitingAuction: "auction",
	awaitingTakeover: "takeover",
	awaitingLiquidation: "liquidation",
	awaitingEndTurn: null,
	gameOver: null,
};

function configs(profiles: Profile[]): PlayerConfig[] {
	const base = [
		{ name: "P0", hull: "vanguard" as const, color: "#4be1ff" },
		{ name: "P1", hull: "cassini" as const, color: "#ffb84d" },
		{ name: "P2", hull: "helios" as const, color: "#4fe3a5" },
		{ name: "P3", hull: "aegis" as const, color: "#c59bff" },
	];
	return base.slice(0, profiles.length).map((c, i) => ({
		...c,
		controller: profiles[i] === "human" ? ("human" as const) : ("ai" as const),
		aiProfile: profiles[i] === "human" ? null : (profiles[i] as "conservative" | "aggressive"),
	}));
}

function checkInvariants(state: GameState): void {
	for (const p of state.players) {
		expect(Number.isFinite(p.credits)).toBe(true);
		expect(p.credits).toBeGreaterThanOrEqual(0);
		expect(p.position).toBeGreaterThanOrEqual(0);
		expect(p.position).toBeLessThan(28);
	}
	expect(state.currentPlayerIndex).toBeGreaterThanOrEqual(0);
	expect(state.currentPlayerIndex).toBeLessThan(state.players.length);
	const pendingKind = state.pendingAction ? state.pendingAction.kind : null;
	// A card debt queues a liquidation pendingAction while still awaitingCard.
	if (state.phase === "awaitingCard") {
		expect([null, "liquidation"]).toContain(pendingKind);
	} else {
		expect(pendingKind).toBe(PHASE_PENDING[state.phase]);
	}
	if (state.pendingTrade) {
		expect(["awaitingRoll", "awaitingEndTurn"]).toContain(state.phase);
	}
	for (const key of Object.keys(state.ownership)) {
		const idx = Number(key);
		expect(Number.isInteger(idx)).toBe(true);
		expect(isPurchasable(spaceAt(idx))).toBe(true);
	}
	// Deck invariant: draw + discard (+ a held Escape Thrusters) is exactly
	// the deck's card set — cards are never duplicated or lost.
	for (const deck of ["anomaly", "subspace"] as const) {
		const d = state.decks[deck];
		const held =
			deck === "subspace" && state.players.some((p) => p.hasEscapeThrusters)
				? ["escape-thrusters"]
				: [];
		expect([...d.drawPile, ...d.discardPile, ...held].sort()).toEqual(
			cardsForDeck(deck)
				.map((c) => c.id)
				.sort(),
		);
	}
}

function applyAi(
	state: GameState,
	action: AiAction,
	rng: () => number,
	cardRng: () => number,
): GameState {
	let next: GameState;
	switch (action.kind) {
		case "roll": {
			const dice = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)] as const;
			next = rollDiceAndMove(state, dice, undefined, cardRng);
			break;
		}
		case "payFuel":
			next = payBlackHoleEscape(state);
			break;
		case "acknowledgeCard":
			next = acknowledgeCard(state);
			break;
		case "endTurn":
			next = endTurn(state);
			break;
		case "buy":
			next = buyProperty(state, action.spaceIndex);
			break;
		case "pass":
			next = passProperty(state, action.spaceIndex);
			break;
		case "build":
			next = buildUpgrade(state, action.spaceIndex);
			break;
		case "declineUpgrade":
			next = declineUpgrade(state, action.spaceIndex);
			break;
		case "acceptTakeover":
			next = acceptTakeover(state, action.spaceIndex);
			break;
		case "declineTakeover":
			next = declineTakeover(state, action.spaceIndex);
			break;
		case "liquidate": {
			const level = state.ownership[action.spaceIndex]?.upgradeLevel ?? 0;
			next = level > 0 ? sellUpgrade(state, action.spaceIndex) : mortgage(state, action.spaceIndex);
			break;
		}
		case "declareBankruptcy":
			next = declareBankruptcy(state);
			break;
		case "auctionBid":
			next = auctionBid(state, action.amount);
			break;
		case "auctionDrop":
			next = auctionDropOut(state);
			break;
	}
	if (next === state)
		throw new Error(`AI action ${JSON.stringify(action)} no-op in ${state.phase}`);
	return next;
}

function applyHuman(state: GameState, rng: () => number, cardRng: () => number): GameState {
	const player = state.players[state.currentPlayerIndex];
	switch (state.phase) {
		case "awaitingRoll": {
			if (player?.inBlackHole && player.credits >= 50) {
				const next = payBlackHoleEscape(state);
				if (next !== state) return next;
			}
			return rollDiceAndMove(
				state,
				[1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)],
				undefined,
				cardRng,
			);
		}
		case "awaitingBuy": {
			const p = state.pendingAction;
			if (p?.kind !== "buy") return state;
			const next = buyProperty(state, p.spaceIndex);
			return next !== state ? next : passProperty(state, p.spaceIndex);
		}
		case "awaitingUpgrade": {
			const p = state.pendingAction;
			if (p?.kind !== "upgrade") return state;
			const next = buildUpgrade(state, p.spaceIndex);
			return next !== state ? next : declineUpgrade(state, p.spaceIndex);
		}
		case "awaitingTakeover": {
			const p = state.pendingAction;
			if (p?.kind !== "takeover") return state;
			const next = acceptTakeover(state, p.spaceIndex);
			return next !== state ? next : declineTakeover(state, p.spaceIndex);
		}
		case "awaitingCard":
			return acknowledgeCard(state);
		case "awaitingLiquidation": {
			const me = state.players[state.currentPlayerIndex];
			for (const idx of Object.keys(state.ownership)
				.map(Number)
				.sort((a, b) => b - a)) {
				const o = state.ownership[idx];
				if (!o || o.ownerId !== me?.id) continue;
				if (o.upgradeLevel > 0) {
					const n = sellUpgrade(state, idx);
					if (n !== state) return n;
				} else if (!o.mortgaged) {
					const n = mortgage(state, idx);
					if (n !== state) return n;
				}
			}
			return declareBankruptcy(state);
		}
		case "awaitingAuction": {
			// Handled by the auction branch in simulate(); defensive fallback.
			const pending = state.pendingAction;
			const bidder =
				pending?.kind === "auction"
					? state.players.find((p) => p.id === pending.currentBidderId)
					: undefined;
			if (bidder?.controller === "ai") {
				const action = chooseAiAction(state, rng);
				if (action) return applyAi(state, action, rng, cardRng);
			}
			return auctionDropOut(state);
		}
		case "awaitingEndTurn":
			return endTurn(state);
		case "gameOver":
			return state;
	}
}

function maybeProposeTrade(state: GameState, step: number): GameState {
	if (step % 17 !== 0) return state;
	if (state.phase !== "awaitingRoll" && state.phase !== "awaitingEndTurn") return state;
	if (state.pendingAction || state.pendingTrade) return state;
	const proposer = state.players[state.currentPlayerIndex];
	if (proposer?.controller !== "human" || proposer.bankrupt || proposer.credits < 50) return state;
	const recipient = state.players.find((p) => p.id !== proposer.id && !p.bankrupt);
	if (!recipient) return state;
	// Deterministic credits-only offer; resolution happens next iteration.
	const offer: TradeOffer = {
		proposerId: proposer.id,
		recipientId: recipient.id,
		creditsFromProposer: 50,
		creditsFromRecipient: 0,
		spacesFromProposer: [],
		spacesFromRecipient: [],
		thrustersFromProposer: false,
		thrustersFromRecipient: false,
	};
	const proposed = proposeTrade(state, offer);
	return proposed !== state ? proposed : state;
}

function resolvePendingTrade(state: GameState, step: number): GameState {
	const offer = state.pendingTrade;
	if (!offer) return state;
	const recipient = state.players.find((p) => p.id === offer.recipientId);
	if (recipient?.controller === "ai") {
		return evaluateAiTrade(state, offer) ? acceptTrade(state) : declineTrade(state);
	}
	// Human recipients accept deterministically two steps in three.
	return step % 3 !== 0 ? acceptTrade(state) : declineTrade(state);
}

function simulate(
	seed: number,
	profiles: Profile[],
	modifiers: SpeedModifiers,
	auctionPolicy: AuctionPolicy,
	trades: boolean,
): SimResult {
	const rng = seededRng(seed);
	const cardRng = seededRng(seed ^ 0x51ed270b);
	let state = createGame(profiles.length, { rng, configs: configs(profiles), modifiers });
	let steps = 0;
	while (state.phase !== "gameOver") {
		steps += 1;
		if (steps > MAX_STEPS) {
			throw new Error(`seed ${seed} deadlocked in ${state.phase} round ${state.round}`);
		}
		if (state.pendingTrade) {
			const next = resolvePendingTrade(state, steps);
			if (next !== state) state = next;
			checkInvariants(state);
			continue;
		}
		if (trades) {
			const proposed = maybeProposeTrade(state, steps);
			if (proposed !== state) {
				state = proposed;
				checkInvariants(state);
				continue;
			}
		}
		if (state.phase === "awaitingAuction" && state.pendingAction?.kind === "auction") {
			const pending = state.pendingAction;
			const bidder = state.players.find((p) => p.id === pending.currentBidderId);
			if (bidder?.controller === "ai") {
				const action = chooseAiAction(state, rng);
				if (!action) throw new Error(`AI bidder null (seed ${seed})`);
				state = applyAi(state, action, rng, cardRng);
			} else if (auctionPolicy === "human-min-bid" && pending.currentBid === 0) {
				state = auctionBid(state, auctionMinBid(pending));
			} else {
				state = auctionDropOut(state);
			}
		} else if (state.players[state.currentPlayerIndex]?.controller === "ai") {
			const action = chooseAiAction(state, rng);
			if (!action) throw new Error(`AI null in ${state.phase} (seed ${seed})`);
			state = applyAi(state, action, rng, cardRng);
		} else {
			const before = state;
			state = applyHuman(state, rng, cardRng);
			if (state === before)
				throw new Error(`human policy stalled in ${state.phase} (seed ${seed})`);
		}
		checkInvariants(state);
	}
	if (modifiers.turnLimit) {
		// Turn-limit endings keep several survivors; the winner is the
		// highest net-worth non-bankrupt player (lowest index on ties).
		let best: string | null = null;
		let bestWorth = -1;
		for (const p of state.players) {
			if (p.bankrupt) continue;
			const worth = netWorth(state, p.id);
			if (worth > bestWorth) {
				bestWorth = worth;
				best = p.id;
			}
		}
		expect(state.winnerId).toBe(best);
		expect(state.players.some((p) => !p.bankrupt)).toBe(true);
	} else {
		const survivors = state.players.filter((p) => !p.bankrupt);
		expect(survivors).toHaveLength(1);
		expect(state.winnerId).toBe(survivors[0]?.id);
	}
	return {
		winnerId: state.winnerId,
		rounds: state.round,
		turns: steps,
		finalCredits: state.players.map((p) => p.credits),
	};
}

const STANDARD: SpeedModifiers = { quickStart: false, turnLimit: false, hostileTakeover: false };

describe("deterministic stress: standard matches", () => {
	it("30 seeded 2-player Human/AI matches with trades and min-bid humans", () => {
		for (let seed = 1; seed <= 30; seed += 1) {
			simulate(seed * 7919, ["human", "aggressive"], STANDARD, "human-min-bid", true);
		}
	});

	it("25 seeded 4-player mixed matches", () => {
		for (let seed = 1; seed <= 25; seed += 1) {
			simulate(
				seed * 104729,
				["human", "conservative", "aggressive", "conservative"],
				STANDARD,
				"human-min-bid",
				true,
			);
		}
	});
});

describe("deterministic stress: Speed Modifiers", () => {
	it("30 seeded quick-start + hostile-takeover matches", () => {
		for (let seed = 1; seed <= 30; seed += 1) {
			simulate(
				seed * 31337,
				["conservative", "aggressive"],
				{ quickStart: true, turnLimit: false, hostileTakeover: true },
				"ai-or-drop",
				true,
			);
		}
	});

	it("40 seeded turn-limit matches end by net worth", () => {
		for (let seed = 1; seed <= 40; seed += 1) {
			simulate(
				seed * 27183,
				["human", "conservative", "aggressive"],
				{ quickStart: true, turnLimit: true, hostileTakeover: false },
				"all-drop",
				false,
			);
		}
	});
});

describe("deterministic stress: replayability", () => {
	it("same seed and policy produce identical outcomes", () => {
		// Seeds outside the loop ranges above, so replayability is proven on
		// matches not already covered by the 125-seed matrix.
		const first = simulate(99991, ["human", "aggressive"], STANDARD, "human-min-bid", true);
		const second = simulate(99991, ["human", "aggressive"], STANDARD, "human-min-bid", true);
		expect(second).toEqual(first);
		const third = simulate(88887, ["conservative", "aggressive"], STANDARD, "ai-or-drop", true);
		const fourth = simulate(88887, ["conservative", "aggressive"], STANDARD, "ai-or-drop", true);
		expect(fourth).toEqual(third);
	});
});
