export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const CORNER_INDICES = [
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	BLACK_HOLE_INDEX,
	WORMHOLE_BETA_INDEX,
] as const;

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const WORMHOLE_DISTANCE = BOARD_SIZE / 2;
