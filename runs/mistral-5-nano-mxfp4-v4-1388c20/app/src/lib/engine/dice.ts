import { DICE_COUNT, DICE_SIDES } from "./rules";
import type { Dice, RandomSource } from "./types";

export function randomDice(random: RandomSource = () => 0): Dice {
	return Array.from({ length: DICE_COUNT }, () => Math.floor(random() * DICE_SIDES) + 1);
}
