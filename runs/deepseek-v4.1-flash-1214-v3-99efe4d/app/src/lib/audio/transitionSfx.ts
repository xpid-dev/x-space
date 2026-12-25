import type { GameState } from "$lib/engine/types";
import { playCue, type SfxCue } from "./sfx";

function prefersReducedMotion(): boolean {
	if (typeof window === "undefined" || !window.matchMedia) return false;
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Emits zero-asset SFX cues for a committed engine transition. Cues are derived
 * from the delta between snapshots so restoring/loading a save stays silent and
 * follow-up actions (buy/upgrade) never replay movement sounds.
 */
export function emitTransitionSfx(previous: GameState, next: GameState): void {
	const reduced = prefersReducedMotion();
	const cues: { cue: SfxCue; delay: number }[] = [];
	let creditCued = false;

	const queueCredit = (delay: number) => {
		if (creditCued) return;
		creditCued = true;
		cues.push({ cue: "credit", delay });
	};

	if (next.lastRoll !== previous.lastRoll) {
		cues.push({ cue: "dice", delay: 0 });
	}

	const move = next.lastMove;
	if (move && move !== previous.lastMove) {
		const steps = Math.min(move.steps.length, 12);
		const stepSeconds = 0.09;
		const travelDelay = reduced ? 0 : move.steps.length * stepSeconds;
		const isWarp = move.warp !== undefined || move.escapedBlackHole !== undefined;
		if (reduced) {
			if (isWarp) cues.push({ cue: "warp", delay: 0 });
			else if (move.trappedByBlackHole) cues.push({ cue: "black-hole", delay: 0 });
			else cues.push({ cue: "step", delay: 0 });
		} else {
			for (let index = 0; index < steps; index += 1) {
				cues.push({ cue: "step", delay: index * stepSeconds });
			}
			if (isWarp) cues.push({ cue: "warp", delay: travelDelay });
			else if (move.trappedByBlackHole) cues.push({ cue: "black-hole", delay: travelDelay });
		}
		if (move.earthGrants > 0) queueCredit(travelDelay + 0.06);
	} else if (
		next.phase === "black-hole-choice" &&
		previous.phase === "awaiting-roll" &&
		next.lastRoll !== previous.lastRoll
	) {
		cues.push({ cue: "black-hole", delay: reduced ? 0 : 0.15 });
	}

	const event = next.lastEvent;
	if (event && event !== previous.lastEvent) {
		if (event.type === "upgrade") {
			cues.push({ cue: "build", delay: 0 });
		} else if (event.type === "card" && event.amount !== undefined && event.amount > 0) {
			queueCredit(move ? (reduced ? 0 : move.steps.length * 0.09 + 0.06) : 0);
		} else if (event.type === "rent" || event.type === "debt-settled") {
			queueCredit(move ? (reduced ? 0 : move.steps.length * 0.09 + 0.06) : 0);
		} else if (event.type === "sell-upgrade" || event.type === "mortgage") {
			queueCredit(0);
		} else if (event.type === "bankrupt") {
			cues.push({ cue: "black-hole", delay: 0 });
		} else if (event.type === "auction-bid") {
			cues.push({ cue: "auction-bid", delay: 0 });
		} else if (event.type === "auction-win") {
			cues.push({ cue: "auction-win", delay: 0 });
		} else if (event.type === "trade") {
			cues.push({ cue: "trade-accept", delay: 0 });
		} else if (event.type === "trade-declined") {
			cues.push({ cue: "trade-decline", delay: 0 });
		}
	}

	for (const cue of cues) {
		playCue(cue.cue, { delay: cue.delay });
	}
}
