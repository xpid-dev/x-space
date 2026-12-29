/// <reference types="vite/client" />

import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import boardSource from "$lib/engine/board.ts?raw";
import gameSource from "$lib/engine/game.ts?raw";
import { EARTH_GRANT, FUEL_COST, WORMHOLE_DISTANCE } from "$lib/engine/rules";
import typesSource from "$lib/engine/types.ts?raw";
import validationSource from "$lib/engine/validation.ts?raw";
import diceSource from "$lib/stores/dice.ts?raw";
import storeSource from "$lib/stores/game.svelte.ts?raw";
import tileSource from "./board/BoardTile.svelte?raw";
import helpSource from "./help/HelpScreen.svelte?raw";
import setupSource from "./setup/SetupScreen.svelte?raw";

describe("canonical rule copy", () => {
	it("keeps presentation and board mechanics tied to engine rule values", () => {
		expect(setupSource).toContain("BOARD_SIZE");
		expect(setupSource).toContain("DICE_COUNT");
		expect(setupSource).toContain("DICE_SIDES");
		expect(setupSource).toContain("STARTING_CREDITS");
		expect(setupSource).not.toMatch(/\b28\b|2d6|1,500|1500/);

		expect(tileSource).toContain("EARTH_GRANT");
		expect(tileSource).toContain("FUEL_COST");
		expect(tileSource).toContain("WORMHOLE_DISTANCE");
		expect(tileSource).not.toMatch(/\+200 CR|50 CR|\+14/);

		expect(boardSource).not.toMatch(/collect 200 CR|forward 14|pay 50 CR/);
		expect(BOARD[0].mechanic).toContain(`${EARTH_GRANT} CR`);
		expect(BOARD[7].mechanic).toContain(`${WORMHOLE_DISTANCE} spaces`);
		expect(BOARD[14].mechanic).toContain(`${FUEL_COST} CR`);
		expect(BOARD[21].mechanic).toContain(`${EARTH_GRANT} CR`);
	});

	it("uses canonical dice and player-count rules in the controller and setup", () => {
		expect(setupSource).toContain("PLAYER_COUNTS");
		expect(setupSource).not.toMatch(/\[\s*2\s*,\s*3\s*,\s*4\s*\]/);
		expect(typesSource).toContain("(typeof PLAYER_COUNTS)[number]");
		expect(typesSource).not.toMatch(/type PlayerCount\s*=\s*2\s*\|\s*3\s*\|\s*4/);
		expect(diceSource).toContain("DICE_COUNT");
		expect(diceSource).toContain("DICE_SIDES");
		expect(storeSource).not.toMatch(/Math\.random\(\)\s*\*\s*6/);
		expect(storeSource).not.toMatch(/value\s*>\s*6/);
		expect(gameSource).not.toContain("function assertDice");
		expect(validationSource).not.toContain("function assertDice");
		expect(validationSource).toContain("assertDice");
		expect(validationSource).toContain("hasDoubles");
	});

	it("derives modifier copy and validation from canonical definitions", () => {
		expect(setupSource).toContain("{QUICK_START_PROPERTIES_PER_PLAYER}");
		expect(setupSource).toContain("{HOSTILE_TAKEOVER_MULTIPLIER}");
		expect(setupSource).not.toMatch(/Deal two random|twice its base price/);
		expect(validationSource).toContain("Object.keys(DEFAULT_MODIFIERS)");
		expect(validationSource).not.toContain('["quickStart", "turnLimit", "hostileTakeover"]');
	});

	it("derives auction increment copy from canonical rule values", () => {
		expect(helpSource).toContain("{AUCTION_INCREMENT_PERCENT}%");
		expect(helpSource).toContain("{AUCTION_MIN_INCREMENT} CR");
		expect(helpSource).not.toContain("10% of base price");
		expect(helpSource).not.toContain("minimum 10 CR");
	});

	it("uses the canonical Black Hole turn limit in payment validation", () => {
		expect(validationSource).toContain("player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS");
		expect(validationSource).not.toMatch(/blackHoleTurns\s*>=\s*3/);
		expect(gameSource).not.toMatch(/blackHoleTurns\s*>=\s*3/);
	});
});
