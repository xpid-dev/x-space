export type PlayerCount = 2 | 3 | 4;

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	group: SectorGroup;
	/** Base price in credits. */
	price: number;
	/** Rent tiers for 0, 1, 2, 3 outposts. Starbase tier is derived in M2. */
	rent: readonly [number, number, number, number];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	/** Rent tiers by number of Galaxies owned (0 unused, 1-3 galaxies). */
	rent: readonly [number, number, number, number];
}

export type CardDeck = "anomaly" | "subspace";

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	deck: CardDeck;
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	color: string;
	hull: HullId;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
}

export interface RollResult {
	dice: readonly [number, number];
	total: number;
	/** Dice-step positions visited, in order (excludes start, includes dice landing). */
	steps: number[];
	/** True when any +200 Earth grant was credited (dice pass or Wormhole Beta warp). */
	passedEarth: boolean;
	/** Entry wormhole landed on by dice: 'alpha' (7->21) or 'beta' (21->7). */
	wormhole: "alpha" | "beta" | null;
	/** True when the player ends the roll trapped in the Black Hole. */
	trapped: boolean;
	/** True when a previously trapped player was freed by this roll. */
	escaped: boolean;
	/** True when a trapped player auto-paid 50 CR on their 3rd trapped turn. */
	autoPaid: boolean;
}
