import { SvelteURLSearchParams } from "svelte/reactivity";
import { isCardId } from "$lib/engine/cards";
import { randomDice as engineRandomDice } from "$lib/engine/dice";
import { DICE_COUNT, DICE_SIDES } from "$lib/engine/rules";
import type { CardId, Dice, RandomSource } from "$lib/engine/types";

export type DiceSource = () => Dice;

export interface ParsedDiceQueue {
	queue: Dice[];
	strict: boolean;
	error: string | null;
}

export function randomDice(random: RandomSource = Math.random): Dice {
	return engineRandomDice(random);
}

export function parseDiceQueue(search: string): ParsedDiceQueue {
	const raw = new SvelteURLSearchParams(search).get("rolls");
	if (raw === null || raw === "") return { queue: [], strict: false, error: null };
	const parts = raw.split(",");
	const values = parts.map((part) => Number(part));
	const queueShape = DICE_COUNT === 2 ? "pairs" : `groups of ${DICE_COUNT}`;
	if (
		parts.length % DICE_COUNT !== 0 ||
		values.some((value) => !Number.isInteger(value) || value < 1 || value > DICE_SIDES)
	) {
		return {
			queue: [],
			strict: true,
			error: `Dice queue must be comma-separated ${queueShape} of values from 1 to ${DICE_SIDES}.`,
		};
	}
	const queue: Dice[] = [];
	for (let index = 0; index < values.length; index += DICE_COUNT) {
		queue.push(values.slice(index, index + DICE_COUNT));
	}
	return { queue, strict: true, error: null };
}

export function parseCardQueue(search: string): { queue: CardId[]; error: string | null } {
	const raw = new SvelteURLSearchParams(search).get("cards");
	if (raw === null) return { queue: [], error: null };
	const queue: CardId[] = [];
	for (const value of raw.split(",")) {
		if (!isCardId(value)) {
			return { queue: [], error: "Card queue must contain comma-separated canonical card IDs." };
		}
		queue.push(value);
	}
	return { queue, error: null };
}
