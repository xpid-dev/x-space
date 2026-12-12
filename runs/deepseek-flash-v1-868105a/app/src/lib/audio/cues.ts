import type { GameState } from "$lib/engine/types";
import type { CueEvent } from "./sfx";

const BOARD_SIZE = 28;

/** Circular distance between two board indices. */
function circularDistance(from: number, to: number): number {
	return (((to - from) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

function treasury(state: GameState): number {
	return state.players.reduce((total, player) => total + player.credits, 0);
}

/**
 * Map a state transition onto a small, ordered list of sound cues.
 *
 * Cues are derived from newly appended flight-log entries and positional
 * deltas, so the audio layer never needs to know the rules. Resets (new game,
 * resume) produce no cues, keeping the flight deck quiet on load.
 */
export function getTransitionCues(previous: GameState, next: GameState): CueEvent[] {
	if (next === previous) return [];
	if (next.log.length <= previous.log.length && next.turn <= previous.turn) return [];

	const newEntries = next.log.slice(previous.log.length);
	const kinds = new Set(newEntries.map((entry) => entry.kind));
	const messages = newEntries.map((entry) => entry.message);
	const cues: CueEvent[] = [];

	const rolled = next.lastRoll !== null && next.lastRoll !== previous.lastRoll;
	if (rolled || kinds.has("dice")) {
		cues.push({ cue: "dice", at: 0 });
	}

	if (kinds.has("warp")) {
		cues.push({ cue: "warp", at: rolled ? 620 : 120 });
	} else if (!kinds.has("black-hole")) {
		// Ship movement: use the largest positional delta created by this step.
		let steps = 0;
		for (const [index, player] of next.players.entries()) {
			const before = previous.players[index];
			if (!before || before.position === player.position) continue;
			if (player.inBlackHole && !before.inBlackHole) continue;
			const forward = circularDistance(before.position, player.position);
			const backward = circularDistance(player.position, before.position);
			const delta = Math.min(forward, backward);
			if (delta > steps && delta <= 12) steps = delta;
		}
		if (steps > 0) {
			cues.push({ cue: "step", at: rolled ? 380 : 60, steps });
		}
	}

	if (kinds.has("black-hole")) {
		cues.push({ cue: "black-hole", at: rolled ? 520 : 120 });
	}

	if (kinds.has("upgrade") && messages.some((message) => message.includes("built"))) {
		cues.push({ cue: "build", at: 160 });
	}

	const gained = messages.some((message) => message.includes("Mission Grant"));
	const purchased = messages.some(
		(message) => message.includes("claimed") || message.includes("seized"),
	);
	const mortgage =
		kinds.has("mortgage") && messages.some((message) => message.includes("mortgaged"));
	if (gained || purchased || mortgage || kinds.has("rent")) {
		cues.push({ cue: "credits", at: purchased ? 240 : 320 });
	}

	const before = treasury(previous);
	const after = treasury(next);
	const feeOnly =
		after < before &&
		!kinds.has("rent") &&
		!kinds.has("mortgage") &&
		!kinds.has("black-hole") &&
		!purchased;
	if (feeOnly) {
		cues.push({ cue: "charge", at: 200 });
	}

	return cues;
}
