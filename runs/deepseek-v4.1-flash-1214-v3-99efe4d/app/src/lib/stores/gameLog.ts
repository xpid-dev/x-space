import type { GameEvent, GameState } from "$lib/engine/types";
import { describeDebtCleared } from "./log";
import { describeEconomyEvent } from "./logEvents";
import type { LogEntry, LogTone } from "./logTypes";
import { LOG_LIMIT } from "./persistence";

/** Caps and formats log lines while preserving monotonic ids across restores. */
export class GameLogWriter {
	#nextId = 0;

	setNextId(value: number): void {
		this.#nextId = value;
	}

	add(log: readonly LogEntry[], text: string, tone: LogTone): LogEntry[] {
		this.#nextId += 1;
		return [...log, { id: this.#nextId, text, tone }].slice(-LOG_LIMIT);
	}

	economy(log: readonly LogEntry[], state: GameState, event: GameEvent | null): LogEntry[] {
		let next = [...log];
		for (const line of describeEconomyEvent(state, event)) {
			next = this.add(next, line.text, line.tone);
		}
		return next;
	}

	debtCleared(log: readonly LogEntry[], previous: GameState, next: GameState): LogEntry[] {
		const line = describeDebtCleared(previous, next);
		return line ? this.add(log, line.text, line.tone) : [...log];
	}
}
