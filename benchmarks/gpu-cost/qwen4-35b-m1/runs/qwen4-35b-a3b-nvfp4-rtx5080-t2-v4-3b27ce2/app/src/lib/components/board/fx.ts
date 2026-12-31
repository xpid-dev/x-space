/** Choreography FX states a tile can render (keyed by seq to retrigger). */
export type FxKind = "portal" | "shock" | "grant" | "capture" | "lock" | "hop";

export interface TileFx {
	kind: FxKind;
	seq: number;
}
