/**
 * Mission Dispatch voice: maps typed engine events to the crisp
 * orbital-operations copy required by DESIGN-BRIEF §7. Pure function.
 */

import type { GameEvent, Player } from "$lib/engine/types";

import { padIndex } from "./space-meta";

export type DispatchTone = "ion" | "mint" | "amber" | "crimson" | "violet" | "muted";

export interface DispatchLine {
	readonly key: string;
	readonly round: number;
	readonly text: string;
	readonly tone: DispatchTone;
}

function nameOf(players: readonly Player[], id: number): string {
	const player = players.find((candidate) => candidate.id === id);
	return player ? player.name : `SEAT ${id + 1}`;
}

function wormholeName(from: number): string {
	return from === 7 ? "Wormhole Alpha" : "Wormhole Beta";
}

/** Renders the dispatch log newest-first. */
export function dispatchLines(
	log: readonly GameEvent[],
	players: readonly Player[],
): DispatchLine[] {
	const lines: DispatchLine[] = [];
	log.forEach((event, index) => {
		const key = `${index}-${event.type}`;
		switch (event.type) {
			case "match-launched":
				lines.push({
					key,
					round: event.round,
					text: `Mission launch — ${event.playerCount} commanders docked at Earth`,
					tone: "ion",
				});
				break;
			case "dice-rolled": {
				const name = nameOf(players, event.playerId);
				const [a, b] = event.roll.faces;
				lines.push({
					key,
					round: event.round,
					text: event.roll.doubles
						? `${name} rolls ${a}·${b} — DOUBLES LOCK`
						: `${name} rolls ${a}·${b} — vector ${event.roll.total}`,
					tone: event.roll.doubles ? "amber" : "ion",
				});
				break;
			}
			case "ship-moved":
				lines.push({
					key,
					round: event.round,
					text: `${nameOf(players, event.playerId)} → Sector ${padIndex(event.to)}`,
					tone: "muted",
				});
				break;
			case "earth-grant":
				lines.push({
					key,
					round: event.round,
					text: `Earth flyby: +${event.amount} CR Mission Grant credited`,
					tone: "mint",
				});
				break;
			case "wormhole-warp":
				lines.push({
					key,
					round: event.round,
					text: `${nameOf(players, event.playerId)} warped via ${wormholeName(event.from)} → Sector ${padIndex(event.to)}`,
					tone: "violet",
				});
				break;
			case "black-hole-captured":
				lines.push({
					key,
					round: event.round,
					text: `Event Horizon lock — ${nameOf(players, event.playerId)} trapped at Sector 14`,
					tone: "crimson",
				});
				break;
			case "black-hole-released": {
				const name = nameOf(players, event.playerId);
				const text =
					event.method === "doubles"
						? `Doubles lock — ${name} breaks the Event Horizon`
						: event.method === "fuel"
							? `Thruster fuel burned — ${name} released in place`
							: `Emergency protocol — auto fuel burn releases ${name}`;
				lines.push({ key, round: event.round, text, tone: "amber" });
				break;
			}
			case "fuel-paid":
				// Folded into the release lines above; skipped to keep the log scannable.
				break;
			case "turn-ended":
				break;
		}
	});
	return lines.reverse();
}
