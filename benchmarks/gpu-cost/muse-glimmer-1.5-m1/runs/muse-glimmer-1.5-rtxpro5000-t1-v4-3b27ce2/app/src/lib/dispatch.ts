/** Mission-dispatch copy (DESIGN-BRIEF §7) derived from engine events. */
import type { Player, RollEvent } from "$lib/engine/types";

export interface DispatchEntry {
	id: number;
	text: string;
	tone: "info" | "grant" | "warp" | "danger" | "payment";
}

export function describeEvents(player: Player, events: RollEvent[]): string[] {
	const lines: string[] = [];
	for (const event of events) {
		switch (event.type) {
			case "move":
				lines.push(`${player.name} advanced to Sector ${String(event.to).padStart(2, "0")}`);
				break;
			case "earth-grant":
				lines.push(`Earth Flyby: +${event.amount} CR Mission Grant credited`);
				break;
			case "wormhole":
				lines.push(
					`${player.name} warped via ${event.from === 7 ? "Wormhole Alpha" : "Wormhole Beta"} → Sector ${String(event.to).padStart(2, "0")}${event.grant > 0 ? ` · +${event.grant} CR` : ""}`,
				);
				break;
			case "black-hole-trap":
				lines.push("Event Horizon lock — roll doubles or burn 50 CR thruster fuel");
				break;
			case "black-hole-escape":
				lines.push(`${player.name} broke orbit on doubles (${event.dice[0]}–${event.dice[1]})`);
				break;
			case "black-hole-stay":
				lines.push(`${player.name} held in the Event Horizon (attempt ${event.attempts})`);
				break;
			case "black-hole-auto-pay":
				lines.push(`${player.name} auto-paid ${event.amount} CR thruster fuel`);
				break;
			case "black-hole-payment":
				lines.push(`${player.name} burned ${event.amount} CR thruster fuel`);
				break;
		}
	}
	return lines;
}
