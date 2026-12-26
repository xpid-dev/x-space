/**
 * Rent table for the Property Inspector — a view-layer-friendly summary of
 * every tier of rent for a buyable space, computed from the canonical pricing
 * rules in ./economy (single source of truth — never re-derive pricing here).
 *
 * Pure TypeScript: no Svelte, no DOM.
 */

import { BOARD_INDEX_MAP } from "./board";
import {
	baseRent,
	buyPrice,
	GALAXY_RENT_TIERS,
	galaxiesOwned,
	isBuyable,
	mortgageValue,
	outpostCost,
	rentFor,
	STARBASE_RENT_RATIO,
	SYSTEM_BONUS_MULTIPLIER,
	starbaseCost,
	systemPairComplete,
} from "./economy";
import type { GameState, PropertySpace } from "./types";

export interface RentTableRow {
	/** Stable key — "unbuilt" | "outpost-1"…"outpost-3" | "starbase" | "galaxy-1"…"galaxy-4". */
	key: string;
	label: string;
	/** Unbonused base rent for this tier (pre-escalation, pre-pair). */
	rent: number;
	/** Rent with the System Bonus (full color pair) applied — null for galaxies. */
	bonusedRent: number | null;
	/** True when this is the space's current tier. */
	active: boolean;
}

export interface RentTable {
	kind: "property" | "galaxy";
	rows: RentTableRow[];
	/** True when the space's color pair is fully owned by the same owner. */
	pairComplete: boolean;
	/** Engine-canonical rent currently due (includes escalation + pair bonus). */
	currentRent: number;
	/** Cost of the next upgrade (outpost or starbase) — null for galaxies / maxed spaces. */
	nextUpgradeCost: number | null;
	/** Label of the next upgrade — "Outpost" | "Starbase" | null. */
	nextUpgradeLabel: string | null;
	/** Full buy price. */
	basePrice: number;
	/** Refund value when mortgaging. */
	mortgageValue: number;
}

/** Starbase rent mirrors economy.ts: round(rentTiers[2] * STARBASE_RENT_RATIO). */
function starbaseRent(space: PropertySpace): number {
	return Math.round(space.rentTiers[2] * STARBASE_RENT_RATIO);
}

function propertyRows(state: GameState, space: PropertySpace): RentTableRow[] {
	const ownership = state.ownership[space.index];
	const pairComplete = systemPairComplete(state, space);
	const bonus = pairComplete ? SYSTEM_BONUS_MULTIPLIER : null;
	return [
		{
			key: "unbuilt",
			label: "Unbuilt",
			rent: baseRent(space),
			bonusedRent: bonus ? baseRent(space) * bonus : null,
			active: !ownership || (ownership.outposts === 0 && !ownership.starbase),
		},
		{
			key: "outpost-1",
			label: "1 Outpost",
			rent: space.rentTiers[0],
			bonusedRent: bonus ? space.rentTiers[0] * bonus : null,
			active: !!ownership && !ownership.starbase && ownership.outposts === 1,
		},
		{
			key: "outpost-2",
			label: "2 Outposts",
			rent: space.rentTiers[1],
			bonusedRent: bonus ? space.rentTiers[1] * bonus : null,
			active: !!ownership && !ownership.starbase && ownership.outposts === 2,
		},
		{
			key: "outpost-3",
			label: "3 Outposts",
			rent: space.rentTiers[2],
			bonusedRent: bonus ? space.rentTiers[2] * bonus : null,
			active: !!ownership && !ownership.starbase && ownership.outposts === 3,
		},
		{
			key: "starbase",
			label: "Starbase",
			rent: starbaseRent(space),
			bonusedRent: bonus ? starbaseRent(space) * bonus : null,
			active: !!ownership?.starbase,
		},
	];
}

function galaxyRows(state: GameState, index: number): RentTableRow[] {
	const ownership = state.ownership[index];
	const count = ownership ? galaxiesOwned(state, ownership.ownerId) : 0;
	const rows: RentTableRow[] = [];
	for (let n = 1; n < GALAXY_RENT_TIERS.length; n++) {
		rows.push({
			key: `galaxy-${n}`,
			label: `${n} ${n === 1 ? "Galaxy" : "Galaxies"}`,
			rent: GALAXY_RENT_TIERS[n],
			bonusedRent: null,
			active: count === n,
		});
	}
	return rows;
}

export function rentTable(state: GameState, index: number): RentTable | null {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return null;
	const ownership = state.ownership[index];
	const basePriceValue = buyPrice(space);
	const mortgage = mortgageValue(space);

	if (space.type === "galaxy") {
		return {
			kind: "galaxy",
			rows: galaxyRows(state, index),
			pairComplete: false,
			currentRent: rentFor(state, index),
			nextUpgradeCost: null,
			nextUpgradeLabel: null,
			basePrice: basePriceValue,
			mortgageValue: mortgage,
		};
	}

	const pairComplete = systemPairComplete(state, space);
	const currentOutposts = ownership?.outposts ?? 0;
	const starbase = ownership?.starbase ?? false;
	let nextUpgradeCost: number | null = null;
	let nextUpgradeLabel: string | null = null;
	if (!starbase) {
		if (pairComplete) {
			nextUpgradeCost = starbaseCost(space);
			nextUpgradeLabel = "Starbase";
		} else if (currentOutposts < 3) {
			nextUpgradeCost = outpostCost(space);
			nextUpgradeLabel = "Outpost";
		}
	}
	return {
		kind: "property",
		rows: propertyRows(state, space),
		pairComplete,
		currentRent: rentFor(state, index),
		nextUpgradeCost,
		nextUpgradeLabel,
		basePrice: basePriceValue,
		mortgageValue: mortgage,
	};
}
