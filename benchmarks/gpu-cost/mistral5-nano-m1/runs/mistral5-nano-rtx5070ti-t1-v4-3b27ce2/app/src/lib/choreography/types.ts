export type MotionPhase = "idle" | "dice" | "settle" | "flight" | "arrival";
export type EffectKind = "none" | "warp" | "black-hole";

export interface FlightPoint {
	position: number;
	at: number;
}

/** A view-only transform timeline; logical game state remains in GameState. */
export interface FlightFrame {
	id: number;
	playerId: string;
	kind: "hop" | "warp" | "capture";
	points: readonly FlightPoint[];
	duration: number;
	/** Start offsets for overlapping hop lifts in a continuous flight frame. */
	hopOffsets?: readonly number[];
	/** Individual lift duration when hopOffsets is present. */
	hopDuration?: number;
}
