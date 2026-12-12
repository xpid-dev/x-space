/**
 * The headless turn engine: pure state transitions, no Svelte and no DOM.
 *
 * Every exported function takes the current `GameState` and returns a *new*
 * `GameState`; nothing is ever mutated in place. That is what makes the state
 * safe to hold in a `$state.raw` store, to `structuredClone` inside a test, and
 * to serialise into `localStorage` later on.
 *
 * A turn is resolved in one call (`rollDiceAndMove`): fly, then land. What
 * happens on landing — the warp toll, the rent, the card drawn from a draw pile,
 * the purchase, takeover or upgrade offer, and the liquidation desk a broke crew
 * is pushed into — is decided here, from the money rules kept in `economy.ts`
 * and the card rules kept in `cards.ts`, before the die reaches the next crew.
 *
 * Dice always come from an injected `Rng` (see `rng.ts`), so the engine never
 * calls `Math.random()` internally and any sequence of rolls can be replayed.
 */

import {
	BLACK_HOLE_INDEX,
	BOARD_ID,
	DICE_FACES,
	ENGINE_SCHEMA_VERSION,
	FUEL_ESCAPE_COST,
	findShip,
	GO_INDEX,
	log,
	MISSION_GRANT,
	moveShip,
	ROUND_CAP,
	STARTING_CREDITS,
	spaceAtWrapped,
	TRAPPED_TURN_LIMIT,
} from "./board";
import { createDecks, deckAt, drawCard, holdsCard, spendKeptCard, THRUSTERS_ID } from "./cards";
import {
	bestBuildOffer,
	build,
	buildCost,
	declareVictory,
	dischargeDebt,
	isGameOver,
	landlordId,
	liquidationDesk,
	liquidationValue,
	mortgage,
	payRent,
	rentFor,
	sellBuildings,
	takeOwnership,
	transferDeed,
} from "./economy";
import { dealQuickStart, resolveModifiers, roundCapFor, takeoverOffer } from "./modifiers";
import type {
	BuildTier,
	Decision,
	DiceRoll,
	EngineSettings,
	GameState,
	LiquidationOption,
	ModifierConfig,
	Movement,
	Rng,
	Ship,
	ShipClass,
	ShipHue,
} from "./types";

/** The only turn state that still accepts player input. */
const OPEN_PHASE = "awaiting-roll" as const satisfies GameState["phase"];

/* -------------------------------------------------------------------------- */
/* Queries                                                                    */
/* -------------------------------------------------------------------------- */

/** True while the turn still accepts input (and a match is still being won). */
export function isOpenTurn(state: GameState): boolean {
	return state.phase === OPEN_PHASE && isGameOver(state) === false;
}

/** The ship whose turn it is (may be `undefined` once everyone is bankrupt). */
export function activeShip(state: GameState): Ship | undefined {
	return state.players[state.currentPlayerIndex];
}

/** Ships that are still playing (eliminated ships are skipped in turn order). */
export function activePlayers(state: GameState): Ship[] {
	return state.players.filter((ship) => !ship.bankrupt);
}

/** Turn order starting from the active ship, skipping eliminated crews. */
export function turnOrder(state: GameState): Ship[] {
	const active = activePlayers(state);
	const first = activeShip(state);
	const start = active.findIndex((ship) => ship.id === first?.id);
	if (start < 0) return active;
	return [...active.slice(start), ...active.slice(0, start)];
}

/** The number the last roll put on the table (`0` before the first roll). */
export function rolledTotal(roll: DiceRoll | null): number {
	return roll === null ? 0 : roll.die1 + roll.die2;
}

/** Doubles free a trapped ship, so the UI has to be able to say "DOUBLES". */
export function isDoubles(roll: DiceRoll | null): boolean {
	return roll !== null && roll.die1 === roll.die2;
}

/** The decision the acting crew still owes (`null` while the deck is idle). */
export function pendingDecision(state: GameState): Decision | null {
	return state.decision;
}

/**
 * Hand the pending offer back untouched: an unanswered Buy or Build prompt dies
 * with the turn, and so do the log lines that were quoting it.
 */
export function declineOffer(state: GameState): GameState {
	if (state.decision === null) return state;

	return { ...state, decision: null, log: state.log.filter((entry) => entry.pending !== true) };
}

/** The cheapest thing a broke crew could sell (what Resolve defaults to). */
export function cheapestLiquidation(state: GameState): LiquidationOption | undefined {
	const desk = state.decision;
	if (desk === null || desk.kind !== "liquidation") return undefined;

	return liquidationDesk(state, desk.playerId).at(0);
}

