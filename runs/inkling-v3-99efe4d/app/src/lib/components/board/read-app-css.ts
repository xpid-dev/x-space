import { readFileSync } from "node:fs";

/**
 * Shared helper for architecture tests: the stylesheet is split into
 * per-concern files under `src/styles/` (imported in cascade order by
 * `src/app.css`). This reads the same files in the same order so the
 * checks see the effective CSS.
 */
const ORDER = [
	"tokens.css",
	"setup.css",
	"setup-players.css",
	"setup-modifiers.css",
	"board-shell.css",
	"board-tiles.css",
	"board-ownership.css",
	"board-mobile.css",
	"board-inspector.css",
	"hud.css",
	"dialogs.css",
	"help.css",
	"banner.css",
	"graphics.css",
];

export function readAppCss(): string {
	const dir = new URL("../../../styles/", import.meta.url);
	return ORDER.map((file) => readFileSync(new URL(file, dir), "utf8")).join("\n");
}
