/**
 * Deterministic test seams for E2E (`?dice=`, `?credits=`, `?cards=`).
 * Pure functions over a search string so `+page.svelte` stays thin.
 * Never patches Math.random; malformed entries fall back to defaults.
 */

import { CARD_DECKS, type DeckId } from "$lib/engine/cards";
import type { GameState } from "$lib/engine/types";

export function parseDiceQueue(search: string): number[][] {
	const raw = new URLSearchParams(search).get("dice");
	if (!raw) return [];
	const parsed: number[][] = [];
	for (const entry of raw.split(";")) {
		const parts = entry.split(",").map(Number);
		if (parts.length === 2 && parts.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)) {
			parsed.push(parts);
		}
	}
	return parsed;
}

/** Default per-step ship-animation delay (ms). */
export const DEFAULT_STEP_DELAY_MS = 180;

/**
 * Animation-speed seam (`?anim-ms=`): lets E2E hold a roll mid-animation
 * deterministically instead of racing the 180ms/step interval. Values
 * outside 1–30000 fall back to the default.
 */
export function parseStepDelay(search: string): number {
	const raw = new URLSearchParams(search).get("anim-ms");
	if (!raw) return DEFAULT_STEP_DELAY_MS;
	const value = Number(raw);
	return Number.isInteger(value) && value >= 1 && value <= 30_000 ? value : DEFAULT_STEP_DELAY_MS;
}

export function parseCredits(search: string): number | number[] | undefined {
	const raw = new URLSearchParams(search).get("credits");
	if (!raw) return undefined;
	const values = raw.split(",").map(Number);
	if (values.length < 2 || values.length > 4) return undefined;
	if (!values.every((v) => Number.isInteger(v) && v >= 0)) return undefined;
	return values;
}

/** Card-order seam: lists are in draw order (first id drawn first);
 *  unlisted cards follow in definition order. Unknown ids are skipped. */
export function applyCardOverrides(state: GameState, search: string): GameState {
	const raw = new URLSearchParams(search).get("cards");
	if (!raw) return state;
	const decks = { ...state.decks };
	for (const section of raw.split(";")) {
		const [deck, list] = section.split(":") as [DeckId | undefined, string | undefined];
		if (!deck || !list || !(deck in CARD_DECKS)) continue;
		const wanted = list.split(",").filter((id) => CARD_DECKS[deck].some((c) => c.id === id));
		const rest = CARD_DECKS[deck].map((c) => c.id).filter((id) => !wanted.includes(id));
		// Top of pile is the array end, so both runs are reversed:
		// wanted draw in list order, then the rest in definition order.
		decks[deck] = { draw: [...rest.reverse(), ...wanted.reverse()], discard: [] };
	}
	return { ...state, decks };
}