/* -------------------------------------------------------------------------- */
/* Dice                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Rolls the two dice that drive a turn. `rng` is injected (and defaults to
 * `Math.random`) so a test can script the exact faces it needs: `turn(3, 3)`
 * and `turn(2, 4)` both total 6, and only the first one is doubles.
 */
export function rollDice(state: Pick<GameState, "settings">, rng: Rng = Math.random): DiceRoll {
	const faces = state.settings.dieFaces;
	const die1 = Math.floor(rng() * faces) + 1;
	const die2 = Math.floor(rng() * faces) + 1;

	return { die1: die1, die2: die2, faces: faces };
}

/* -------------------------------------------------------------------------- */
/* Construction                                                               */
/* -------------------------------------------------------------------------- */

export interface CreateGameOptions {
	/** Credits each crew launches with (default `1200`). */
	readonly startCredits?: number;
	/** Custom ship names, one per seat. */
	readonly names?: readonly string[];
	/** Custom cockpit hues, one per seat (the setup screen offers four). */
	readonly hues?: readonly ShipHue[];
	/** Custom ship classes, one per seat (the setup screen offers four). */
	readonly shipClasses?: readonly ShipClass[];
	/** Custom pilot ranks, one per seat. */
	readonly ranks?: readonly string[];
	/** Full laps before the match is called on points (0 disables the cap). */
	readonly roundCap?: number;
	/** Which of the three optional Speed Modifiers are switched on. */
	readonly modifiers?: Partial<ModifierConfig>;
	/** The shuffle source, so a seeded match always deals the same card order. */
	readonly rng?: Rng;
}

/** Pilot ranks, one per seat, shown under the ship name in the HUD. */
const RANKS: readonly [string, string, string, string] = [
	"Captain",
	"Navigator",
	"Engineer",
	"Marine",
];

/** Cockpit hues, in seat order. */
const HUES: readonly ShipHue[] = ["ion", "plasma", "ember", "quartz"];

/** Ship classes, in seat order: the silhouette painted inside a crew's hue. */
const CLASSES: readonly ShipClass[] = ["dart", "wraith", "sentinel", "rogue"];

/** Creates a fresh match: 2-4 ships parked at Earth, waiting for a roll. */
export function createGame(playerCount: 2 | 3 | 4, options: CreateGameOptions = {}): GameState {
	if (playerCount < 2 || playerCount > 4) {
		throw new Error(`A hotseat match needs 2, 3 or 4 crews (got ${playerCount}).`);
	}

	const startCredits = options.startCredits ?? STARTING_CREDITS;
	const modifiers = resolveModifiers(options.modifiers);
	const rng = options.rng ?? Math.random;

	const settings: EngineSettings = {
		dieFaces: DICE_FACES,
		missionGrant: MISSION_GRANT,
		fuelEscapeCost: FUEL_ESCAPE_COST,
		trappedTurnLimit: TRAPPED_TURN_LIMIT,
		startCredits: startCredits,
		roundCap: options.roundCap ?? roundCapFor(modifiers, ROUND_CAP),
		// A Turn Limit match is decided on what a crew is *worth*, which is the
		// only way the 20-round cap cannot simply reward whoever hoarded cash.
		roundCapScoring: modifiers.turnLimit ? "netWorth" : "credits",
	};

	const ships: Ship[] = [];

	for (let seat = 0; seat < playerCount; seat++) {
		ships.push({
			id: `P${seat + 1}`,
			name: options.names?.[seat] ?? `Ship ${String.fromCharCode(65 + seat)}`,
			role: options.ranks?.[seat] ?? RANKS[seat] ?? RANKS[0],
			hue: options.hues?.[seat] ?? HUES[seat] ?? "ion",
			shipClass: options.shipClasses?.[seat] ?? CLASSES[seat] ?? "dart",
			kept: [],
			credits: startCredits,
			zone: "station",
			position: GO_INDEX,
			inBlackHole: false,
			blackHoleTurns: 0,
			earthBonusApplied: false,
			escapedThisTurn: false,
			bankrupt: false,
			path: null,
		});
	}

	const fresh: GameState = {
		schemaVersion: ENGINE_SCHEMA_VERSION,
		boardId: BOARD_ID,
		players: ships,
		currentPlayerIndex: 0,
		phase: OPEN_PHASE,
		lastRoll: null,
		log: [],
		round: 1,
		turn: 1,
		holdings: [],
		decks: createDecks(rng),
		lastCard: null,
		modifiers: modifiers,
		decision: null,
		result: null,
		settings: settings,
	};

	// Quick Start deals the opening hand out before anyone can roll, so the
	// first crew to roll already flies into a contested board.
	return modifiers.quickStart ? dealQuickStart(fresh, rng) : fresh;
}

