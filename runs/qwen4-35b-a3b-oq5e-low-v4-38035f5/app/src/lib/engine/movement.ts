/**
 * Space Monopoly — pure headless movement engine (docs/2-milestone-poc.md §3).
 *
 * Zero Svelte/DOM/timers: every transition is synchronous, immutable, and driven by an
 * injected `Rng` so unit tests and E2E seeds are fully deterministic. The view layer
 * (src/lib/motion/choreography.svelte.ts) animates toward the already-settled state
 * returned here as `TurnResult.events`.
 *
 * Canonical rules pinned by game.test.ts:
 *  - Passing or landing on Earth (0) pays +200 exactly once per flight.
 *  - Wormholes fire on landing only: 7 → 21 (no Earth pay); 21 → 7 (+200, crosses Earth).
 *  - Passing 7/14/21 never triggers anything.
 *  - Black Hole: landing traps. On trapped turns, doubles free & move; otherwise the ship
 *    auto-burns 50 CR fuel if affordable, else holds; on the 3rd trapped turn the bank
 *    auto-pays fuel and frees the ship (no deduction from the commander).
 *  - Doubles grant NO extra roll (no milestone doc grants one; pinned by game.test.ts).
 *
 * Milestone 2 economy (docs/3-milestone-economy.md): landing resolves ownership prompts
 * (buy / upgrade / liquidation) as the only interactive pause — the phase becomes
 * "decision" until the view layer resolves it with a pure action in ./actions.ts. Rent,
 * System Bonus, and Galaxy scaling resolve synchronously here.
 */

