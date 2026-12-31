import type { ChoreographyFrame } from "$lib/components/board/choreography";
import { spaceAt } from "$lib/engine/board";
import type { MovementReceipt } from "$lib/engine/types";

/** Build dispatch copy from the events the view has actually revealed. */
export function dispatchMessages(
	receipt: MovementReceipt | null,
	frame: ChoreographyFrame,
): string[] {
	if (!receipt) return ["Awaiting launch clearance. Roll 2D6 to begin."];
	const dispatched = new Set(frame.dispatchedEventIndexes);
	const messages: string[] = [];
	for (const [index, event] of receipt.events.entries()) {
		if (!dispatched.has(index)) continue;
		if (event.type === "earth")
			messages.push(`Earth Flyby: +${event.amount} CR Mission Grant credited`);
		if (event.type === "warp")
			messages.push(`Warp gate linked · Sector ${event.from} → ${event.to}`);
		if (event.type === "black-hole")
			messages.push("Event Horizon lock — roll doubles or burn 50 CR fuel");
		if (event.type === "escape") messages.push(`Escape thruster burn · ${event.method}`);
		if (event.type === "hold") messages.push(`Event Horizon hold · trapped turn ${event.turns}/3`);
	}
	if (frame.docked) {
		messages.push(
			`Docked at ${spaceAt(receipt.end).name} · Sector ${String(receipt.end).padStart(2, "0")}`,
		);
	}
	if (messages.length === 0) return ["Flight in progress · awaiting sector telemetry"];
	return messages.slice(-4);
}
