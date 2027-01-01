export type PlayerCount = 2 | 3 | 4;

export type HullId = "Vanguard" | "Cassini" | "Helios" | "Aegis";

export interface HullInfo {
	id: HullId;
	label: string;
	color: string;
}

export const HULLS: HullInfo[] = [
	{ id: "Vanguard", label: "Vanguard", color: "#4be1ff" },
	{ id: "Cassini", label: "Cassini", color: "#4fe3a5" },
	{ id: "Helios", label: "Helios", color: "#ffb84d" },
	{ id: "Aegis", label: "Aegis", color: "#8f7bff" },
];

export type SpaceKind = "property" | "galaxy" | "card" | "corner";

export interface BaseSpace {
	index: number;
	name: string;
	kind: SpaceKind;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	sectorId: string;
	sectorLabel: string;
	price: number;
	/** [base, +1 outpost, +2, +3, Starbase] */
	rentTiers: [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	sectorId: string;
	sectorLabel: string;
	price: number;
	rentTiers: [number, number, number, number, number];
}

export type CardDeck = "anomaly" | "subspace";

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: CardDeck;
}

export type CornerId = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export type GamePhase = "awaiting-roll" | "awaiting-end";

export interface DiceRoll {
	d1: number;
	d2: number;
}

/** View-layer animation contract: dice-step indices only; warp is a jump. */
export interface MoveRecord {
	playerId: number;
	from: number;
	/** Indices stepped through, in order (excludes the warp jump). Empty when trapped. */
	path: number[];
	warpedTo?: number;
	earthPassed: boolean;
	trapped: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: GamePhase;
	lastRoll: DiceRoll | null;
	lastMove: MoveRecord | null;
}