/* -------------------------------------------------------------------------- */
/* Landing                                                                    */
/* -------------------------------------------------------------------------- */

function withShip(state: GameState, seat: number, ship: Ship): GameState {
	const players = [...state.players];
	players[seat] = ship;
	return { ...state, players: players };
}

function nameAt(index: number): string {
	return spaceAtWrapped(index).name;
}

/**
 * Charge one space's rent, quoted from the state *before* any money moves. A
 * crew that owes a landlord pays; a crew that owes nobody (open orbit, or a
 * mortgaged deed, or its own property) pays nothing; and a crew that cannot
 * cover the bill is pushed onto the liquidation desk by `spend()` rather than
 * quietly allowed to go into the red.
 */
function chargeRent(state: GameState, index: number, payerId: string): GameState {
	const rent = rentFor(state, index);
	if (rent === 0) return state;

	const landlord = landlordId(state, index);
	if (landlord === "" || landlord === payerId) return state;

	return payRent(state, index, payerId);
}

/**
 * Everything a flight owes, in the order the board bills it: the Warp Gate that
 * flung the ship (a gate never skips its own toll), then the space the ship
 * finally stood on. A flight that only *passed* a gate owes it nothing.
 */
function payFees(state: GameState, flight: Movement, playerId: string): GameState {
	const gate = flight.warpFrom;
	if (gate === null || gate === flight.position)
		return chargeRent(state, flight.position, playerId);

	return chargeRent(chargeRent(state, gate, playerId), flight.position, playerId);
}

/**
 * The offer a landing crew gets for the space it stood on: an Upgrade prompt on
 * property it already holds, otherwise a Buy prompt for anything still in open
 * orbit that it can afford. Rent and purchase never mix — a crew that had to
 * raise funds on landing gets neither.
 */
function offerDeal(state: GameState, flight: Movement, playerId: string): GameState {
	const ship = findShip(state, playerId);
	if (ship === undefined) return state;

	const space = spaceAtWrapped(flight.position);
	const deed = state.holdings.find((holding) => holding.index === flight.position);

	if (deed !== undefined) {
		if (deed.ownerId !== playerId || deed.mortgaged) return state;

		const offer = bestBuildOffer(state, flight.position, playerId);
		return offer === undefined
			? state
			: {
					...state,
					decision: { kind: "build", playerId: playerId, spaceIndex: flight.position, ...offer },
				};
	}

	if (landlordId(state, flight.position) !== "") return state;
	if (space.kind !== "planet" && space.kind !== "warpGate") return state;
	if (ship.credits < space.basePrice) return state;

	return {
		...state,
		decision: {
			kind: "purchase",
			playerId: playerId,
			spaceIndex: flight.position,
			price: space.basePrice,
		},
	};
}

/**
 * Resolve a whole flight: the money it owes first, then whatever the space it
 * landed on hands out (a card from a draw pile, otherwise a Buy / Takeover /
 * Upgrade offer), then the win check. A crew that had to liquidate on landing
 * is already dealt with by the time an offer would have appeared, which is why
 * the checks run in that order — and why a crew ever only ever owes one thing.
 */
function land(state: GameState, flight: Movement, playerId: string, rng: Rng): GameState {
	const paid = payFees(state, flight, playerId);
	if (findShip(paid, playerId)?.bankrupt === true) return endMatch(paid, "last-crew-standing");

	// A draw pile bills nothing: it hands over a card instead, and the card
	// decides what else has to happen (rent, money, or a flight elsewhere).
	const pile = deckAt(flight.position);
	if (pile !== undefined)
		return endMatch(drawCard(paid, pile, playerId, rng), "last-crew-standing");

	// Hostile Takeover: an un-upgraded planet in another crew's name is for sale
	// at twice the list price, and that bid is the one offer this turn gets.
	const bid = takeoverOffer(paid, flight.position, playerId);
	if (bid !== undefined) {
		return endMatch({ ...paid, decision: bid }, "last-crew-standing");
	}

	return endMatch(offerDeal(paid, flight, playerId), "last-crew-standing");
}

