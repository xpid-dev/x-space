export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const WORMHOLE_DISTANCE = BOARD_SIZE / 2;

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;

export const DICE_COUNT = 2;
export const DICE_SIDES = 6;
export const BLACK_HOLE_MAX_TURNS = 3;
export const TURN_LIMIT_ROUNDS = 20;
export const QUICK_START_PROPERTIES_PER_PLAYER = 2;
export const HOSTILE_TAKEOVER_MULTIPLIER = 2;
export const AUCTION_MIN_INCREMENT = 10;
export const AUCTION_INCREMENT_PERCENT = 10;

export const PLAYER_COUNTS = [2, 3, 4] as const;
export const PLAYER_COLORS = ["cyan", "amber", "violet", "rose"] as const;
export const PLAYER_ICONS = ["rocket", "satellite", "orbit", "star"] as const;
export const AI_PROFILES = ["conservative", "aggressive"] as const;
export const AI_PROFILE_COPY = {
	conservative: {
		label: "Conservative",
		description: "Keeps a larger credit reserve and favors safe upgrades.",
	},
	aggressive: {
		label: "Aggressive",
		description: "Buys and develops assets sooner to pressure opponents.",
	},
} as const;

export const MAX_OUTPOSTS = 3;
export const STARBASE_TIER = 4;
export const ASSET_TIERS = [0, 1, 2, 3, STARBASE_TIER] as const;
export const SYSTEM_BONUS_MULTIPLIER = 2;
export const RENT_ESCALATION_START_ROUND = 3;
export const RENT_ESCALATION_INTERVAL = 1;
export const RENT_ESCALATION_STEP = 1;
export const ACTIVITY_LIMIT = 100;

export const DEFAULT_MODIFIERS = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
} as const;

export function assertDice(dice: readonly number[]): void {
	if (
		!Array.isArray(dice) ||
		dice.length !== DICE_COUNT ||
		!Array.from(dice).every((die) => Number.isInteger(die) && die >= 1 && die <= DICE_SIDES)
	) {
		throw new RangeError(`Dice must contain ${DICE_COUNT} integers from 1 to ${DICE_SIDES}`);
	}
}

export function hasDoubles(dice: readonly number[]): boolean {
	return dice.every((die) => die === dice[0]);
}

export function upgradeCost(basePrice: number): number {
	return Math.floor(basePrice / 2);
}

export function upgradeResaleValue(basePrice: number): number {
	return Math.floor(upgradeCost(basePrice) / 2);
}

export function mortgageValue(basePrice: number): number {
	return Math.floor(basePrice / 2);
}

export function auctionIncrement(basePrice: number): number {
	return Math.max(AUCTION_MIN_INCREMENT, Math.ceil((basePrice * AUCTION_INCREMENT_PERCENT) / 100));
}
