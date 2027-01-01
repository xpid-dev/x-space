/** Pure domain types for Space Monopoly. No Svelte or DOM imports. */

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const WORMHOLE_BETA_INDEX = 21;
export const BLACK_HOLE_INDEX = 14;
export const STARTING_CREDITS = 1500;
export const EARTH_BONUS = 200;
export const ESCAPE_FUEL_COST = 50;
export const WORMHOLE_SPAN = 14;

export type CornerKind = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

export interface CornerSpace {
	kind: "corner";
	corner: CornerKind;
	name: string;
	index: number;
}

export type RentTiers = [number, number, number, number, number];

export interface PropertySpace {
	kind: "property";
	name: string;
	index: number;
	groupId: string;
	groupName: string;
	/** CSS custom-property name for the sector ribbon, e.g. `--sector-inner-rock`. */
	sectorToken: string;
	price: number;
	rentTiers: RentTiers;
}

export interface GalaxySpace {
	kind: "galaxy";
	name: string;
	index: number;
	price: number;
	rentTiers: RentTiers;
}

export type CardDeck = "anomaly" | "subspace";

export interface CardSpace {
	kind: "card";
	deck: CardDeck;
	name: string;
	index: number;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	name: string;
	/** Hull class key: `vanguard` | `cassini` | `helios` | `aegis`. */
	hull: string;
	/** Livery color (hex) used for the ship token and standings. */
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	round: number;
}

export type DiceRoll = readonly [number, number];

export interface Warp {
	from: number;
	to: number;
}

export interface RollResult {
	state: GameState;
	dice: DiceRoll;
	/**
	 * Every ring index stepped onto by the dice, in order, excluding the start
	 * and excluding a warp destination. Empty when a trapped player stays put.
	 */
	path: number[];
	/** Single Earth grant for the roll: 200 if the dice or a warp crossed 0, else 0. */
	earthBonus: 0 | typeof EARTH_BONUS;
	warped: Warp | null;
	/** True when the player ends the roll trapped in the Black Hole. */
	trapped: boolean;
	/** True when a trapped player was freed by this roll. */
	escaped: boolean;
}

export interface RollOptions {
	/** Injected dice. Takes precedence over `rng`. Must be two integers 1–6. */
	dice?: DiceRoll;
	/** Injected RNG returning values in `[0, 1)`. Used only when `dice` is absent. */
	rng?: () => number;
	/** When trapped: voluntarily burn 50 CR fuel to escape and move by the roll. */
	payEscape?: boolean;
}
