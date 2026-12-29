import { createGame } from "$lib/engine/game";
import {
	BLACK_HOLE_INDEX,
	BLACK_HOLE_MAX_TURNS,
	STARTING_CREDITS,
	TURN_LIMIT_ROUNDS,
} from "$lib/engine/rules";
import type { AssetTier, GameOptions, GameState, PlayerCount } from "$lib/engine/types";

export const SCENARIOS = [
	"rent",
	"upgrade",
	"starbase",
	"liquidation",
	"bankruptcy",
	"upgrade-liquidation",
	"upgrade-cancel",
	"black-hole-final",
	"escape",
	"escape-final",
	"turn-limit",
	"repeat-card",
] as const;
export type Scenario = (typeof SCENARIOS)[number];

export function parseScenario(value: string | null): Scenario | null {
	return SCENARIOS.find((scenario) => scenario === value) ?? null;
}

export function createScenario(
	name: Scenario,
	playerCount: PlayerCount,
	options: GameOptions = {},
): GameState {
	let state = createGame(playerCount, options);
	const own = (spaceIndex: number, ownerId: number, tier: AssetTier = 0): void => {
		state = {
			...state,
			assets: state.assets.map((asset) =>
				asset.spaceIndex === spaceIndex ? { ...asset, ownerId, tier, mortgaged: false } : asset,
			),
		};
	};
	const setPlayer = (playerId: number, credits: number, position = 0): void => {
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === playerId
					? { ...player, credits, position, inBlackHole: false, blackHoleTurns: 0 }
					: player,
			),
		};
	};

	switch (name) {
		case "rent":
			own(2, 1);
			break;
		case "upgrade":
			own(2, 0);
			break;
		case "starbase":
			own(1, 0, 3);
			own(2, 0, 3);
			break;
		case "liquidation":
			own(2, 1);
			own(5, 0, 1);
			own(6, 0);
			setPlayer(0, 0);
			break;
		case "bankruptcy":
			for (const index of [3, 10, 17, 24]) own(index, 1);
			own(2, 1);
			own(5, 0, 2);
			own(6, 0);
			setPlayer(0, 0, 22);
			break;
		case "upgrade-liquidation":
			own(2, 0);
			own(1, 0, 1);
			own(5, 0);
			setPlayer(0, 0);
			break;
		case "upgrade-cancel":
			own(2, 0, 1);
			setPlayer(0, 0);
			break;
		case "black-hole-final":
			state = {
				...state,
				players: state.players.map((player) =>
					player.id === 0
						? {
								...player,
								credits: 0,
								position: BLACK_HOLE_INDEX,
								inBlackHole: true,
								blackHoleTurns: BLACK_HOLE_MAX_TURNS,
							}
						: player,
				),
			};
			break;
		case "escape":
		case "escape-final":
			state = {
				...state,
				players: state.players.map((player) =>
					player.id === 0
						? {
								...player,
								position: BLACK_HOLE_INDEX,
								inBlackHole: true,
								blackHoleTurns: name === "escape-final" ? BLACK_HOLE_MAX_TURNS - 1 : 1,
								heldCards: ["escape-thrusters"],
							}
						: player,
				),
				decks: {
					...state.decks,
					"subspace-transmission": {
						...state.decks["subspace-transmission"],
						draw: state.decks["subspace-transmission"].draw.filter(
							(card) => card !== "escape-thrusters",
						),
					},
				},
			};
			break;
		case "repeat-card": {
			const cosmic = state.decks["cosmic-anomaly"];
			state = {
				...state,
				players: state.players.map((player) =>
					player.id < 2 ? { ...player, position: 2 } : player,
				),
				decks: {
					...state.decks,
					"cosmic-anomaly": {
						...cosmic,
						draw: ["solar-wind"],
						discard: cosmic.draw.filter((card) => card !== "solar-wind"),
					},
				},
			};
			break;
		}
		case "turn-limit":
			setPlayer(0, STARTING_CREDITS + 200);
			setPlayer(1, STARTING_CREDITS);
			state = {
				...state,
				round: TURN_LIMIT_ROUNDS - 1,
				currentPlayerIndex: 1,
				phase: { status: "awaiting-end", dice: [1, 1], outcome: "moved" },
			};
			break;
	}
	return state;
}
