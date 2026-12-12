import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_ID,
	BOARD_SIZE,
	DICE_FACES,
	ENGINE_SCHEMA_VERSION,
	FUEL_ESCAPE_COST,
	MISSION_GRANT,
	normalise,
	OUTPOST_LIMIT,
	PERIMETER_CELLS,
	pairPartner,
	ROUND_CAP,
	STARTING_CREDITS,
	TRAPPED_TURN_LIMIT,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { createDecks } from "./cards";
import { NO_MODIFIERS } from "./modifiers";
import { tokenSlots, tokenSlotsMap } from "./placement";
import type { GameState, Ship } from "./types";

/** A blank board a test can drop crews (and deeds) into. */
function state(overrides: Partial<GameState> = {}): GameState {
	const blank: GameState = {
		schemaVersion: ENGINE_SCHEMA_VERSION,
		boardId: BOARD_ID,
		players: [],
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		lastRoll: null,
		log: [],
		round: 1,
		turn: 1,
		holdings: [],
		decks: createDecks(),
		lastCard: null,
		modifiers: NO_MODIFIERS,
		decision: null,
		result: null,
		settings: {
			dieFaces: DICE_FACES,
			missionGrant: MISSION_GRANT,
			fuelEscapeCost: FUEL_ESCAPE_COST,
			trappedTurnLimit: TRAPPED_TURN_LIMIT,
			startCredits: STARTING_CREDITS,
			roundCap: ROUND_CAP,
			roundCapScoring: "credits",
		},
	};

	return { ...blank, ...overrides };
}

/** A parked crew of `count` ships, one per seat, at the given spaces. */
function crew(positions: readonly number[], overrides: Partial<Ship> = {}): GameState {
	const ships: Ship[] = positions.map((position, seat) => ({
		id: `P${seat + 1}`,
		name: `Ship ${seat + 1}`,
		role: "Captain",
		hue: "ion",
		shipClass: "dart",
		kept: [],
		credits: 1200,
		zone: "station",
		position,
		inBlackHole: false,
		blackHoleTurns: 0,
		earthBonusApplied: false,
		escapedThisTurn: false,
		bankrupt: false,
		path: null,
		...overrides,
	}));
	return state({ players: ships, currentPlayerIndex: 0 });
}

describe("board geometry", () => {
	it("describes a 28-space, 8×8 perimeter board", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual([...Array(BOARD_SIZE).keys()]);
	});

	it("keeps every space on a perimeter cell of the 8×8 grid", () => {
		for (const space of BOARD) {
			expect([space.row, space.col]).toEqual(PERIMETER_CELLS[space.index]);
			expect(space.row).toBeGreaterThanOrEqual(1);
			expect(space.row).toBeLessThanOrEqual(8);
			expect(space.col).toBeGreaterThanOrEqual(1);
			expect(space.col).toBeLessThanOrEqual(8);
		}

		// The four corners hold the corners of the grid, and nothing sits in the
		// 6×6 deck centre (rows and columns 2-7 belong to the HUD).
		expect(BOARD[0]).toMatchObject({ index: 0, name: "Earth", row: 8, col: 8 });
		expect(BOARD[WORMHOLE_ALPHA_INDEX]).toMatchObject({ name: "Wormhole Alpha", row: 8, col: 1 });
		expect(BOARD[BLACK_HOLE_INDEX]).toMatchObject({ name: "Black Hole", row: 1, col: 1 });
		expect(BOARD[WORMHOLE_BETA_INDEX]).toMatchObject({ name: "Wormhole Beta", row: 1, col: 8 });
	});

	it("names the prime real estate last, beside Earth", () => {
		expect(BOARD[27]?.name).toBe("The Moon");
		expect(BOARD[26]?.name).toBe("Orbital Gateway");
	});

	it("keeps each colour pair on adjacent cells", () => {
		const groups = new Map<string, number[]>();
		for (const space of BOARD) {
			if (space.kind === "corner" || space.kind === "anomaly" || space.kind === "transmission")
				continue;
			if (space.kind === "warpGate") continue;
			groups.set(space.group, [...(groups.get(space.group) ?? []), space.index]);
		}

		expect([...groups.keys()]).toHaveLength(8);
		for (const [group, members] of groups) {
			expect(members, `group ${group} is not a 2-property pair`).toHaveLength(2);
			const [first, second] = members as [number, number];
			expect(Math.abs(first - second), `group ${group} is split across a corner`).toBe(1);
		}
	});

	it("links every warp gate to the gate on the far side of the deck", () => {
		for (const space of BOARD) {
			if (
				space.kind !== "warpGate" &&
				space.index !== WORMHOLE_ALPHA_INDEX &&
				space.index !== WORMHOLE_BETA_INDEX
			) {
				continue;
			}
			if (space.warpTo === undefined) return;
			expect(space.warpTo).toBe(normalise(space.index + 14));
		}
	});

	it("resolves every wrap-around index back onto the board", () => {
		expect(normalise(-1)).toBe(27);
		expect(normalise(28)).toBe(0);
		expect(normalise(35)).toBe(7);
		expect(normalise(-56)).toBe(0);
	});
});

