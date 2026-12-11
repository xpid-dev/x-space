/**
 * Pure, headless Space Monopoly state-transition engine.
 * No Svelte or DOM imports. Every public function is deterministic when given
 * an injected die roller and returns a fresh state object (never mutates input).
 */

import { BOARD, EARTH_INDEX, getSpace } from "./board";
import {
	type Card,
	createDeckState,
	DECK_NAMES,
	discardCard,
	drawCard,
	getCard,
	type Rng,
	randomRng,
	shuffle,
} from "./cards";
import {
	BOARD_SIZE,
	type ColorGroupId,
	type DeckId,
	type DiceResult,
	type GalaxySpace,
	type GameState,
	type MovementReport,
	type OwnedProperty,
	type Player,
	type PlayerColor,
	type PlayerCount,
	type PlayerIcon,
	type PropertySpace,
	type SpeedModifiers,
} from "./types";

export { type Rng, randomRng } from "./cards";
export type {
	DiceResult,
	GameState,
	MovementReport,
	MovementStep,
	Player,
	PlayerColor,
	PlayerCount,
	PlayerIcon,
	SpeedModifiers,
	TurnPhase,
} from "./types";

export { BOARD_SIZE };

/** Credits every player starts with. */
export const STARTING_CREDITS = 1500;
const EARTH_SPACE = getSpace(EARTH_INDEX);
/** Mission Grant collected when passing or landing on Earth (Space 0). */
export const MISSION_GRANT = EARTH_SPACE.kind === "earth" ? EARTH_SPACE.grant : 200;
/** Fuel credits paid to escape the Black Hole (manual or forced auto-pay). */
export const FUEL_COST = 100;
/** Failed escape rolls before fuel is paid automatically. */
export const AUTO_ESCAPE_TURNS = 3;
/** Spaces a wormhole warps a ship forward on landing. */
export const WORMHOLE_WARP = 14;
/** Maximum number of log entries kept in state. */
const MAX_LOG_ENTRIES = 40;
/** Maximum number of Outposts buildable on a single owned planet. */
export const MAX_OUTPOSTS = 3;
/** System Bonus: base rent multiplier for owning a full color pair. */
export const SYSTEM_BONUS_MULTIPLIER = 2;
/** Galaxies double the rent for each additional Galaxy the owner controls. */
export const GALAXY_RENT_GROWTH = 2;
/** Ratio applied when selling upgrades or mortgaging properties during liquidation. */
export const LIQUIDATION_RATIO = 0.5;
/** Rounds played before a Turn Limit match ends. */
export const TURN_LIMIT_ROUNDS = 20;
/** Hostile Takeover: buyout price multiplier over the base planet price. */
export const HOSTILE_TAKEOVER_MULTIPLIER = 2;
/** Properties dealt to each player by the Quick Start modifier. */
export const QUICK_START_DEALS = 2;
/** Keepable card id that frees a ship from the Black Hole. */
export const ESCAPE_THRUSTERS_CARD = "escape-thrusters";

/** Per-player customization chosen on the New Game Setup screen. */
export interface PlayerSetup {
	name?: string;
	color?: PlayerColor;
	icon?: PlayerIcon;
}

/** Optional configuration accepted by `createGame`. */
export interface GameSetup {
	players?: readonly PlayerSetup[];
	speed?: Partial<SpeedModifiers>;
}

const PLAYER_ICONS: PlayerIcon[] = ["rocket", "satellite", "orbit", "radar"];

/** Build cost of a single Outpost (half the planet price). */
export function outpostCost(space: PropertySpace): number {
	return Math.round(space.price / 2);
}

/** Build cost of the tier-4 Starbase (the full planet price). */
export function starbaseCost(space: PropertySpace): number {
	return space.price;
}

/** Credits recovered by mortgaging a property or selling it back (50% of price). */
export function mortgageValue(space: PropertySpace | GalaxySpace): number {
	return Math.round(space.price * LIQUIDATION_RATIO);
}

const PLAYER_COLORS: PlayerColor[] = ["cyan", "amber", "fuchsia", "emerald"];

/** Source of a single six-sided die outcome (1..6). */
export type DieRoller = () => number;

/** Default non-deterministic roller used by the UI. */
export const randomDie: DieRoller = () => 1 + Math.floor(Math.random() * 6);

function assertDie(value: number, which: string): void {
	if (!Number.isInteger(value) || value < 1 || value > 6) {
		throw new Error(`Die roller produced an invalid ${which} value: ${String(value)}.`);
	}
}

function clone(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((player) => ({ ...player, cards: [...player.cards] })),
		log: [...state.log],
		ownership: cloneOwnership(state.ownership),
		decks: {
			anomaly: {
				drawPile: [...state.decks.anomaly.drawPile],
				discardPile: [...state.decks.anomaly.discardPile],
			},
			transmission: {
				drawPile: [...state.decks.transmission.drawPile],
				discardPile: [...state.decks.transmission.discardPile],
			},
		},
		lastMovement: cloneMovement(state.lastMovement),
	};
}

/** Deep-copy the movement report so recorders never mutate a previous state. */
function cloneMovement(report: MovementReport | null): MovementReport | null {
	if (report === null) return null;
	return { ...report, steps: [...report.steps] };
}

