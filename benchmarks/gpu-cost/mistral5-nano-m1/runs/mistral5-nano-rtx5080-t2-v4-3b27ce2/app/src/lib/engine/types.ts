export type PlayerCount = 2 | 3 | 4;
export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	id: number;
	name: string;
	hull: HullClass;
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface Dice {
	first: number;
	second: number;
	total: number;
	doubles: boolean;
}

export type TurnPhase = "awaitingRoll" | "awaitingEndTurn" | "awaitingFuelOrEnd";

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: TurnPhase;
	/** Dice from a failed trapped roll, retained until fuel or End Turn resolves them. */
	pendingDice: Dice | null;
}

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit"
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "earth"
	| "wormhole"
	| "black-hole";

export type EmblemKind =
	| "earth"
	| "planet"
	| "moon"
	| "galaxy"
	| "anomaly"
	| "transmission"
	| "wormhole"
	| "black-hole"
	| "gateway";

interface SpaceBase {
	position: number;
	name: string;
	colorGroup: SectorGroup;
	color: string;
	emblem: EmblemKind;
	price: number;
	/** Base rent followed by Outpost 1–3 / Starbase tiers. */
	rentTiers: readonly number[];
	readout: string;
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	colorGroup: Exclude<
		SectorGroup,
		"galaxy" | "anomaly" | "subspace" | "earth" | "wormhole" | "black-hole"
	>;
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	colorGroup: "galaxy";
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	colorGroup: "anomaly" | "subspace";
	deck: "anomaly" | "transmission";
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	colorGroup: "earth" | "wormhole" | "black-hole";
	mechanic: "earth" | "wormholeAlpha" | "blackHole" | "wormholeBeta";
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type EscapeReason = "doubles" | "fuel" | "auto-fuel";

export type GameEvent =
	| { type: "earth"; position: 0; amount: 200 }
	| { type: "warp"; from: 7 | 21; to: 21 | 7; passesEarth: boolean }
	| { type: "trap"; position: 14 }
	| { type: "escape"; reason: EscapeReason; from: 14; to: number }
	| { type: "hold"; turns: number; autoPayFailed: boolean };

export interface RollResult {
	state: GameState;
	dice: Dice;
	/** Normal clockwise tile visits, excluding the wormhole jump vector. */
	path: number[];
	events: GameEvent[];
}
