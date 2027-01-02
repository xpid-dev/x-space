import { describe, expect, it } from "vitest";
import { type AiAction, chooseAiAction } from "./ai";
import aiSource from "./ai.ts?raw";
import { seededRng } from "./cards";
import {
	acceptTakeover,
	acknowledgeCard,
	auctionBid,
	auctionDropOut,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineTakeover,
	declineUpgrade,
	endTurn,
	mortgage,
	passProperty,
	payBlackHoleEscape,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { GameState, Player, PlayerConfig } from "./types";

function configs(
	controller: PlayerConfig["controller"],
	aiProfile?: PlayerConfig["aiProfile"],
): PlayerConfig[] {
	const base = [
		{ name: "P0", hull: "vanguard" as const, color: "#4be1ff" },
		{ name: "P1", hull: "cassini" as const, color: "#ffb84d" },
		{ name: "P2", hull: "helios" as const, color: "#4fe3a5" },
		{ name: "P3", hull: "aegis" as const, color: "#c59bff" },
	];
	return base.map((c) => ({ ...c, controller, aiProfile }));
}

function aiGame(profile: "conservative" | "aggressive", count = 2): GameState {
	return createGame(count, { rng: seededRng(42), configs: configs("ai", profile).slice(0, count) });
}

const own = (upgradeLevel: 0 | 1 | 2 | 3 | 4, mortgaged = false) => ({
	ownerId: "p0",
	upgradeLevel,
	mortgaged,
});

function withPlayer(state: GameState, index: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)),
	};
}

function inPhase(
	state: GameState,
	phase: GameState["phase"],
	pending: GameState["pendingAction"],
): GameState {
	return { ...state, phase, pendingAction: pending };
}

