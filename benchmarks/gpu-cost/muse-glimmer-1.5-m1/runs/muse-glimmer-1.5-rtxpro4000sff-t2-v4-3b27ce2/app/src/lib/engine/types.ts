export const SECTORS = [
	"inner-rock",
	"red-frontier",
	"asteroid-belt",
	"jovian-system",
	"ringed-sector",
	"ice-giants",
	"kuiper-edge",
	"home-orbit",
] as const;
export type Sector = (typeof SECTORS)[number];

export const GALAXIES = ["Andromeda", "Whirlpool", "Sombrero", "Triangulum"] as const;
export type GalaxyName = (typeof GALAXIES)[number];

export type CornerKind = "earth" | "wormhole-alpha" | "blackhole" | "wormhole-beta";
export type CardDeck = "cosmic-anomaly" | "subspace-transmission";

interface BaseSpace {
	index: number;
	name: string;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerKind;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	sector: Sector;
	price: number;
	baseRent: number;
	/** Rent by tier: base, then escalating tiers. rentTiers[0] === baseRent (single source of truth). */
	rentTiers: readonly number[];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	galaxy: GalaxyName;
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export const HULLS = ["Vanguard", "Cassini", "Helios", "Aegis"] as const;
export type Hull = (typeof HULLS)[number];

export interface Player {
	id: number;
	name: string;
	hull: Hull;
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export type Roll = readonly [number, number];

export interface GameState {
	players: readonly Player[];
	currentPlayerIndex: number;
	lastRoll: Roll | null;
}

export interface RollResult {
	state: GameState;
	roll: Roll;
	/** Dice steps only (destination indices stepped through), excluding any warp hop. */
	path: readonly number[];
	/** Whether the Earth Mission Grant was credited this roll (exactly once, if at all). */
	passedEarth: boolean;
	warpedFrom?: 7 | 21;
	/** Player ends this roll trapped in the Black Hole. */
	trapped: boolean;
	/** Player was freed from the Black Hole this roll (doubles or auto-pay). */
	escaped: boolean;
	/** Credits auto-paid for a 3rd failed Black Hole escape roll (0 otherwise). */
	autoPaid: number;
	/** Earth grant credited this roll (200 or 0). */
	payout: number;
}
