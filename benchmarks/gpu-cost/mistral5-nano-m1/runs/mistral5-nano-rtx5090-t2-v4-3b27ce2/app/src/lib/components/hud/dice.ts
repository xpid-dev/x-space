import type { DiceRoll } from "$lib/engine/types";
import type { DicePhase } from "../board/choreography";

export const IDLE_DICE: DiceRoll = { first: 1, second: 1 };

export interface DiceView {
	readonly displayRoll: DiceRoll;
	readonly revealed: boolean;
	readonly label: string;
	readonly totalLabel: string;
	readonly total: string;
	readonly announcement: string;
}

/** Final values stay out of both the visible readout and the accessibility tree until lock-in. */
export function diceView(roll: DiceRoll | null, phase: DicePhase): DiceView {
	const revealed = phase === "idle" && roll !== null;
	const displayRoll = phase === "tumble" ? IDLE_DICE : (roll ?? IDLE_DICE);
	const label =
		phase === "tumble"
			? "Dice tray tumbling"
			: phase === "settle"
				? "Dice tray settling"
				: roll
					? `Dice tray: ${roll.first} and ${roll.second}`
					: "Dice tray awaiting roll";
	const totalLabel = !roll ? "AWAITING ROLL" : revealed ? "TOTAL" : "LOCKING…";
	const total = !roll || !revealed ? "—" : String(roll.first + roll.second);
	const announcement = !roll
		? "Dice awaiting roll."
		: !revealed
			? phase === "tumble"
				? "Dice tumbling."
				: "Dice settling."
			: `Dice ${roll.first} and ${roll.second}. Total ${roll.first + roll.second}.`;
	return { displayRoll, revealed, label, totalLabel, total, announcement };
}