describe("chooseAiAction guards", () => {
	it("returns null for human current players and gameOver", () => {
		const human = createGame(2, { rng: seededRng(1) });
		expect(chooseAiAction(human)).toBeNull();
		const over = { ...aiGame("conservative"), phase: "gameOver" as const, winnerId: "p0" };
		expect(chooseAiAction(over)).toBeNull();
	});

	it("rolls, acknowledges cards, and ends turns", () => {
		expect(chooseAiAction(aiGame("conservative"))).toEqual({ kind: "roll" });
		expect(chooseAiAction(inPhase(aiGame("conservative"), "awaitingCard", null))).toEqual({
			kind: "acknowledgeCard",
		});
		expect(chooseAiAction(inPhase(aiGame("aggressive"), "awaitingEndTurn", null))).toEqual({
			kind: "endTurn",
		});
	});

	it("returns null when pendingAction does not match the phase", () => {
		expect(chooseAiAction(inPhase(aiGame("conservative"), "awaitingBuy", null))).toBeNull();
	});

	it("is pure: no Svelte, DOM, or localStorage imports", () => {
		expect(aiSource).not.toMatch(/from\s+["'](svelte|\$app|\$lib\/stores|\$lib\/components)/);
		expect(aiSource).not.toMatch(/localStorage|window\.|document\.|Math\.random|Date\./);
	});

	it("createGame normalizes controller/profile (human drops stale profile)", () => {
		const game = createGame(2, {
			rng: seededRng(1),
			configs: [
				{
					name: "H",
					hull: "vanguard",
					color: "#4be1ff",
					controller: "human",
					aiProfile: "aggressive",
				},
				{ name: "A", hull: "cassini", color: "#ffb84d", controller: "ai" },
			],
		});
		expect(game.players[0]).toMatchObject({ controller: "human", aiProfile: null });
		expect(game.players[1]).toMatchObject({ controller: "ai", aiProfile: "conservative" });
	});
});

describe("buy / pass", () => {
	it("diverges on identical state: conservative passes a 320 CR single, aggressive buys", () => {
		const state = withPlayer(
			inPhase(aiGame("conservative"), "awaitingBuy", { kind: "buy", spaceIndex: 22 }),
			0,
			{ credits: 600 },
		);
		expect(chooseAiAction(state)).toEqual({ kind: "pass", spaceIndex: 22 });
		expect(chooseAiAction(withPlayer(state, 0, { aiProfile: "aggressive" }))).toEqual({
			kind: "buy",
			spaceIndex: 22,
		});
	});

	it("pair completion buys even below reserve", () => {
		const state = {
			...withPlayer(
				inPhase(aiGame("conservative"), "awaitingBuy", { kind: "buy", spaceIndex: 2 }),
				0,
				{ credits: 150 },
			),
			ownership: { 1: own(0) },
		};
		expect(chooseAiAction(state)).toEqual({ kind: "buy", spaceIndex: 2 });
	});

	it("galaxy buy respects the profile reserve", () => {
		const pending: GameState["pendingAction"] = { kind: "buy", spaceIndex: 3 };
		const rich = withPlayer(inPhase(aiGame("aggressive"), "awaitingBuy", pending), 0, {
			credits: 400,
		});
		expect(chooseAiAction(rich)).toEqual({ kind: "buy", spaceIndex: 3 });
		const cautious = withPlayer(inPhase(aiGame("conservative"), "awaitingBuy", pending), 0, {
			credits: 400,
		});
		expect(chooseAiAction(cautious)).toEqual({ kind: "pass", spaceIndex: 3 });
	});
});

describe("upgrades", () => {
	const pending: GameState["pendingAction"] = { kind: "upgrade", spaceIndex: 1 };
	function upgradeState(profile: "conservative" | "aggressive", credits: number): GameState {
		return withPlayer(
			{
				...inPhase(aiGame(profile), "awaitingUpgrade", pending),
				ownership: { 1: own(0) },
			},
			0,
			{ credits },
		);
	}
	it("conservative builds only with a 300 CR post-build buffer", () => {
		expect(chooseAiAction(upgradeState("conservative", 400))).toEqual({
			kind: "build",
			spaceIndex: 1,
		});
		expect(chooseAiAction(upgradeState("conservative", 320))).toEqual({
			kind: "declineUpgrade",
			spaceIndex: 1,
		});
	});
	it("aggressive builds with a 100 CR post-build buffer", () => {
		expect(chooseAiAction(upgradeState("aggressive", 200))).toEqual({
			kind: "build",
			spaceIndex: 1,
		});
		expect(chooseAiAction(upgradeState("aggressive", 120))).toEqual({
			kind: "declineUpgrade",
			spaceIndex: 1,
		});
	});
});

describe("hostile takeover", () => {
	const pending: GameState["pendingAction"] = { kind: "takeover", spaceIndex: 2, ownerId: "p1" };
	it("conservative declines non-pair takeovers, accepts pair completions", () => {
		const state = withPlayer(inPhase(aiGame("conservative"), "awaitingTakeover", pending), 0, {
			credits: 1000,
		});
		expect(chooseAiAction(state)).toEqual({ kind: "declineTakeover", spaceIndex: 2 });
		const pair = {
			...state,
			ownership: { 1: own(0) },
		};
		expect(chooseAiAction(pair)).toEqual({ kind: "acceptTakeover", spaceIndex: 2 });
	});
	it("aggressive accepts affordable takeovers", () => {
		const state = withPlayer(inPhase(aiGame("aggressive"), "awaitingTakeover", pending), 0, {
			credits: 400,
		});
		expect(chooseAiAction(state)).toEqual({ kind: "acceptTakeover", spaceIndex: 2 });
	});
});

describe("black hole escape", () => {
	function trapped(
		profile: "conservative" | "aggressive",
		credits: number,
		turns: number,
	): GameState {
		return withPlayer(aiGame(profile), 0, { inBlackHole: true, credits, blackHoleTurns: turns });
	}
	it("conservative pays fuel immediately when affordable, rolls otherwise", () => {
		expect(chooseAiAction(trapped("conservative", 100, 0))).toEqual({ kind: "payFuel" });
		expect(chooseAiAction(trapped("conservative", 40, 0))).toEqual({ kind: "roll" });
	});
	it("aggressive rolls for doubles twice, then pays", () => {
		expect(chooseAiAction(trapped("aggressive", 100, 0))).toEqual({ kind: "roll" });
		expect(chooseAiAction(trapped("aggressive", 100, 1))).toEqual({ kind: "roll" });
		expect(chooseAiAction(trapped("aggressive", 100, 2))).toEqual({ kind: "payFuel" });
		expect(chooseAiAction(trapped("aggressive", 40, 2))).toEqual({ kind: "roll" });
	});
});

describe("liquidation", () => {
	function debtState(ownership: GameState["ownership"], credits = 10): GameState {
		return withPlayer(
			{
				...inPhase(aiGame("conservative"), "awaitingLiquidation", {
					kind: "liquidation",
					spaceIndex: 15,
					amount: 200,
					creditorId: "p1",
				}),
				ownership,
			},
			0,
			{ credits },
		);
	}
	it("sells highest upgrade level first, then lowest base rent", () => {
		const state = debtState({
			1: own(2),
			2: own(0),
			5: own(0),
		});
		expect(chooseAiAction(state)).toEqual({ kind: "liquidate", spaceIndex: 1 });
		const leveledDown = debtState({
			1: own(0),
			2: own(0),
			5: own(0),
		});
		// Mercury base rent 30 is the lowest — mortgage it first.
		expect(chooseAiAction(leveledDown)).toEqual({ kind: "liquidate", spaceIndex: 1 });
	});
	it("mortgages a cheap property before a galaxy", () => {
		const state = debtState({
			3: own(0),
			1: own(0),
		});
		expect(chooseAiAction(state)).toEqual({ kind: "liquidate", spaceIndex: 1 });
	});
	it("never picks a mortgaged or unowned asset; bankrupt only when nothing helps", () => {
		const mortgagedOnly = debtState({ 1: own(0, true) });
		expect(chooseAiAction(mortgagedOnly)).toEqual({ kind: "declareBankruptcy" });
		expect(chooseAiAction(debtState({}))).toEqual({ kind: "declareBankruptcy" });
	});
	it("is deterministic under the same rng", () => {
		const state = debtState({
			1: own(0),
			2: own(0),
		});
		expect(chooseAiAction(state, seededRng(9))).toEqual(chooseAiAction(state, seededRng(9)));
	});
});

/** Apply one AI intent through engine transitions; throws on any no-op. */
function applyAi(state: GameState, action: AiAction, rng: () => number): GameState {
	let next: GameState;
	switch (action.kind) {
		case "roll": {
			const d1 = 1 + Math.floor(rng() * 6);
			const d2 = 1 + Math.floor(rng() * 6);
			next = rollDiceAndMove(state, [d1, d2], undefined, seededRng(0x51ed ^ d1));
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
		throw new Error(`AI action ${JSON.stringify(action)} was a no-op in phase ${state.phase}`);
	return next;
}

/** Greedy human policy for Human-vs-AI simulations. */
function applyHuman(state: GameState, rng: () => number): GameState {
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
				seededRng(77),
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
			const owned = Object.entries(state.ownership)
				.filter(([, o]) => o.ownerId === me?.id)
				.map(([k]) => Number(k));
			for (const idx of owned) {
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
		case "awaitingAuction":
			// Human bidders drop out in the greedy policy; AI bidders use the AI.
			if (state.pendingAction?.kind === "auction") {
				const pending = state.pendingAction;
				const bidder = state.players.find((p) => p.id === pending.currentBidderId);
				if (bidder?.controller === "ai") {
					const action = chooseAiAction(state, rng);
					return action ? applyAi(state, action, rng) : auctionDropOut(state);
				}
			}
			return auctionDropOut(state);
		case "awaitingEndTurn":
			return endTurn(state);
		case "gameOver":
			return state;
	}
}

function simulate(
	seed: number,
	count: number,
	profiles: ("human" | "conservative" | "aggressive")[],
): void {
	const rng = seededRng(seed);
	const cfg = configs("human")
		.slice(0, count)
		.map((c, i) => ({
			...c,
			controller: profiles[i] === "human" ? ("human" as const) : ("ai" as const),
			aiProfile: profiles[i] === "human" ? null : (profiles[i] as "conservative" | "aggressive"),
		}));
	let state = createGame(count, { rng, configs: cfg });
	let steps = 0;
	while (state.phase !== "gameOver") {
		steps += 1;
		if (steps > 10000)
			throw new Error(`seed ${seed} did not finish; phase=${state.phase} round=${state.round}`);
		const player = state.players[state.currentPlayerIndex];
		// Auction rotation is bidder-driven, independent of the turn owner.
		if (state.phase === "awaitingAuction" && state.pendingAction?.kind === "auction") {
			const pending = state.pendingAction;
			const bidder = state.players.find((p) => p.id === pending.currentBidderId);
			if (bidder?.controller === "ai") {
				const action = chooseAiAction(state, rng);
				if (!action) throw new Error(`AI bidder returned null (seed ${seed})`);
				state = applyAi(state, action, rng);
			} else {
				state = auctionDropOut(state);
			}
		} else if (player?.controller === "ai") {
			const action = chooseAiAction(state, rng);
			if (!action) throw new Error(`AI returned null in phase ${state.phase} (seed ${seed})`);
			state = applyAi(state, action, rng);
		} else {
			const before = state;
			state = applyHuman(state, rng);
			if (state === before)
				throw new Error(`human policy stalled in phase ${state.phase} (seed ${seed})`);
		}
		for (const p of state.players) expect(p.credits).toBeGreaterThanOrEqual(0);
	}
	const survivors = state.players.filter((p) => !p.bankrupt);
	expect(survivors).toHaveLength(1);
	expect(state.winnerId).toBe(survivors[0]?.id);
}

describe("AI balance simulations", () => {
	it("20 seeded Human-vs-AI matches finish by elimination", () => {
		for (let seed = 1; seed <= 20; seed += 1) simulate(seed * 7919, 2, ["human", "aggressive"]);
	});
	it("20 seeded All-AI matches finish by elimination", () => {
		for (let seed = 1; seed <= 20; seed += 1)
			simulate(seed * 104729, 2, ["conservative", "aggressive"]);
	});
	it("10 seeded 4-player All-AI matches finish by elimination", () => {
		for (let seed = 1; seed <= 10; seed += 1)
			simulate(seed * 31337, 4, ["conservative", "aggressive", "conservative", "aggressive"]);
	});
});
