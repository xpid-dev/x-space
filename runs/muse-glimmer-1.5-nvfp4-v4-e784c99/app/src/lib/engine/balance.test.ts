import { describe, expect, it } from "vitest";
import { seededRng } from "./cards";
import {
	acceptTakeover,
	acknowledgeCard,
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
import type { GameState } from "./types";

/** Diagnosis-only fail-fast ceiling — NOT an engine cap. A hit means the sim failed. */
const MAX_TURNS = 2000;

function playGame(playerCount: number, seed: number): { rounds: number; turns: number } {
	const rng = seededRng(seed);
	const cardRng = seededRng(seed ^ 0x51ed270b);
	let state: GameState = createGame(playerCount, {
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		rng,
	});
	let turns = 0;
	while (state.phase !== "gameOver") {
		if (turns >= MAX_TURNS) {
			throw new Error(
				`seed ${seed} (${playerCount}P) did not finish within ${MAX_TURNS} turns; ` +
					`phase=${state.phase} round=${state.round} credits=${state.players.map((p) => p.credits).join(",")}`,
			);
		}
		turns += 1;
		const player = state.players[state.currentPlayerIndex];
		switch (state.phase) {
			case "awaitingRoll": {
				if (player?.inBlackHole && player.credits >= 50) {
					state = payBlackHoleEscape(state);
					continue;
				}
				const d1 = 1 + Math.floor(rng() * 6);
				const d2 = 1 + Math.floor(rng() * 6);
				const next = rollDiceAndMove(state, [d1, d2], undefined, cardRng);
				if (next !== state) state = next;
				break;
			}
			case "awaitingBuy": {
				const pending = state.pendingAction;
				if (pending?.kind !== "buy") break;
				const next = buyProperty(state, pending.spaceIndex);
				state = next !== state ? next : passProperty(state, pending.spaceIndex);
				break;
			}
			case "awaitingUpgrade": {
				const pending = state.pendingAction;
				if (pending?.kind !== "upgrade") break;
				const next = buildUpgrade(state, pending.spaceIndex);
				state = next !== state ? next : declineUpgrade(state, pending.spaceIndex);
				break;
			}
			case "awaitingTakeover": {
				const pending = state.pendingAction;
				if (pending?.kind !== "takeover") break;
				const next = acceptTakeover(state, pending.spaceIndex);
				state = next !== state ? next : declineTakeover(state, pending.spaceIndex);
				break;
			}
			case "awaitingCard": {
				const next = acknowledgeCard(state);
				if (next !== state) state = next;
				break;
			}
			case "awaitingLiquidation": {
				// Liquidate owned spaces (sell upgrades first, then mortgage
				// level-0 holdings) until the debt clears or nothing helps.
				let progressed = true;
				while (state.phase === "awaitingLiquidation" && progressed) {
					progressed = false;
					const me = state.players[state.currentPlayerIndex];
					const owned = Object.entries(state.ownership)
						.filter(([, o]) => o.ownerId === me?.id)
						.map(([k]) => Number(k))
						.sort((a, b) => b - a);
					for (const idx of owned) {
						const before = state;
						const o = state.ownership[idx];
						if (!o || o.ownerId !== me?.id) continue;
						if (o.upgradeLevel > 0) state = sellUpgrade(state, idx);
						else if (!o.mortgaged) state = mortgage(state, idx);
						if (state !== before) progressed = true;
						if (state.phase !== "awaitingLiquidation") break;
					}
				}
				if (state.phase === "awaitingLiquidation") state = declareBankruptcy(state);
				break;
			}
			case "awaitingAuction": {
				// All-drop policy: the auction terminates with the space unowned.
				const next = auctionDropOut(state);
				if (next !== state) state = next;
				break;
			}
			case "awaitingEndTurn": {
				const next = endTurn(state);
				if (next !== state) state = next;
				break;
			}
			default:
				break;
		}
		// Invariants checked every step.
		for (const p of state.players) {
			expect(p.credits).toBeGreaterThanOrEqual(0);
			expect(p.position).toBeGreaterThanOrEqual(0);
			expect(p.position).toBeLessThan(28);
		}
		expect(state.currentPlayerIndex).toBeGreaterThanOrEqual(0);
		expect(state.currentPlayerIndex).toBeLessThan(state.players.length);
	}
	const survivors = state.players.filter((p) => !p.bankrupt);
	expect(survivors).toHaveLength(1);
	expect(state.winnerId).toBe(survivors[0]?.id);
	return { rounds: state.round, turns };
}

describe("standard-match balance (all Speed Modifiers OFF)", () => {
	it("30 seeded 2-player matches finish by elimination", () => {
		const rounds: number[] = [];
		for (let seed = 1; seed <= 30; seed += 1) {
			const result = playGame(2, seed * 7919);
			expect(result.turns).toBeLessThan(MAX_TURNS);
			rounds.push(result.rounds);
		}
		rounds.sort((a, b) => a - b);
		expect(rounds[15] ?? 0).toBeLessThanOrEqual(60);
		expect(rounds[rounds.length - 1] ?? 0).toBeLessThanOrEqual(120);
	});

	it("30 seeded 4-player matches finish by elimination", () => {
		const rounds: number[] = [];
		for (let seed = 1; seed <= 30; seed += 1) {
			const result = playGame(4, seed * 104729);
			expect(result.turns).toBeLessThan(MAX_TURNS);
			rounds.push(result.rounds);
		}
		rounds.sort((a, b) => a - b);
		expect(rounds[15] ?? 0).toBeLessThanOrEqual(60);
		expect(rounds[rounds.length - 1] ?? 0).toBeLessThanOrEqual(120);
	});
});
