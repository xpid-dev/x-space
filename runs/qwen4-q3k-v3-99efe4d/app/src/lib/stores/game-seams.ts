import { CARDS } from "$lib/engine/cards";
import type { CardId, Rng } from "$lib/engine/types";
import type { SetupSeam } from "$lib/stores/setup-seam";

/**
 * Deterministic test seams for the game store — query-param driven, never
 * touching `Math.random` (which Web Audio and UI libraries also own). Split
 * out of `game.svelte.ts` against the LOC ratchet; each seam owns its own
 * stream, so forcing dice can never perturb card draws.
 *
 * RFC review M8 #2: the *parsing* helpers below are pure, but the consumption
 * order is stateful — a `TestSeams` instance owns the per-stream indices and
 * caches, exactly like the private fields the seams used to live as on the
 * store. The store holds one instance; `?dice=` / `?cards=` / `?setup=`
 * ordering semantics are preserved verbatim.
 */

/** Parses a `?dice=d1,d2,…` value into valid die faces (≥2 required). Pure. */
export function parseDiceFaces(raw: string | null): number[] | null {
	if (!raw) return null;
	const faces = raw
		.split(",")
		.map((s) => Number(s.trim()))
		.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
	return faces.length >= 2 ? faces : null;
}

/** Parses a `?cards=id1,id2,…` value into known card ids. Pure. */
export function parseCardIds(raw: string | null): CardId[] | null {
	if (!raw) return null;
	const ids = raw
		.split(",")
		.map((s) => s.trim())
		.filter((id) => id.length > 0 && CARDS[id] !== undefined);
	return ids.length > 0 ? ids : null;
}

/** Reads one query param once, guarding the DOM for SSR/node imports. */
function readParam(name: string): string | null {
	if (typeof window === "undefined") return null;
	return new URLSearchParams(window.location.search).get(name);
}

/**
 * Per-instance test seam state. Indices advance across calls (dice consume
 * two faces per roll; cards consume one slot per draw), so a fresh instance
 * per store keeps each match's forced streams independent.
 */
export class TestSeams {
	#dice: number[] | null = null;
	#diceRead = false;
	#diceIndex = 0;
	#cards: CardId[] | null = null;
	#cardsRead = false;
	#cardsIndex = 0;
	#setup: SetupSeam | null = null;
	#setupRead = false;

	/**
	 * Dice source: the `?dice=` seam if present and not exhausted, otherwise
	 * `Math.random`. Forced faces map through the engine's single rng contract:
	 * `face = 1 + floor(rng() * 6)`, and `(face - 1) / 6 + 1/12` lands safely
	 * mid-bucket for every face 1–6.
	 */
	diceRng(): Rng {
		const faces = this.#readDice();
		if (faces !== null && this.#diceIndex + 1 < faces.length) {
			const first = faces[this.#diceIndex] as number;
			const second = faces[this.#diceIndex + 1] as number;
			this.#diceIndex += 2;
			let call = 0;
			return () => {
				const face = call++ === 0 ? first : second;
				return (face - 1) / 6 + 1 / 12;
			};
		}
		return Math.random;
	}

	#readDice(): number[] | null {
		if (this.#diceRead) return this.#dice;
		this.#diceRead = true;
		this.#dice = parseDiceFaces(readParam("dice"));
		return this.#dice;
	}

	/**
	 * Card seam: `?cards=id1,id2,…` forces the next drawn card per card-space
	 * landing (one queue slot consumed per draw). Ids must belong to the deck
	 * being drawn and still sit in its draw pile, or the slot is simply skipped.
	 */
	nextForcedCard(): CardId | undefined {
		const queue = this.#readCards();
		if (queue === null || this.#cardsIndex >= queue.length) return undefined;
		const cardId = queue[this.#cardsIndex] as CardId;
		this.#cardsIndex += 1;
		return cardId;
	}

	#readCards(): CardId[] | null {
		if (this.#cardsRead) return this.#cards;
		this.#cardsRead = true;
		this.#cards = parseCardIds(readParam("cards"));
		return this.#cards;
	}

	/** The `?setup=` economy seed (credits/positions/ownership/round), or null. */
	readSetupSeam(): SetupSeam | null {
		if (this.#setupRead) return this.#setup;
		this.#setupRead = true;
		const raw = readParam("setup");
		if (!raw) return null;
		try {
			this.#setup = JSON.parse(raw) as SetupSeam;
		} catch {
			this.#setup = null;
		}
		return this.#setup;
	}
}