/** Call the match as soon as fewer than two crews are still playing. */
function endMatch(state: GameState, reason: "last-crew-standing" | "round-cap"): GameState {
	if (activePlayers(state).length > 1) return state;
	return declareVictory(state, reason);
}

/* -------------------------------------------------------------------------- */
/* Turn transitions                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Rolls the dice and resolves the whole turn in one call:
 *
 * 1. the dice are rolled (doubles free a ship trapped in the Event Horizon);
 * 2. the ship flies clockwise, warps 14 spaces forward if it lands on a Warp
 *    Gate, and collects the Mission Grant whenever the flight passes or reaches
 *    Earth;
 * 3. whatever that flight owes is paid — warp toll first, then rent, then the
 *    liquidation desk if the hold cannot cover the bill;
 * 4. whatever the crew can still afford to buy or upgrade is offered to it;
 * 5. the turn ends up `turn-resolved`, which unlocks `endTurn`.
 *
 * A trapped ship that rolls non-doubles *stays* in the Black Hole and burns
 * another trapped turn, and on its third trapped turn it burns fuel instead.
 */
export function rollDiceAndMove(state: GameState, rng: Rng = Math.random): GameState {
	if (!isOpenTurn(state)) return state;

	const seat = state.currentPlayerIndex;
	const ship = state.players[seat];
	if (ship === undefined || ship.bankrupt) return state;

	const dice = rollDice(state, rng);
	const total = rolledTotal(dice);
	const trapped = ship.inBlackHole;

	let flight: Movement | null;
	let fuel = 0;
	const notes: string[] = [];

	if (!trapped) {
		flight = moveShip(state, ship.position, total);
		notes.push(
			`Rolled ${dice.die1} + ${dice.die2} = ${total}. Flew ${total} spaces to ${nameAt(flight.position)}.`,
		);
	} else if (isDoubles(dice)) {
		flight = moveShip(state, BLACK_HOLE_INDEX, total);
		notes.push(
			`Rolled ${dice.die1} + ${dice.die2} = ${total}. Doubles — the Event Horizon lets ${ship.id} go.`,
		);
		notes.push(`Escaped to ${nameAt(flight.position)}.`);
	} else if (ship.blackHoleTurns + 1 >= state.settings.trappedTurnLimit) {
		fuel = state.settings.fuelEscapeCost;
		flight = moveShip(state, BLACK_HOLE_INDEX, total);
		notes.push(`Burned ${fuel} CR of fuel to escape the Event Horizon.`);
		notes.push(`Escaped to ${nameAt(flight.position)}.`);
	} else {
		flight = null;
		notes.push(
			`Rolled ${dice.die1} + ${dice.die2} = ${total}, no doubles. Still inside the Event Horizon (turn ${ship.blackHoleTurns + 1} of ${state.settings.trappedTurnLimit}).`,
		);
	}

	const grant = flight?.grant ?? 0;
	// Landing in the Event Horizon (or failing to fly out of it) keeps a ship
	// trapped; a normal flight — including one that finally escapes — moves it.
	const dived = !trapped && flight !== null && flight.position === BLACK_HOLE_INDEX;

	const updated: Ship =
		flight === null
			? {
					...ship,
					inBlackHole: true,
					blackHoleTurns: ship.blackHoleTurns + 1,
					escapedThisTurn: false,
					path: null,
				}
			: dived
				? {
						...ship,
						zone: "orbit",
						position: flight.position,
						inBlackHole: true,
						blackHoleTurns: 0,
						escapedThisTurn: false,
						path: flight,
					}
				: {
						...ship,
						credits: ship.credits + grant - fuel,
						zone: "orbit",
						position: flight.position,
						inBlackHole: false,
						blackHoleTurns: 0,
						escapedThisTurn: trapped,
						earthBonusApplied:
							ship.earthBonusApplied || (grant > 0 && flight.position === GO_INDEX),
						path: flight,
					};

	let next = withShip({ ...state, phase: "turn-resolved", lastRoll: dice }, seat, updated);

	for (const note of notes) {
		next = log(next, ship.id, note);
	}

	if (flight !== null && flight.warpFrom !== null) {
		next = log(
			next,
			ship.id,
			`Warped through ${nameAt(flight.warpFrom)} to ${nameAt(flight.position)}.`,
		);
	}

	if (grant > 0) {
		next = log(next, ship.id, `Mission Grant: +${grant} CR.`);
	}

	// A ship that stayed in the Event Horizon owes the pit nothing but the fuel
	// burned above, and a ship that flew *out* of it owes nothing either.
	if (flight === null || trapped) return next;

	return land(next, flight, ship.id, rng);
}

