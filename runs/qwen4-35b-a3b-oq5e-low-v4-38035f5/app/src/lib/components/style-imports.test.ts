import { describe, expect, it } from "vitest";
import tileSvelte from "./board/Tile.svelte?raw";
import tileInspectorSvelte from "./board/TileInspector.svelte?raw";
import commandDeckSvelte from "./hud/CommandDeck.svelte?raw";
import setupScreenSvelte from "./setup/SetupScreen.svelte?raw";

/**
 * M4-R1 regression (QA-1/QA-2): the LOC-ratchet commit extracted component
 * styles into sibling .css files, but the `@import` lines for setup-screen.css
 * and command-deck.css went missing — Setup and the Command Deck rendered
 * unstyled (run-on modifiers, overflowing deck, unreachable CTA). Svelte
 * scope-hashes `@import`ed CSS like inline CSS (including `@container`), so
 * every extracted stylesheet must be wired into its sibling component.
 */
describe("extracted component stylesheets stay wired", () => {
	it("SetupScreen imports setup-screen.css", () => {
		expect(setupScreenSvelte).toContain("@import './setup-screen.css'");
	});

	it("CommandDeck imports command-deck.css", () => {
		expect(commandDeckSvelte).toContain("@import './command-deck.css'");
	});

	it("Tile imports tile.css", () => {
		expect(tileSvelte).toContain("@import './tile.css'");
	});

	it("Tile imports tile-enhanced.css (M5 enhanced treatments)", () => {
		expect(tileSvelte).toContain("@import './tile-enhanced.css'");
	});

	it("TileInspector imports tile-inspector.css", () => {
		expect(tileInspectorSvelte).toContain("@import './tile-inspector.css'");
	});
});