import { openAuction } from "./auction";
import { spaceAt } from "./board";
import { drawFromDeck, ESCAPE_THRUSTERS_ID } from "./cards";
import { buildCost, canBuildOn, computeNetWorth, computeRent, isPurchasable } from "./economy";
import { flightPath, resolveBlackHoleTurn, resolveLanding } from "./landing";
import { clonePlayer, rollDice, withLog } from "./state";
import type {
	CardDeck,
	DeckPile,
	EscapeMethod,
	GameState,
	Prompt,
	Rng,
	TurnEvents,
	TurnResult,
} from "./types";
import {
	BLACK_HOLE_AUTO_ESCAPE_TURNS,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	TURN_LIMIT_ROUNDS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

/**
 * Roll the active commander's dice and move them per the canonical rules.
 * Pure: returns a fresh state plus the staged `TurnEvents` for the choreography director.
 * Throws if called outside the `awaiting-roll` phase (the store guards; tests assert).
 */
export function rollDiceAndMove(state: GameState, rng: Rng): TurnResult {
	if (state.winnerId !== null) {
		throw new Error("Match complete — the sector net is decided");
	}
	if (state.phase !== "awaiting-roll") {
		throw new Error(`Cannot roll during phase "${state.phase}"`);
	}
	const index = state.currentPlayerIndex;
	const actor = state.players[index];
	if (!actor) {
		throw new Error(`No active player at index ${index}`);
	}

	const roll = rollDice(rng);
	const player = clonePlayer(actor);
	const dispatch: string[] = [
		`${player.name} rolled ${roll.dice[0]} + ${roll.dice[1]} = ${roll.total}.`,
	];
	let creditsDelta = 0;
	let passedEarth = false;
	let path: number[] = [];
	let landed = player.position;
	let decks: Record<CardDeck, DeckPile> = state.decks;
	let warp: { from: number; to: number } | null = null;
	let trapped = false;
	let escaped: { method: EscapeMethod } | null = null;
	let held = false;

	if (player.inBlackHole) {
		// Trapped turns skip normal movement until an escape fires.
		const resolution = resolveBlackHoleTurn(
			player,
			roll,
			player.hand.includes(ESCAPE_THRUSTERS_ID),
		);
		if (!resolution.escaped) {
			player.blackHoleTurns += 1;
			held = true;
			dispatch.push(
				`Insufficient fuel — ${player.name} holds at the Event Horizon (${player.blackHoleTurns}/${BLACK_HOLE_AUTO_ESCAPE_TURNS} turns elapsed).`,
			);
		} else {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			creditsDelta -= resolution.cost;
			escaped = { method: resolution.method };
			if (resolution.method === "thruster") {
				player.hand = player.hand.filter((id) => id !== ESCAPE_THRUSTERS_ID);
				decks = {
					...decks,
					subspace: {
						...decks.subspace,
						discard: [...decks.subspace.discard, ESCAPE_THRUSTERS_ID],
					},
				};
			}
			const landing = resolveLanding((BLACK_HOLE_INDEX + roll.total) % BOARD_SIZE);
			path = flightPath(BLACK_HOLE_INDEX, roll.total);
			landed = landing.position;
			player.position = landed;
			if (resolution.method === "doubles") {
				dispatch.push(
					`Doubles! ${player.name} breaks the Event Horizon → Sector ${String(landed).padStart(2, "0")}.`,
				);
			} else if (resolution.method === "thruster") {
				dispatch.push(
					`Escape Thrusters spent — ${player.name} breaks the Event Horizon free → Sector ${String(landed).padStart(2, "0")}.`,
				);
			} else if (resolution.method === "fuel") {
				dispatch.push(
					`Thruster fuel burned: −${FUEL_COST} CR — ${player.name} escapes to Sector ${String(landed).padStart(2, "0")}.`,
				);
			} else {
				dispatch.push(
					`Emergency fuel auto-burn — ${player.name} is released to Sector ${String(landed).padStart(2, "0")}.`,
				);
			}
			if (landing.trapped) {
				// Defensive: unreachable with 2d6 from 14, but the rules stay total.
				player.inBlackHole = true;
				trapped = true;
				dispatch.push(
					`Re-captured at the Event Horizon — Sector ${String(landed).padStart(2, "0")}.`,
				);
			}
		}
	} else {
		path = flightPath(player.position, roll.total);
		passedEarth = path.includes(EARTH_INDEX);
		if (passedEarth) {
			creditsDelta += EARTH_GRANT;
			dispatch.push(`Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited.`);
		}
		const landing = resolveLanding(path[path.length - 1] ?? player.position);
		landed = landing.position;
		warp = landing.warp;
		player.position = landed;
		if (warp) {
			if (landing.earthPayoff) {
				creditsDelta += EARTH_GRANT;
				dispatch.push(`Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited.`);
			}
			const portal = warp.from === WORMHOLE_ALPHA_INDEX ? "Alpha" : "Beta";
			dispatch.push(
				`${player.name} warped via Wormhole ${portal} → Sector ${String(landed).padStart(2, "0")}.`,
			);
		}
		if (landing.trapped) {
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			trapped = true;
			dispatch.push(
				`Event Horizon lock — ${player.name} is trapped at Sector ${String(landed).padStart(2, "0")}.`,
			);
		} else {
			const space = spaceAt(landed);
			dispatch.push(
				`${player.name} holds at ${space.name} (Sector ${String(landed).padStart(2, "0")}).`,
			);
		}
	}

	player.credits += creditsDelta;

	// ——— Landing resolution (M2/M3): card transmissions draw a prompt; economy resolves
	// ownership prompts or synchronous rent. Trapped ships hold and owe nothing.
	let prompt: Prompt | null = null;
	let rentPaid = 0;
	let rentCreditorId: number | null = null;
	/** M7: unclaimed sector the landing commander cannot afford → orbital auction. */
	let auctionSeed: number | null = null;
	const landedSpace = spaceAt(landed);
	if (!player.inBlackHole && landedSpace.kind === "card") {
		// Card-forced moves are terminal for the turn (no chained draws/rent/buy prompts).
		const drawn = drawFromDeck(decks, landedSpace.deck, rng);
		decks = drawn.decks;
		prompt = { kind: "draw", deck: landedSpace.deck, cardId: drawn.cardId };
		dispatch.push(
			`Transmission received — ${landedSpace.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"} deck engaged.`,
		);
	} else if (!player.inBlackHole && isPurchasable(landedSpace)) {
		const owned = state.ownership[landed];
		if (owned && owned.ownerId === player.id) {
			if (landedSpace.kind === "property" && canBuildOn(state.ownership, landedSpace, player.id)) {
				if (player.credits >= buildCost(landedSpace)) {
					prompt = { kind: "upgrade", spaceIndex: landed };
				} else {
					// Same affordability gate as claims: never raise a prompt whose only
					// forward action the engine would reject (REV-2).
					dispatch.push(
						`${player.name} cannot garrison ${landedSpace.name} — insufficient credits.`,
					);
				}
			}
		} else if (!owned) {
			if (player.credits >= landedSpace.price) {
				prompt = { kind: "buy", spaceIndex: landed };
			} else {
				// M7 (docs/8 §1): an unaffordable claim no longer skips the sector —
				// it goes to open auction among the solvent fleet instead.
				auctionSeed = landed;
				dispatch.push(
					`${player.name} cannot claim ${landedSpace.name} — insufficient credits; the sector goes to auction.`,
				);
			}
		} else if (
			state.modifiers.hostileTakeover &&
			landedSpace.kind === "property" &&
			owned.outposts === 0 &&
			!owned.mortgaged &&
			player.credits >= landedSpace.price * 2
		) {
			// Hostile Takeover modifier: un-upgraded, unmortgaged enemy planets can be
			// bought out at 2× list. Unaffordable commanders skip the prompt (REV-2 gate).
			const owner = state.players[owned.ownerId];
			prompt = {
				kind: "takeover",
				spaceIndex: landed,
				price: landedSpace.price * 2,
				ownerId: owned.ownerId,
			};
			dispatch.push(
				`${landedSpace.name} flies under ${owner?.name ?? "a rival"} — hostile takeover offered at ${landedSpace.price * 2} CR.`,
			);
		} else {
			const rent = computeRent(state.ownership, landed, state.round);
			const creditor = state.players[owned.ownerId];
			if (rent === 0) {
				dispatch.push(
					`${player.name} docked at ${landedSpace.name} — holdings mortgaged, no rent due.`,
				);
			} else if (player.credits >= rent) {
				player.credits -= rent;
				rentPaid = rent;
				rentCreditorId = owned.ownerId;
				dispatch.push(
					`${player.name} docked at ${landedSpace.name} · ${rent} CR rent transferred to ${creditor?.name ?? "the bank"}.`,
				);
			} else {
				prompt = { kind: "liquidation", debt: rent, creditorId: owned.ownerId };
				dispatch.push(
					`${player.name} docked at ${landedSpace.name} · ${rent} CR rent due — liquidation required.`,
				);
			}
		}
	}

	const players = state.players.map((candidate, candidateIndex) => {
		if (candidateIndex === index) {
			return player;
		}
		if (rentPaid > 0 && rentCreditorId === candidate.id) {
			return { ...candidate, credits: candidate.credits + rentPaid };
		}
		return candidate;
	});
	const nextState: GameState = {
		...state,
		players,
		decks,
		prompt,
		phase: prompt ? "decision" : "awaiting-end",
	};
	// M7: open the auction for an unaffordable unclaimed sector (after the state is
	// assembled so openAuction sees the final credits/ownership).
	const settled = auctionSeed !== null ? openAuction(nextState, auctionSeed) : nextState;

	const events: TurnEvents = {
		playerIndex: index,
		roll,
		path,
		landed,
		passedEarth: passedEarth || (warp !== null && warp.from === WORMHOLE_BETA_INDEX),
		warp,
		trapped,
		escaped,
		held,
		dispatch,
	};

	return { state: withLog(settled, dispatch), events };
}

/** Advance play to the next active commander; bankrupt players are skipped. The round
 * increments when the skip-scan wraps past commander 0's seat (even when 0 is eliminated).
 * Under the Turn Limit modifier the match ends when the round would pass
 * TURN_LIMIT_ROUNDS: highest net worth (credits + unmortgaged list prices) wins,
 * ties broken by lowest commander id. */
export function endTurn(state: GameState): GameState {
	if (state.winnerId !== null) {
		throw new Error("Match complete — the sector net is decided");
	}
	if (state.phase !== "awaiting-end") {
		throw new Error(`Cannot end turn during phase "${state.phase}"`);
	}
	const players = state.players;
	let next = state.currentPlayerIndex;
	let crossedZero = false;
	for (let step = 1; step <= players.length; step += 1) {
		const candidate = (state.currentPlayerIndex + step) % players.length;
		if (candidate === 0) {
			crossedZero = true;
		}
		const player = players[candidate];
		if (player && !player.bankrupt) {
			next = candidate;
			break;
		}
	}
	const round = crossedZero ? state.round + 1 : state.round;

	if (state.modifiers.turnLimit && crossedZero && round > TURN_LIMIT_ROUNDS) {
		let winnerId: number | null = null;
		let bestWorth = -1;
		for (const player of players) {
			if (player.bankrupt) {
				continue;
			}
			// M7: the canonical net-worth formula (economy.computeNetWorth) is the single
			// source of truth — VictoryDialog and trade/AI valuations read the same helper.
			const worth = computeNetWorth(state, player.id);
			// Players iterate in id order, so strict > keeps the lowest id on ties.
			if (worth > bestWorth) {
				bestWorth = worth;
				winnerId = player.id;
			}
		}
		const winner = players.find((player) => player.id === winnerId);
		return withLog(
			{
				...state,
				currentPlayerIndex: next,
				phase: "awaiting-end",
				round,
				winnerId,
			},
			[
				`Turn Limit reached — round ${TURN_LIMIT_ROUNDS} is closed. Sector net assessed.`,
				`MISSION COMPLETE — ${winner?.name ?? "the leading commander"} holds the highest net worth (${bestWorth} CR).`,
			],
		);
	}

	return {
		...state,
		currentPlayerIndex: next,
		phase: "awaiting-roll",
		round,
	};
}
