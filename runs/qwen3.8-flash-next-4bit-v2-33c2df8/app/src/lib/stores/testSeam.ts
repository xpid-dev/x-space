/**
 * Playwright test seam — the ONLY seam Milestone 1+ uses to force
 * deterministic dice/state setup in E2E tests. Mounted exclusively when the
 * page is opened with `?e2e=1`; production flows never see it, and it never
 * monkey-patches `Math.random` (docs/ENGINEERING.md §4): `roll()` passes
 * forced dice straight into the engine through the same session seam the UI
 * button uses, and the optional `?seed=` query swaps in a seeded mulberry32
 * RNG so deck draws and Quick Start deals are reproducible per test.
 */

import type { Dice } from "$lib/engine/game";
import { mulberry32 } from "$lib/engine/rng";
import { graphics as graphicsStore } from "./graphics.svelte";
import { createSession, type GameSession } from "./session.svelte";

declare global {
	// eslint-disable-next-line @typescript-eslint/no-empty-interface -- the biome override for interfaces is off
	interface Window {
		__SM?: TestApi;
	}
}

export interface TestApi {
	/** Start a fresh match immediately (skips the Setup click). Optional Fast-Pace Modifiers: `['quick', 'limit', 'takeover']`. */
	start(count: number, modifiers?: string[]): void;
	/** Replay the autosave slot (state setup for reload-persistence fixtures). */
	resume(): void;
	/** Teleport one ship — pure state setup, so tokens re-render at the destination instantly. */
	place(playerIndex: number, space: number): void;
	/** Roll the active ship's dice with forced values (or the session's seeded RNG when omitted). */
	roll(dice?: [number, number]): void;
	/** Pay the Event Horizon fuel fee (button-equivalent). */
	payFuel(): void;
	/** Spend a kept Escape Thrusters card (button-equivalent). */
	thrusters(): void;
	/** Acknowledge a drawn card / takeover dialog (button-equivalents). */
	card(): void;
	takeover(): void;
	payRent(): void;
	/** Open/close the Field Manual screen (state setup for navigation fixtures). */
	help(open: boolean): void;
	/** Replace both deck draw stacks — first entry draws next (deterministic card fixtures). */
	deck(anomaly: string[], transmission: string[]): void;
	endTurn(): void;
	/* ---- M2 economy seams (button-equivalents + state setup) ---- */
	buy(): void;
	pass(): void;
	build(): void;
	declineBuild(): void;
	sellBuilding(spaceIndex: number): void;
	mortgage(spaceIndex: number): void;
	payDebt(): void;
	declareBankruptcy(): void;
	/** Set one ship's balance (state setup for bankruptcy fixtures). */
	credit(playerIndex: number, credits: number): void;
	/** Grant a ship a deed (optional buildings tier 0–4, mortgaged flag) — rent fixtures. */
	estate(playerIndex: number, spaceIndex: number, buildings?: number, mortgaged?: boolean): void;
	/** Live display preference + rAF-loop counter (Enhanced Visuals fixtures). */
	graphics(): {
		mode: "classic" | "enhanced";
		enhanced: boolean;
		reducedMotion: boolean;
		activeLoops: number;
	};
	/** Switch the graphics mode mid-match (view-layer only — game state untouched). */
	setGraphics(mode: "classic" | "enhanced"): void;
}

/** Session factory seam (M1 uses createSession directly; kept for symmetry with the API). */
export function newSession(): GameSession {
	return createSession();
}

/** Reads the seam config from the query string (call only on the browser). */
export function readSeamConfig(): { enabled: boolean; seed: number | null } {
	if (typeof window === "undefined") return { enabled: false, seed: null };
	const params = new URLSearchParams(window.location.search);
	const seed = params.get("seed");
	return { enabled: params.get("e2e") === "1", seed: seed === null ? null : Number(seed) };
}

export function mountTestSeam(session: GameSession): void {
	const config = readSeamConfig();
	if (!config.enabled) return;
	// Seed the session RNG before any start() call so shuffles/deals/draws replay.
	if (config.seed !== null && Number.isFinite(config.seed)) {
		session.rng = mulberry32(config.seed >>> 0);
	}
	const api: TestApi = {
		start(count, modifiers = []) {
			session.start(count as 2 | 3 | 4, {
				modifiers: {
					quickStart: modifiers.includes("quick"),
					turnLimit: modifiers.includes("limit"),
					hostileTakeover: modifiers.includes("takeover"),
				},
			});
		},
		resume() {
			session.resumeMatch();
		},
		place(playerIndex, space) {
			session.place(playerIndex, space);
		},
		roll(dice) {
			session.roll(dice as unknown as Dice | undefined);
		},
		payFuel() {
			session.payFuel();
		},
		thrusters() {
			session.useThrusters();
		},
		card() {
			session.continueCard();
		},
		takeover() {
			session.takeover();
		},
		payRent() {
			session.payRent();
		},
		help(open) {
			if (open) session.openHelp();
			else session.closeHelp();
		},
		deck(anomaly, transmission) {
			session.setDecks(anomaly, transmission);
		},
		endTurn() {
			session.endTurn();
		},
		buy() {
			session.buy();
		},
		pass() {
			session.pass();
		},
		build() {
			session.build();
		},
		declineBuild() {
			session.declineBuild();
		},
		sellBuilding(spaceIndex) {
			session.sellBuilding(spaceIndex);
		},
		mortgage(spaceIndex) {
			session.mortgage(spaceIndex);
		},
		payDebt() {
			session.payDebt();
		},
		declareBankruptcy() {
			session.declareBankruptcy();
		},
		credit(playerIndex, credits) {
			session.setCredits(playerIndex, credits);
		},
		estate(playerIndex, spaceIndex, buildings, mortgaged) {
			session.setEstate(playerIndex, spaceIndex, buildings, mortgaged);
		},
		graphics() {
			return graphicsStore.snapshot();
		},
		setGraphics(mode) {
			graphicsStore.setMode(mode);
		},
	};
	window.__SM = api;
}

export function unmountTestSeam(): void {
	if (typeof window !== "undefined") delete window.__SM;
}