/**
 * Buys a ship out of the Event Horizon for `settings.fuelEscapeCost` CR before
 * it rolls. The ship is freed immediately; its next roll moves it normally. A
 * crew whose hold cannot cover the fuel has to sell what it owns first, which is
 * the same liquidation desk rent bills use, and a crew with nothing left to sell
 * is stranded until it rolls doubles.
 */
export function payFuelEscape(state: GameState, seat = state.currentPlayerIndex): GameState {
	if (!isOpenTurn(state)) return state;

	const ship = state.players[seat];
	if (ship === undefined || !ship.inBlackHole) return state;

	const fuel = state.settings.fuelEscapeCost;

	if (ship.credits < fuel) {
		if (liquidationValue(state, ship.id) < fuel) {
			return log(
				state,
				ship.id,
				`Stranded: ${ship.credits} CR in the hold and nothing to sell. Roll doubles to get out.`,
			);
		}

		return {
			...state,
			decision: { kind: "liquidation", playerId: ship.id, debt: fuel, creditorId: "" },
		};
	}

	const freed: Ship = {
		...ship,
		credits: ship.credits - fuel,
		inBlackHole: false,
		blackHoleTurns: 0,
		escapedThisTurn: false,
		path: null,
	};

	return log(
		withShip(state, seat, freed),
		ship.id,
		`Burned ${fuel} CR of fuel to escape the Event Horizon.`,
	);
}

/** The seat the die passes to next, skipping eliminated crews. */
export function nextSeat(state: GameState): number {
	const seats = state.players.length;

	for (let offset = 1; offset <= seats; offset++) {
		const seat = (state.currentPlayerIndex + offset) % seats;
		const ship = state.players[seat];
		if (ship !== undefined && !ship.bankrupt) return seat;
	}

	return state.currentPlayerIndex;
}

/**
 * Ends the active turn: drops whatever the crew was offered but never spent,
 * clears the flight path of the previous roll (so the next ship starts on a
 * clean board) and advances `currentPlayerIndex` to the next seat that is still
 * playing, skipping eliminated crews. A round is counted whenever turn order
 * wraps back past the first seat, and the round cap crowns the richest crew once
 * the cap runs out (the stalemate rule).
 */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "turn-resolved") return state;

	// An unanswered debt is settled on the way out: the crew sells and mortgages
	// what it can and pays the landlord, or goes under. Nobody is left owing
	// money once the die moves on, so `endTurn` always rotates or ends the match.
	const settled = answerDesk(state);
	if (settled.result !== null) return settled;

	const playing = activePlayers(settled);
	if (playing.length < 2) return settled;

	// An offer nobody answered dies with the turn, and so do its prompt lines.
	const handed: GameState = {
		...settled,
		decision: null,
		log: settled.log.filter((entry) => entry.pending !== true),
	};

	const seat = nextSeat(handed);
	const closesRound = seat <= handed.currentPlayerIndex;
	const round = handed.round + (closesRound ? 1 : 0);

	const ended: GameState = {
		...handed,
		currentPlayerIndex: seat,
		phase: OPEN_PHASE,
		lastRoll: null,
		// A card is only ever on screen for the turn that drew it, and a new
		// match starts with both piles empty rather than with one card missing.
		lastCard: null,
		turn: handed.turn + 1,
		round: round,
		players: handed.players.map((ship) => (ship.path === null ? ship : { ...ship, path: null })),
	};

	if (round > ended.settings.roundCap) {
		return declareVictory(ended, "round-cap");
	}

	const receiver = ended.players[seat];

	return receiver === undefined
		? ended
		: log(ended, "", `Handed the die to ${receiver.id}. ${receiver.name} is up.`);
}

/* -------------------------------------------------------------------------- */
/* Decisions                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Take the property the turn is standing on, if it is still on the table.
 * Nothing else changes hands, and an unanswered offer dies with the turn.
 */
export function buyProperty(state: GameState): GameState {
	const deal = state.decision;
	if (deal === null || deal.kind !== "purchase") return state;

	const buyer = findShip(state, deal.playerId);
	if (buyer === undefined || buyer.credits < deal.price) return state;

	return log(
		takeOwnership({ ...state, decision: null }, deal.spaceIndex, deal.playerId),
		deal.playerId,
		`Bought ${nameAt(deal.spaceIndex)} for ${deal.price} CR.`,
	);
}

