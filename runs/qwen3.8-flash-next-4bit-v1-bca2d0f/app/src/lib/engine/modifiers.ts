/**
 * The optional Fast-Pace Modifiers a match can be started with, and the two
 * rules that only exist because of them.
 *
 * They are switches, not rule modules: everything they change (the round cap,
 * the takeover bid, the opening deal) is priced here in one place, so the setup
 * screen, the HUD and the engine all quote the same numbers.
 */

import { BOARD, findShip, log, spaceAtWrapped } from "./board";
import { dealDeed, holdingAt, takeoverPrice } from "./economy";
import type { Decision, GameState, ModifierConfig, Rng } from "./types";

/** One handle on a rule that is not part of the stock game. */
export interface ModifierInfo {
	readonly id: keyof ModifierConfig;
	readonly label: string;
	/** The one-line explanation the setup screen prints under the switch. */
	readonly blurb: string;
}

/** Everything the setup screen shows, in the order it shows it. */
export const MODIFIERS: readonly ModifierInfo[] = [
	{
		id: "quickStart",
		label: "Quick Start",
		blurb: "Deal 2 random unowned planets to each crew at the double.",
	},
	{
		id: "turnLimit",
		label: "Turn Limit",
		blurb: "Call the match after 20 rounds: the highest net worth (credits plus property) wins.",
	},
	{
		id: "hostileTakeover",
		label: "Hostile Takeover",
		blurb: "Land on an un-upgraded planet and buy it off its owner for 2× the list price.",
	},
];

/** A stock match: nothing switched on. */
export const NO_MODIFIERS: ModifierConfig = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

/** Rounds a Turn Limit match lasts (a full lap-race runs to `ROUND_CAP`). */
export const TURN_LIMIT_ROUNDS = 20;

/** Planets each crew is dealt under Quick Start. */
export const QUICK_START_HAND = 2;

/** Read a partial setup back as a complete config (what the engine stores). */
export function resolveModifiers(config: Partial<ModifierConfig> | undefined): ModifierConfig {
	return {
		quickStart: config?.quickStart ?? false,
		turnLimit: config?.turnLimit ?? false,
		hostileTakeover: config?.hostileTakeover ?? false,
	};
}

/** The round cap a match plays to: 20 rounds with Turn Limit, `defaultCap` without. */
export function roundCapFor(config: ModifierConfig, defaultCap: number): number {
	return config.turnLimit ? TURN_LIMIT_ROUNDS : defaultCap;
}

/** Every deed a crew would have to sell to reach the round cap on points. */
export function unownedPlanets(state: GameState): readonly number[] {
	return BOARD.filter(
		(space) => space.kind === "planet" && holdingAt(state, space.index) === undefined,
	).map((space) => space.index);
}

/**
 * Quick Start: deal `QUICK_START_HAND` unowned planets to every crew, free of
 * charge, drawn from the pile of everything still in open orbit. Deeds are
 * *dealt*, not sold — a crew that spent its opening budget on rent is not being
 * punished with a second bill before the match has begun.
 */
export function dealQuickStart(state: GameState, rng: Rng): GameState {
	const pool = [...unownedPlanets(state)];
	const dealt: number[] = [];

	let next = state;
	for (const crew of state.players) {
		for (let card = 0; card < QUICK_START_HAND && pool.length > 0; card++) {
			const pick = Math.floor(rng() * pool.length);
			const index = pool[pick];
			if (index === undefined) break;

			pool.splice(pick, 1);
			dealt.push(index as number);
			next = dealDeed(next, index as number, crew.id);
		}
	}

	if (dealt.length === 0) return state;

	const names = dealt.map((index) => spaceAtWrapped(index).name).join(", ");

	return log(next, "", `Quick Start dealt ${dealt.length} planets at the double: ${names}.`);
}

/**
 * The Hostile Takeover bid a landing crew is offered, if the modifier is on and
 * the planet is both un-upgraded and worth the asking price to that crew — the
 * same one-offer-at-a-time rule that keeps rent and a purchase from mixing.
 */
export function takeoverOffer(
	state: GameState,
	spaceIndex: number,
	playerId: string,
): Decision | undefined {
	if (!state.modifiers.hostileTakeover) return undefined;

	const space = spaceAtWrapped(spaceIndex);
	if (space.kind !== "planet") return undefined;

	const deed = holdingAt(state, spaceIndex);
	if (deed === undefined || deed.ownerId === playerId || deed.mortgaged) return undefined;
	// An upgraded planet is a fortress, not a for sale sign.
	if (deed.builds > 0) return undefined;

	const buyer = findShip(state, playerId);
	const price = takeoverPrice(space);
	if (buyer === undefined || buyer.credits < price) return undefined;

	return {
		kind: "takeover",
		playerId: playerId,
		spaceIndex: spaceIndex,
		ownerId: deed.ownerId,
		price: price,
	};
}