describe("colour pairs and build prices", () => {
	it("pairs every planet with exactly one other planet", () => {
		const planets = BOARD.filter((space) => space.kind === "planet");
		expect(planets).toHaveLength(16);

		for (const space of planets) {
			expect(pairPartner(space.index)).toHaveLength(1);
			expect(Math.abs(pairPartner(space.index)[0] - space.index), `${space.name} is stranded`).toBe(
				1,
			);
		}

		// A Warp Gate belongs to a group but is never part of a rent pair.
		expect(pairPartner(WORMHOLE_ALPHA_INDEX)).toEqual([]);
		expect(pairPartner(3)).toEqual([]);
	});

	it("prices an Outpost at a quarter of the top rent tier, and a Starbase at four", () => {
		for (const space of BOARD) {
			if (space.kind !== "planet") continue;
			expect(space.rentTiers, `${space.name} rent ladder`).toHaveLength(5);
			expect(space.outpostCost * 4).toBe(space.starbaseCost);
			expect(space.outpostCost).toBeLessThan(space.starbaseCost);
		}

		// The whole board caps at three Outposts per planet.
		expect(OUTPOST_LIMIT).toBe(3);
	});

	it("gives every crew the same starting budget", () => {
		expect(STARTING_CREDITS).toBe(1200);
	});
});

describe("token sub-grid placement", () => {
	it("gives every ship on a crowded space its own marker slot", () => {
		const crowded = crew([2, 2, 2, 2]);
		const slots = tokenSlotsMap(crowded);

		expect([...slots.keys()]).toEqual([2]);

		const phobos = slots.get(2);
		expect(phobos).toHaveLength(4);
		expect(phobos?.map((occupant) => occupant.slot)).toEqual([0, 1, 2, 3]);
		expect(phobos?.map((occupant) => occupant.playerId)).toEqual(["P1", "P2", "P3", "P4"]);
		expect(phobos?.every((occupant) => occupant.index === 2)).toBe(true);
	});

	it("keeps four markers apart inside the Event Horizon", () => {
		const trapped = crew([BLACK_HOLE_INDEX, BLACK_HOLE_INDEX, BLACK_HOLE_INDEX, BLACK_HOLE_INDEX], {
			inBlackHole: true,
			zone: "orbit",
		});

		const onHole = tokenSlotsMap(trapped).get(BLACK_HOLE_INDEX);
		expect(onHole?.map((occupant) => occupant.slot)).toEqual([0, 1, 2, 3]);
	});

	it("marks the active ship so the HUD can tell whose turn it is", () => {
		const game = crew([2, 2, 2, 2]);
		const onHole = tokenSlotsMap(game).get(2);
		expect(onHole?.map((occupant) => occupant.kind)).toEqual([
			"active",
			"queued",
			"queued",
			"queued",
		]);
	});

	it("adds a trailing ghost marker for a ship that is mid-flight", () => {
		const flying: GameState = {
			...state(),
			currentPlayerIndex: 0,
			players: [
				{
					id: "P1",
					name: "Ship 1",
					role: "Captain",
					hue: "ion",
					shipClass: "dart",
					kept: [],
					credits: 1200,
					zone: "orbit",
					position: 2,
					inBlackHole: false,
					blackHoleTurns: 0,
					earthBonusApplied: true,
					escapedThisTurn: false,
					bankrupt: false,
					path: {
						start: 26,
						position: 2,
						backwards: false,
						stride: 4,
						warpFrom: null,
						warpTo: null,
						wrapped: true,
						grant: 200,
						hop: [27, 0, 1, 2],
					},
				},
				{
					id: "P2",
					name: "Ship 2",
					role: "Navigator",
					hue: "plasma",
					shipClass: "wraith",
					kept: [],
					credits: 1200,
					zone: "station",
					position: 2,
					inBlackHole: false,
					blackHoleTurns: 0,
					earthBonusApplied: false,
					escapedThisTurn: false,
					bankrupt: false,
					path: null,
				},
			],
		};

		const slots = tokenSlotsMap(flying);
		expect(slots.get(2)?.map((occupant) => occupant.playerId)).toEqual(["P1", "P2"]);
		expect(slots.get(26)?.map((occupant) => occupant.kind)).toEqual(["ghost"]);
		expect(slots.get(26)?.[0]?.slot).toBe(0);
		expect(tokenSlots(flying).map((slot) => slot.index)).toEqual([2, 26]);
	});

	it("never paints more than four markers on one space", () => {
		for (const slot of tokenSlots(crew([0, 0, 14, 27]))) {
			expect(slot.occupants.length).toBeLessThanOrEqual(4);
			for (const occupant of slot.occupants) {
				expect(occupant.slot).toBeGreaterThanOrEqual(0);
				expect(occupant.slot).toBeLessThanOrEqual(3);
			}
		}
	});
});