/**
 * Pay a Hostile Takeover bid: the planet changes crews at twice the list price
 * and the landlord is paid what the property is worth. A bid nobody answers dies
 * with the turn, exactly like a purchase nobody answers.
 */
export function answerTakeover(state: GameState): GameState {
	const bid = state.decision;
	if (bid === null || bid.kind !== "takeover") return state;

	const buyer = findShip(state, bid.playerId);
	if (buyer === undefined || buyer.credits < bid.price) return state;

	return log(
		transferDeed({ ...state, decision: null }, bid.spaceIndex, bid.playerId, bid.price),
		bid.playerId,
		`Took ${nameAt(bid.spaceIndex)} off ${bid.ownerId} for ${bid.price} CR (Hostile Takeover).`,
	);
}

/**
 * Burn a kept Escape Thrusters card to fly clear of the Event Horizon for
 * nothing. The card leaves the crew's hand, the pit lets go, and the crew still
 * needs its roll to actually move — the same deal paying fuel credits gives.
 */
export function useThrusters(state: GameState, seat = state.currentPlayerIndex): GameState {
	if (!isOpenTurn(state)) return state;

	const ship = state.players[seat];
	if (ship === undefined || !ship.inBlackHole || !holdsCard(state, ship.id, THRUSTERS_ID)) {
		return state;
	}

	const freed: Ship = {
		...ship,
		inBlackHole: false,
		blackHoleTurns: 0,
		escapedThisTurn: false,
		path: null,
	};
	const spent = spendKeptCard(withShip({ ...state }, seat, freed), ship.id, THRUSTERS_ID);

	return log(spent, ship.id, `Burned Escape Thrusters: ${ship.id} is clear of the Event Horizon.`);
}

/**
 * Park a build tier on a space the acting crew already owns (or hold the line
 * and spend nothing). `tier` comes from `buildOffer()`; an unaffordable tier does
 * nothing, because the engine never lets a crew spend credits it does not have.
 */
export function upgrade(state: GameState, tier: BuildTier = "outpost"): GameState {
	const deal = state.decision;
	if (deal === null || deal.kind !== "build") return state;

	const space = spaceAtWrapped(deal.spaceIndex);
	const cost = buildCost(space, tier);
	const owner = findShip(state, deal.playerId);
	if (cost === 0 || owner === undefined || owner.credits < cost) return state;

	// `build()` moves the credits and parks the tier; the log line quotes the
	// rent the space now asks for, which is the same figure the tile paints.
	const parked = build({ ...state, decision: null }, deal.spaceIndex, tier);

	return log(
		parked,
		deal.playerId,
		`Parked ${tier === "starbase" ? "a Starbase" : "an Outpost"} on ${space.name} for ${cost} CR (rent now ${rentFor(parked, deal.spaceIndex)} CR).`,
	);
}

export function answerDesk(state: GameState): GameState {
	const desk = state.decision;
	if (desk === null || desk.kind !== "liquidation") return state;

	let raised: GameState = { ...state, decision: null };

	for (let line = 0; line < 4; line += 1) {
		const payer = findShip(raised, desk.playerId);
		const option = liquidationDesk(raised, desk.playerId).at(0);
		if (payer === undefined || payer.credits >= desk.debt || option === undefined) break;

		raised =
			option.kind === "sell" ? sellBuildings(raised, option.index) : mortgage(raised, option.index);
	}

	// What was raised goes to the landlord; a crew that still cannot cover the
	// rent is pushed onto the liquidation desk by `spend()` rather than
	// quietly allowed to go into the red.
	return discharge(raised, desk);
}

/**
 * Hand everything a crew owns back to open orbit and give the creditor whatever
 * is left in the hold: the fast lane out of a bad lap, and the only way a match
 * ends with one crew short of the last four.
 */
export function declareBankruptcy(state: GameState): GameState {
	const desk = state.decision;
	if (desk === null || desk.kind !== "liquidation") return state;

	return discharge(state, desk);
}

/** Settle what is owed, or wipe the debtor out when the hold cannot cover it. */
function discharge(state: GameState, desk: Extract<Decision, { kind: "liquidation" }>): GameState {
	const cleared = { ...state, decision: null };

	return endMatch(
		dischargeDebt(cleared, desk.playerId, desk.debt, desk.creditorId),
		"last-crew-standing",
	);
}