function cloneOwnership(ownership: GameState["ownership"]): GameState["ownership"] {
	const copy: GameState["ownership"] = {};
	for (const key of Object.keys(ownership)) {
		const index = Number(key);
		copy[index] = { ...ownership[index] };
	}
	return copy;
}

function pushLog(state: GameState, message: string): void {
	state.log.push(message);
	if (state.log.length > MAX_LOG_ENTRIES) {
		state.log.splice(0, state.log.length - MAX_LOG_ENTRIES);
	}
}

function playerName(player: Player): string {
	return `P${player.id + 1}`;
}

// ---------------------------------------------------------------------------
// Movement reporting (pure presentation data recorded during transitions)
// ---------------------------------------------------------------------------

function emptyReport(player: Player): MovementReport {
	return {
		playerId: player.id,
		from: player.position,
		steps: [],
		warped: false,
		warpFrom: null,
		earthGrant: false,
		captured: false,
	};
}

/** Record one visual hop, creating the current roll's report when needed. */
function noteStep(
	state: GameState,
	player: Player,
	tile: number,
	warp: boolean,
	warpFrom: number | null,
): void {
	let report = state.lastMovement;
	if (report === null || report.playerId !== player.id) {
		report = emptyReport(player);
		state.lastMovement = report;
	}
	report.steps.push({ tile, warp });
	if (warp) {
		report.warped = true;
		report.warpFrom = warpFrom;
	}
}

/** Record the Mission Grant side-effect of passing (or landing on) Earth. */
function noteEarthGrant(state: GameState, player: Player): void {
	if (state.lastMovement === null || state.lastMovement.playerId !== player.id) {
		state.lastMovement = emptyReport(player);
	}
	state.lastMovement.earthGrant = true;
}

/** Record a Black Hole capture on the current roll's movement report. */
function noteCapture(state: GameState, player: Player): void {
	if (state.lastMovement === null || state.lastMovement.playerId !== player.id) {
		state.lastMovement = emptyReport(player);
	}
	state.lastMovement.captured = true;
}

/** Append every tile stepped between `from` and `to` travelling forward. */
function noteForwardPath(state: GameState, player: Player, from: number, steps: number): void {
	for (let i = 1; i <= steps; i++) {
		noteStep(state, player, (from + i) % BOARD_SIZE, false, null);
	}
}

