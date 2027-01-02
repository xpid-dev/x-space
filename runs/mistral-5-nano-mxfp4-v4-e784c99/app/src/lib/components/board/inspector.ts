import {
	mortgageValue,
	rentForConfiguration,
	rentMultiplier,
	saleRefund,
	upgradeCost,
} from "$lib/engine/economy";
import { isPurchasableIndex, ownedGalaxyCount, ownsPair } from "$lib/engine/holdings";
import type { Holding, Holdings, Space } from "$lib/engine/types";

export interface RentProgressionRow {
	label: string;
	value: number;
	systemValue: number | null;
	active: boolean;
}

export interface InspectorAssetValues {
	upgrade: number | null;
	sale: number | null;
	mortgage: number | null;
}

const PROPERTY_CONFIGURATIONS = [
	{ tier: 0, label: "BASE" },
	{ tier: 1, label: "OUTPOST 1" },
	{ tier: 2, label: "OUTPOST 2" },
	{ tier: 3, label: "OUTPOST 3" },
	{ tier: 4, label: "STARBASE" },
] as const;

export function rentProgression(
	space: Space,
	holdings: Holdings,
	round: number,
): RentProgressionRow[] {
	if (!isPurchasableIndex(space.index)) return [];
	const holding = holdings[space.index];
	if (space.kind === "property") {
		const activeTier =
			holding.status === "owned" && holding.kind === "property" ? holding.tier : null;
		return PROPERTY_CONFIGURATIONS.map(({ tier, label }) => ({
			label,
			value: rentForConfiguration(space, { kind: "property", tier, pair: false }, round),
			systemValue: rentForConfiguration(space, { kind: "property", tier, pair: true }, round),
			active: activeTier === tier,
		}));
	}
	if (space.kind === "galaxy") {
		const activeCount =
			holding.status === "owned" && holding.kind === "galaxy"
				? ownedGalaxyCount(holdings, holding.ownerId)
				: null;
		return space.rentByOwnership.map((_, index) => {
			const count = index + 1;
			return {
				label: `${count} GATE${count === 1 ? "" : "S"}`,
				value: rentForConfiguration(space, { kind: "galaxy", count }, round),
				systemValue: null,
				active: activeCount === count,
			};
		});
	}
	return [];
}

export function systemBonus(space: Space, holdings: Holdings, ownerId?: number): string {
	if (space.kind === "property") {
		const index = space.index;
		if (!isPurchasableIndex(index)) return "NO SYSTEM BONUS";
		return ownsPair(holdings, index)
			? "COLOR PAIR ACTIVE · RENT ×2"
			: "COLOR PAIR INCOMPLETE · RENT ×1";
	}
	if (space.kind === "galaxy") {
		if (ownerId === undefined) return "GATE BONUS · UNCLAIMED";
		const count = ownedGalaxyCount(holdings, ownerId);
		return count === 0
			? "GATE BONUS · NO GATES"
			: `${count} GATE${count === 1 ? "" : "S"} · RENT TIER ${Math.min(4, count)}`;
	}
	return "NO SYSTEM BONUS";
}

export function inspectorAssetValues(space: Space, holding?: Holding): InspectorAssetValues {
	if (space.kind === "property") {
		const maxed = holding?.status === "owned" && holding.kind === "property" && holding.tier >= 4;
		return {
			upgrade: maxed ? null : upgradeCost(space),
			sale: saleRefund(space),
			mortgage: mortgageValue(space),
		};
	}
	if (space.kind === "galaxy") return { upgrade: null, sale: null, mortgage: mortgageValue(space) };
	return { upgrade: null, sale: null, mortgage: null };
}

export function rentEscalationLabel(round: number): string {
	return `ROUND ${round} · RENT ×${rentMultiplier(round)}`;
}