/** Append every tile stepped between `from` and `to` travelling backward. */
function noteBackwardPath(state: GameState, player: Player, from: number, steps: number): void {
	for (let i = 1; i <= steps; i++) {
		noteStep(state, player, (((from - i) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE, false, null);
	}
}

/**
 * Create a new 2–4 player hotseat game with everyone docked at Earth.
 * `setup` optionally supplies player names/colors/icons and Fast-Pace
 * Modifiers; `rng` injects randomness for shuffles and Quick Start deals.
 */
export function createGame(
	playerCount: PlayerCount,
	setup: GameSetup = {},
	rng: Rng = randomRng,
): GameState {
	if (![2, 3, 4].includes(playerCount)) {
		throw new Error(`Unsupported player count: ${String(playerCount)}.`);
	}
	const speed: SpeedModifiers = {
		quickStart: setup.speed?.quickStart ?? false,
		turnLimit: setup.speed?.turnLimit ?? false,
		hostileTakeover: setup.speed?.hostileTakeover ?? false,
	};
	const usedColors = new Set<PlayerColor>();
	const players: Player[] = Array.from({ length: playerCount }, (_, id) => {
		const requested = setup.players?.[id];
		const name = requested?.name?.trim() ? requested.name.trim() : `Player ${id + 1}`;
		// Defensively keep colors unique: fall back to the first unused default.
		let color =
			requested?.color && !usedColors.has(requested.color) ? requested.color : PLAYER_COLORS[id];
		if (usedColors.has(color)) {
			color = PLAYER_COLORS.find((candidate) => !usedColors.has(candidate)) ?? color;
		}
		usedColors.add(color);
		const icon =
			requested?.icon && PLAYER_ICONS.includes(requested.icon) ? requested.icon : PLAYER_ICONS[id];
		return {
			id,
			name,
			color,
			icon,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			cards: [],
		};
	});
	const state: GameState = {
		playerCount,
		players,
		currentPlayerIndex: 0,
		turnNumber: 1,
		phase: "roll",
		dice: null,
		log: ["Mission start: all ships docked at Earth (GO)."],
		ownership: {},
		pending: null,
		winner: null,
		endingReason: null,
		speed,
		lastCard: null,
		decks: {
			anomaly: createDeckState("anomaly", rng),
			transmission: createDeckState("transmission", rng),
		},
		lastMovement: null,
	};
	const enabled = Object.entries(speed)
		.filter(([, on]) => on)
		.map(([key]) => key);
	if (enabled.length > 0) {
		pushLog(state, `Fast-Pace Modifiers active: ${enabled.join(", ")}.`);
	}
	if (speed.quickStart) {
		dealQuickStartProperties(state, rng);
	}
	return state;
}

/** Quick Start: deal 2 random unowned properties to each player. */
function dealQuickStartProperties(state: GameState, rng: Rng): void {
	const buyable = BOARD.filter((space) => space.kind === "property" || space.kind === "galaxy").map(
		(space) => space.index,
	);
	const dealt = shuffle(buyable, rng);
	let cursor = 0;
	for (const player of state.players) {
		const picks = dealt.slice(cursor, cursor + QUICK_START_DEALS);
		cursor += QUICK_START_DEALS;
		for (const index of picks) {
			state.ownership[index] = { owner: player.id, mortgaged: false, outposts: 0, starbase: false };
		}
		const names = picks.map((index) => getSpace(index).name).join(" & ");
		pushLog(state, `Quick Start: ${playerName(player)} deploys to ${names}.`);
	}
}

/** Award the Mission Grant when a move wraps past (or lands exactly on) Earth. */
function grantIfPassedEarth(state: GameState, player: Player, from: number, to: number): void {
	// A single move is at most 12 spaces, so at most one wrap can occur.
	if (to < from) {
		player.credits += MISSION_GRANT;
		noteEarthGrant(state, player);
		pushLog(state, `${playerName(player)} passed Earth — Mission Grant +${MISSION_GRANT}¢.`);
	}
}

/** Resolve the space a ship landed on. Wormholes warp exactly once (no chain loops). */
function resolveLanding(state: GameState, player: Player): void {
	const space = getSpace(player.position);
	if (space.kind === "wormhole") {
		const from = player.position;
		const target = (from + WORMHOLE_WARP) % BOARD_SIZE;
		grantIfPassedEarth(state, player, from, target);
		noteStep(state, player, target, true, from);
		player.position = target;
		pushLog(
			state,
			`${playerName(player)} entered ${space.name} — warped 14 spaces to ${getSpace(target).name}.`,
		);
		// The destination wormhole must NOT warp again, or ships would loop forever.
		return;
	}
	if (space.kind === "blackhole") {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		noteCapture(state, player);
		pushLog(
			state,
			`${playerName(player)} was caught by the Black Hole — trapped in the Event Horizon!`,
		);
	}
}

/** Advance a ship clockwise by `steps`, applying Earth grant and landing effects. */
function advancePlayer(state: GameState, player: Player, steps: number): void {
	const from = player.position;
	const to = (from + steps) % BOARD_SIZE;
	grantIfPassedEarth(state, player, from, to);
	noteForwardPath(state, player, from, steps);
	player.position = to;
	resolveLanding(state, player);
}

/**
 * Roll 2d6 for the active player and resolve movement, landing effects and
 * the resulting economy (card draw, purchase prompt, rent, upgrade prompt,
 * or hostile takeover offer).
 * Inject `rollDie` and `rng` for deterministic tests; defaults to `Math.random`.
 */
export function rollDiceAndMove(
	state: GameState,
	rollDie: DieRoller = randomDie,
	rng: Rng = randomRng,
): GameState {
	if (state.winner !== null) {
		throw new Error("Cannot roll dice: the game is already over.");
	}
	if (state.phase !== "roll") {
		throw new Error("Cannot roll dice: the turn has already been resolved.");
	}
	if (state.pending !== null) {
		throw new Error("Cannot roll dice: resolve the pending decision first.");
	}
	const next = clone(state);
	next.lastMovement = null;
	const player = next.players[next.currentPlayerIndex];

	const die1 = rollDie();
	assertDie(die1, "first");
	const die2 = rollDie();
	assertDie(die2, "second");
	const total = die1 + die2;
	const isDoubles = die1 === die2;
	const dice: DiceResult = { die1, die2, total, isDoubles };
	next.dice = dice;

	if (player.inBlackHole) {
		if (isDoubles) {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			advancePlayer(next, player, total);
			resolveEconomy(next, player, rng);
			pushLog(
				next,
				`${playerName(player)} rolled doubles (${die1}+${die2}) and escaped the Black Hole!`,
			);
		} else {
			player.blackHoleTurns += 1;
			if (player.blackHoleTurns >= AUTO_ESCAPE_TURNS) {
				const paid = charge(next, player, FUEL_COST, null, "emergency fuel");
				player.inBlackHole = false;
				player.blackHoleTurns = 0; // reset after forced escape, paid or not
				if (paid) {
					pushLog(
						next,
						`${playerName(player)} failed to escape ${AUTO_ESCAPE_TURNS} times — forced to pay ${FUEL_COST}¢ fuel and drift free.`,
					);
				}
			} else {
				pushLog(
					next,
					`${playerName(player)} rolled ${die1}+${die2} — no doubles, still trapped (${player.blackHoleTurns}/${AUTO_ESCAPE_TURNS} fuel attempts).`,
				);
			}
		}
		next.phase = "end";
		return next;
	}

	advancePlayer(next, player, total);
	resolveEconomy(next, player, rng);
	next.phase = "end";
	return next;
}

/** Pay fuel credits to escape the Black Hole before rolling.
 * The player stays on Space 14 but may roll and move this same turn.
 */
export function payBlackHoleFuel(state: GameState): GameState {
	if (state.phase !== "roll") {
		throw new Error("Cannot pay fuel: the turn has already been resolved.");
	}
	if (state.winner !== null) {
		throw new Error("Cannot pay fuel: the game is already over.");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player.inBlackHole) {
		throw new Error(`${playerName(player)} is not trapped in the Black Hole.`);
	}
	if (player.credits < FUEL_COST) {
		throw new Error(
			`${playerName(player)} cannot afford ${FUEL_COST}¢ fuel — escape by rolling doubles instead.`,
		);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	mover.credits -= FUEL_COST;
	mover.inBlackHole = false;
	mover.blackHoleTurns = 0;
	pushLog(next, `${playerName(mover)} paid ${FUEL_COST}¢ fuel and escaped the Event Horizon.`);
	return next;
}

/**
 * Play a kept Escape Thrusters card to escape the Black Hole for free.
 * The card is consumed; the player may roll and move this same turn.
 */
export function useEscapeThrusters(state: GameState): GameState {
	if (state.phase !== "roll") {
		throw new Error("Escape Thrusters can only be played before rolling.");
	}
	if (state.winner !== null) {
		throw new Error("Cannot play Escape Thrusters: the game is already over.");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player.inBlackHole) {
		throw new Error(`${playerName(player)} is not trapped in the Black Hole.`);
	}
	if (!player.cards.includes(ESCAPE_THRUSTERS_CARD)) {
		throw new Error(`${playerName(player)} does not hold an Escape Thrusters card.`);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	mover.cards = mover.cards.filter((cardId) => cardId !== ESCAPE_THRUSTERS_CARD);
	mover.inBlackHole = false;
	mover.blackHoleTurns = 0;
	pushLog(next, `${playerName(mover)} fired the Escape Thrusters — free of the Event Horizon!`);
	return next;
}

/** Advance to the next active player, skipping eliminated (bankrupt) ships. */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "end") {
		throw new Error("Cannot end turn: the roll has not been resolved yet.");
	}
	if (state.winner !== null) {
		throw new Error("Cannot end turn: the game is already over.");
	}
	const next = clone(state);
	const pending = next.pending;
	const mover = next.players[next.currentPlayerIndex];
	if (pending?.kind === "liquidation") {
		throw new Error(
			`Cannot end turn: ${playerName(mover)} still owes ${pending.amount}¢ — settle the debt or declare bankruptcy.`,
		);
	}
	// Optional landing offers lapse if the player ends the turn without deciding.
	if (pending?.kind === "buy") {
		pushLog(next, `${playerName(mover)} let the purchase offer lapse.`);
	}
	next.pending = null;

	const total = next.playerCount;
	let steps = 0;
	let index = next.currentPlayerIndex;
	for (;;) {
		steps += 1;
		index = (index + 1) % total;
		if (!next.players[index].bankrupt) break;
	}
	if (next.currentPlayerIndex + steps >= total) {
		next.turnNumber += 1;
	}
	next.currentPlayerIndex = index;
	next.phase = "roll";
	if (next.speed.turnLimit && next.turnNumber > TURN_LIMIT_ROUNDS && next.winner === null) {
		finishByTurnLimit(next);
	}
	return next;
}

// ---------------------------------------------------------------------------
// Economy: ownership, rent, upgrades, liquidation & bankruptcy
// ---------------------------------------------------------------------------

/** Ownership record for a space, or undefined when unclaimed. */
export function getOwnership(state: GameState, spaceIndex: number): OwnedProperty | undefined {
	return state.ownership[spaceIndex];
}

/** Narrow a board index to a buyable space (planet, moon or Galaxy). */
export function getBuyableSpace(spaceIndex: number): PropertySpace | GalaxySpace {
	const space = getSpace(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`${space.name} is not for sale.`);
	}
	return space;
}

/** True when `playerId` owns both properties of the given color group. */
export function ownsPair(state: GameState, playerId: number, group: ColorGroupId): boolean {
	const members = BOARD.filter((space) => space.kind === "property" && space.group === group);
	return (
		members.length === 2 &&
		members.every((space) => state.ownership[space.index]?.owner === playerId)
	);
}

/** Number of Galaxies currently owned by `playerId`. */
export function countGalaxiesOwned(state: GameState, playerId: number): number {
	return BOARD.filter(
		(space) => space.kind === "galaxy" && state.ownership[space.index]?.owner === playerId,
	).length;
}

/** The next buildable upgrade on a space, or null when nothing can be built. */
export interface UpgradeOffer {
	readonly kind: "outpost" | "starbase";
	readonly cost: number;
}

export function nextUpgradeOffer(state: GameState, spaceIndex: number): UpgradeOffer | null {
	const space = getSpace(spaceIndex);
	if (space.kind !== "property") return null;
	const record = state.ownership[spaceIndex];
	if (!record || record.mortgaged) return null;
	if (record.outposts < MAX_OUTPOSTS) {
		return { kind: "outpost", cost: outpostCost(space) };
	}
	if (!record.starbase && ownsPair(state, record.owner, space.group)) {
		return { kind: "starbase", cost: starbaseCost(space) };
	}
	return null;
}

/**
 * Canonical rent for a space (0 when unowned, mortgaged, or not rentable).
 * Planets scale by Outposts/Starbase and the System Bonus; Galaxies scale
 * with the total number of Galaxies the owner controls.
 */
export function computeRent(state: GameState, spaceIndex: number): number {
	const space = getSpace(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return 0;
	const record = state.ownership[spaceIndex];
	if (!record || record.mortgaged) return 0;
	if (space.kind === "galaxy") {
		const owned = countGalaxiesOwned(state, record.owner);
		return owned <= 0 ? 0 : space.baseRent * GALAXY_RENT_GROWTH ** (owned - 1);
	}
	if (record.outposts === 0 && !record.starbase && ownsPair(state, record.owner, space.group)) {
		return space.rents[0] * SYSTEM_BONUS_MULTIPLIER;
	}
	return space.rents[Math.min(record.outposts, MAX_OUTPOSTS)];
}

/**
 * Deduct `amount` from `payer`, paying `creditorId` when set. When the payer
 * cannot afford it, a liquidation decision is queued instead of going negative.
 * Returns true when the charge was paid in full.
 */
function charge(
	state: GameState,
	payer: Player,
	amount: number,
	creditorId: number | null,
	reason: string,
): boolean {
	if (amount <= 0) return true;
	if (payer.credits >= amount) {
		payer.credits -= amount;
		if (creditorId !== null) {
			const creditor = state.players[creditorId];
			creditor.credits += amount;
			pushLog(state, `${playerName(payer)} paid ${amount}¢ ${reason} to ${playerName(creditor)}.`);
		} else {
			pushLog(state, `${playerName(payer)} paid ${amount}¢ ${reason}.`);
		}
		return true;
	}
	state.pending = { kind: "liquidation", amount, creditorId };
	pushLog(state, `${playerName(payer)} cannot afford ${amount}¢ ${reason} — liquidation required!`);
	return false;
}

/** Apply purchase/rent/upgrade effects after a ship lands on a space. */
function resolveEconomy(state: GameState, player: Player, rng: Rng, allowDraw = true): void {
	const space = getSpace(player.position);
	if (space.kind === "card") {
		if (allowDraw) {
			drawAndApplyCard(state, player, space.deck, rng);
		}
		return;
	}
	if (space.kind !== "property" && space.kind !== "galaxy") return;
	const record = state.ownership[space.index];
	if (!record) {
		state.pending = { kind: "buy", spaceIndex: space.index };
		pushLog(state, `${playerName(player)} may claim ${space.name} for ${space.price}¢.`);
		return;
	}
	if (record.owner === player.id) {
		if (nextUpgradeOffer(state, space.index) !== null) {
			state.pending = { kind: "upgrade", spaceIndex: space.index };
		}
		return;
	}
	if (record.mortgaged) {
		pushLog(state, `${playerName(player)} landed on ${space.name} — mortgaged, no rent due.`);
		return;
	}
	// Hostile Takeover: an un-upgraded enemy world can be bought out at 2× price.
	if (state.speed.hostileTakeover && record.outposts === 0 && !record.starbase) {
		const price = space.price * HOSTILE_TAKEOVER_MULTIPLIER;
		state.pending = { kind: "takeover", spaceIndex: space.index, price };
		pushLog(
			state,
			`${playerName(player)} may invoke Hostile Takeover on ${space.name} for ${price}¢ (2× base).`,
		);
		return;
	}
	charge(state, player, computeRent(state, space.index), record.owner, `rent for ${space.name}`);
}

// ---------------------------------------------------------------------------
// Interstellar cards: draw, reshuffle & effect application
// ---------------------------------------------------------------------------

/** Count the Outposts (not Starbases) a player has built across all worlds. */
export function countOutpostsOwned(state: GameState, playerId: number): number {
	let total = 0;
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		const record = state.ownership[index];
		if (record.owner === playerId) {
			total += record.outposts;
		}
	}
	return total;
}

/** Move a ship to an absolute index, applying Earth grant, landing and economy. */
function moveShipTo(state: GameState, player: Player, target: number, rng: Rng): void {
	const from = player.position;
	const to = ((target % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	grantIfPassedEarth(state, player, from, to);
	noteForwardPath(state, player, from, (to - from + BOARD_SIZE) % BOARD_SIZE);
	player.position = to;
	resolveLanding(state, player);
	resolveEconomy(state, player, rng, false);
}

/** Retreat a ship backward by `steps` spaces (no Earth grant for passing). */
function moveShipBack(state: GameState, player: Player, steps: number, rng: Rng): void {
	const from = player.position;
	const to = (((from - steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	noteBackwardPath(state, player, from, steps);
	player.position = to;
	resolveLanding(state, player);
	resolveEconomy(state, player, rng, false);
}

/** Draw the top card of a deck, discard it, and apply its effect. */
function drawAndApplyCard(state: GameState, player: Player, deck: DeckId, rng: Rng): void {
	const { cardId, next } = drawCard(state.decks[deck], rng);
	state.decks[deck] = discardCard(next, cardId);
	const card = getCard(cardId);
	state.lastCard = { deck, cardId };
	pushLog(state, `${playerName(player)} drew ${DECK_NAMES[deck]}: ${card.name}.`);
	applyCardEffect(state, player, card, rng);
}

/** Deterministically apply a drawn card's effect to the (already cloned) state. */
function applyCardEffect(state: GameState, player: Player, card: Card, rng: Rng): void {
	const effect = card.effect;
	switch (effect.type) {
		case "collect": {
			player.credits += effect.amount;
			pushLog(state, `${playerName(player)} collected ${effect.amount}¢ from the Bank.`);
			break;
		}
		case "collectPerGalaxy": {
			const owned = countGalaxiesOwned(state, player.id);
			const amount = effect.amount * owned;
			if (amount > 0) {
				player.credits += amount;
				pushLog(
					state,
					`${playerName(player)} collected ${amount}¢ (${effect.amount}¢ × ${owned} ${owned === 1 ? "Galaxy" : "Galaxies"}).`,
				);
			} else {
				pushLog(state, `${playerName(player)} owns no Galaxies — no grant collected.`);
			}
			break;
		}
		case "collectPerOutpost": {
			const outposts = countOutpostsOwned(state, player.id);
			const amount = effect.amount * outposts;
			if (amount > 0) {
				player.credits += amount;
				pushLog(
					state,
					`${playerName(player)} collected ${amount}¢ (${effect.amount}¢ × ${outposts} Outposts).`,
				);
			} else {
				pushLog(state, `${playerName(player)} owns no Outposts — no payout due.`);
			}
			break;
		}
		case "collectFromEachOpponent": {
			let total = 0;
			for (const opponent of state.players) {
				if (opponent.bankrupt || opponent.id === player.id) continue;
				const paid = Math.min(opponent.credits, effect.amount);
				opponent.credits -= paid;
				total += paid;
			}
			player.credits += total;
			pushLog(state, `${playerName(player)} collected ${total}¢ in tolls from opponents.`);
			break;
		}
		case "pay": {
			charge(state, player, effect.amount, null, "in mission costs");
			break;
		}
		case "payPerOutpost": {
			const outposts = countOutpostsOwned(state, player.id);
			const amount = effect.amount * outposts;
			if (amount > 0) {
				charge(state, player, amount, null, `(${effect.amount}¢ × ${outposts} Outposts)`);
			} else {
				pushLog(state, `${playerName(player)} owns no Outposts — no damage taken.`);
			}
			break;
		}
		case "payHalfCredits": {
			const amount = Math.floor(player.credits / 2);
			if (amount > 0) {
				charge(state, player, amount, null, "to shielding repairs");
			} else {
				pushLog(state, `${playerName(player)} has nothing left to lose.`);
			}
			break;
		}
		case "payEachOpponent": {
			const opponents = state.players.filter(
				(other) => !other.bankrupt && other.id !== player.id,
			).length;
			const amount = effect.amount * opponents;
			if (amount > 0) {
				charge(
					state,
					player,
					amount,
					null,
					`in tribute to ${String(opponents)} ${opponents === 1 ? "opponent" : "opponents"}`,
				);
				// Distribute the tribute after a successful single charge.
				if (state.pending === null || state.pending.kind !== "liquidation") {
					const share = Math.floor(amount / Math.max(1, opponents));
					let distributed = 0;
					for (const other of state.players) {
						if (other.bankrupt || other.id === player.id) continue;
						const give = Math.min(share, amount - distributed);
						other.credits += give;
						distributed += give;
					}
				}
			}
			break;
		}
		case "moveTo": {
			moveShipTo(state, player, effect.target, rng);
			break;
		}
		case "advance": {
			const target = player.position + effect.steps;
			moveShipTo(state, player, target, rng);
			break;
		}
		case "moveBack": {
			moveShipBack(state, player, effect.steps, rng);
			break;
		}
		case "moveToNearestUnowned": {
			let destination = -1;
			for (let offset = 1; offset < BOARD_SIZE; offset++) {
				const index = (player.position + offset) % BOARD_SIZE;
				const space = getSpace(index);
				if (
					(space.kind === "property" || space.kind === "galaxy") &&
					state.ownership[index] === undefined
				) {
					destination = index;
					break;
				}
			}
			if (destination >= 0) {
				pushLog(state, `${playerName(player)} salvaged a course to ${getSpace(destination).name}.`);
				moveShipTo(state, player, destination, rng);
			} else {
				player.credits += 50;
				pushLog(state, `${playerName(player)} found no unclaimed worlds — salvaged 50¢ instead.`);
			}
			break;
		}
		case "keepCard": {
			player.cards.push(card.id);
			pushLog(state, `${playerName(player)} kept the ${card.name} card.`);
			break;
		}
	}
}

/** Dismiss the drawn-card dialog (the effect has already been applied). */
export function dismissCard(state: GameState): GameState {
	if (state.lastCard === null) {
		throw new Error("No card is currently displayed.");
	}
	const next = clone(state);
	next.lastCard = null;
	return next;
}

/** Claim the space currently offered for purchase. */
export function buyProperty(state: GameState): GameState {
	if (state.pending?.kind !== "buy") {
		throw new Error("No property is currently on offer.");
	}
	const space = getBuyableSpace(state.pending.spaceIndex);
	const player = state.players[state.currentPlayerIndex];
	if (player.credits < space.price) {
		throw new Error(`${playerName(player)} cannot afford ${space.name} (${space.price}¢).`);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	mover.credits -= space.price;
	next.ownership[space.index] = {
		owner: mover.id,
		mortgaged: false,
		outposts: 0,
		starbase: false,
	};
	next.pending = null;
	pushLog(next, `${playerName(mover)} claimed ${space.name} for ${space.price}¢.`);
	return next;
}

/** Decline the property currently on offer; it stays unowned. */
export function passPurchase(state: GameState): GameState {
	if (state.pending?.kind !== "buy") {
		throw new Error("No property is currently on offer.");
	}
	const space = getSpace(state.pending.spaceIndex);
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	next.pending = null;
	pushLog(next, `${playerName(mover)} passed on ${space.name}.`);
	return next;
}

/** Build the next available upgrade (Outpost, then Starbase) on own landing. */
export function buildUpgrade(state: GameState): GameState {
	if (state.pending?.kind !== "upgrade") {
		throw new Error("No upgrade is currently on offer.");
	}
	const spaceIndex = state.pending.spaceIndex;
	const space = getSpace(spaceIndex);
	const offer = nextUpgradeOffer(state, spaceIndex);
	if (!offer) {
		throw new Error(`No upgrades are available on ${space.name}.`);
	}
	const player = state.players[state.currentPlayerIndex];
	if (player.credits < offer.cost) {
		throw new Error(`${playerName(player)} cannot afford the ${offer.kind} (${offer.cost}¢).`);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	const record = next.ownership[spaceIndex];
	mover.credits -= offer.cost;
	if (offer.kind === "outpost") {
		record.outposts += 1;
		pushLog(
			next,
			`${playerName(mover)} built an Outpost on ${space.name} for ${offer.cost}¢ (${record.outposts}/${MAX_OUTPOSTS}).`,
		);
	} else {
		record.starbase = true;
		pushLog(
			next,
			`${playerName(mover)} constructed a Starbase on ${space.name} for ${offer.cost}¢!`,
		);
	}
	next.pending = null;
	return next;
}

/** Skip building on the space currently on offer. */
export function skipUpgrade(state: GameState): GameState {
	if (state.pending?.kind !== "upgrade") {
		throw new Error("No upgrade is currently on offer.");
	}
	const space = getSpace(state.pending.spaceIndex);
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	next.pending = null;
	pushLog(next, `${playerName(mover)} skipped building on ${space.name}.`);
	return next;
}

/** Raise funds by mortgaging one of the active player's unmortgaged properties. */
export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	if (state.pending?.kind !== "liquidation") {
		throw new Error("Mortgages are only available while liquidating a debt.");
	}
	const space = getSpace(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`${space.name} cannot be mortgaged.`);
	}
	const player = state.players[state.currentPlayerIndex];
	const record = state.ownership[spaceIndex];
	if (!record || record.owner !== player.id) {
		throw new Error(`${playerName(player)} does not own ${space.name}.`);
	}
	if (record.mortgaged) {
		throw new Error(`${space.name} is already mortgaged.`);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	next.ownership[spaceIndex].mortgaged = true;
	const value = mortgageValue(space);
	mover.credits += value;
	pushLog(next, `${playerName(mover)} mortgaged ${space.name} for ${value}¢.`);
	return next;
}

/** Sell one Outpost (or the Starbase) back to the bank at 50% of its build cost. */
export function sellUpgrade(state: GameState, spaceIndex: number): GameState {
	if (state.pending?.kind !== "liquidation") {
		throw new Error("Upgrades can only be sold while liquidating a debt.");
	}
	const space = getSpace(spaceIndex);
	if (space.kind !== "property") {
		throw new Error(`${space.name} has no upgrades to sell.`);
	}
	const player = state.players[state.currentPlayerIndex];
	const record = state.ownership[spaceIndex];
	if (!record || record.owner !== player.id) {
		throw new Error(`${playerName(player)} does not own ${space.name}.`);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	const target = next.ownership[spaceIndex];
	let value: number;
	if (target.starbase) {
		target.starbase = false;
		value = Math.round(starbaseCost(space) * LIQUIDATION_RATIO);
		pushLog(next, `${playerName(mover)} sold the Starbase on ${space.name} for ${value}¢.`);
	} else if (target.outposts > 0) {
		target.outposts -= 1;
		value = Math.round(outpostCost(space) * LIQUIDATION_RATIO);
		pushLog(next, `${playerName(mover)} sold an Outpost on ${space.name} for ${value}¢.`);
	} else {
		throw new Error(`${space.name} has no upgrades to sell.`);
	}
	mover.credits += value;
	return next;
}

/** Pay off the outstanding debt once enough credits have been raised. */
export function settleDebt(state: GameState): GameState {
	if (state.pending?.kind !== "liquidation") {
		throw new Error("There is no outstanding debt to settle.");
	}
	const debt = state.pending;
	const player = state.players[state.currentPlayerIndex];
	if (player.credits < debt.amount) {
		throw new Error(`${playerName(player)} still cannot afford ${debt.amount}¢.`);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	charge(next, mover, debt.amount, debt.creditorId, "debt payment");
	next.pending = null;
	return next;
}

/** Declare the active player bankrupt: forfeit credits, release properties, eliminate. */
export function declareBankruptcy(state: GameState): GameState {
	if (state.pending?.kind !== "liquidation") {
		throw new Error("No liquidation is in progress.");
	}
	const creditorId = state.pending.creditorId;
	const next = clone(state);
	const player = next.players[next.currentPlayerIndex];
	next.pending = null;
	player.bankrupt = true;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;

	const forfeited = player.credits;
	if (creditorId !== null && forfeited > 0) {
		const creditor = next.players[creditorId];
		creditor.credits += forfeited;
		pushLog(
			next,
			`${playerName(player)} surrendered ${forfeited}¢ to ${playerName(creditor)} before collapsing.`,
		);
	} else if (forfeited > 0) {
		pushLog(next, `${playerName(player)} forfeited ${forfeited}¢ to the Bank.`);
	}
	player.credits = 0;

	const released: number[] = [];
	for (const key of Object.keys(next.ownership)) {
		const index = Number(key);
		if (next.ownership[index].owner === player.id) {
			delete next.ownership[index];
			released.push(index);
		}
	}
	if (released.length > 0) {
		pushLog(
			next,
			`${playerName(player)}'s ${String(released.length)} property claim${released.length === 1 ? "" : "s"} reverted to unowned.`,
		);
	}
	pushLog(next, `${playerName(player)} is BANKRUPT — eliminated from the game!`);
	checkVictory(next);
	return next;
}

/** Set `winner` when only one non-bankrupt commander remains. */
function checkVictory(state: GameState): void {
	if (state.winner !== null) return;
	const active = state.players.filter((player) => !player.bankrupt);
	if (active.length === 1) {
		state.winner = active[0].id;
		state.endingReason = "last-standing";
		pushLog(state, `${playerName(active[0])} is the last commander standing — VICTORY!`);
	}
}

// ---------------------------------------------------------------------------
// Hostile Takeover & Turn Limit
// ---------------------------------------------------------------------------

/**
 * Net worth used by the Turn Limit modifier: credits plus the value of owned
 * properties (mortgaged worlds count for nothing) and upgrades at liquidation
 * value.
 */
export function computeNetWorth(state: GameState, playerId: number): number {
	const player = state.players[playerId];
	if (player.bankrupt) return 0;
	let worth = player.credits;
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		const record = state.ownership[index];
		if (record.owner !== playerId) continue;
		const space = getBuyableSpace(index);
		if (!record.mortgaged) {
			worth += space.price;
			if (space.kind === "property") {
				worth += Math.round(record.outposts * outpostCost(space) * LIQUIDATION_RATIO);
				if (record.starbase) {
					worth += Math.round(starbaseCost(space) * LIQUIDATION_RATIO);
				}
			}
		}
	}
	return worth;
}

/** End a Turn Limit match: the highest net worth among survivors wins (ties → lowest seat). */
function finishByTurnLimit(state: GameState): void {
	let best: Player | null = null;
	for (const player of state.players) {
		if (player.bankrupt) continue;
		if (best === null || computeNetWorth(state, player.id) > computeNetWorth(state, best.id)) {
			best = player;
		}
	}
	if (best !== null) {
		state.winner = best.id;
		state.endingReason = "turn-limit";
		pushLog(
			state,
			`Turn limit reached after ${TURN_LIMIT_ROUNDS} rounds — ${playerName(best)} wins with ${computeNetWorth(state, best.id)}¢ net worth!`,
		);
	}
}

/** Accept the Hostile Takeover offer: buy the un-upgraded world from its owner at 2× price. */
export function acceptTakeover(state: GameState): GameState {
	if (state.pending?.kind !== "takeover") {
		throw new Error("No Hostile Takeover is currently on offer.");
	}
	const offer = state.pending;
	const space = getBuyableSpace(offer.spaceIndex);
	const player = state.players[state.currentPlayerIndex];
	if (player.credits < offer.price) {
		throw new Error(
			`${playerName(player)} cannot afford the ${offer.price}¢ takeover of ${space.name}.`,
		);
	}
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	const creditorId = next.ownership[offer.spaceIndex].owner;
	mover.credits -= offer.price;
	next.players[creditorId].credits += offer.price;
	next.ownership[offer.spaceIndex] = {
		owner: mover.id,
		mortgaged: false,
		outposts: 0,
		starbase: false,
	};
	next.pending = null;
	pushLog(
		next,
		`${playerName(mover)} invoked Hostile Takeover — bought ${space.name} from ${playerName(next.players[creditorId])} for ${offer.price}¢!`,
	);
	return next;
}

/** Decline the Hostile Takeover offer and pay the normal rent instead. */
export function declineTakeover(state: GameState): GameState {
	if (state.pending?.kind !== "takeover") {
		throw new Error("No Hostile Takeover is currently on offer.");
	}
	const offer = state.pending;
	const space = getSpace(offer.spaceIndex);
	const next = clone(state);
	const mover = next.players[next.currentPlayerIndex];
	const creditorId = next.ownership[offer.spaceIndex].owner;
	const rent = computeRent(next, offer.spaceIndex);
	next.pending = null;
	charge(next, mover, rent, creditorId, `rent for ${space.name}`);
	return next;
}
