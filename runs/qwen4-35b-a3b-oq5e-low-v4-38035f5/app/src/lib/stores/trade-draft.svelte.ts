/**
 * M8 decomposition — Trade Composer draft state (docs/8 §2, see ./TradeComposer).
 *
 * The proposer's drafting surface is view-only: the filed offer lives in the engine
 * (`state.trade`) so it survives reloads. This module owns the mutable draft fields
 * and their clamping/toggle helpers; the component keeps the reactive derivations
 * (counterparty resolution, offer assembly, engine validation verdict). Drafts reset
 * whenever the composer opens — no draft state outlives a session.
 */
import { spaceAt } from "$lib/engine/board";
import { isPurchasable } from "$lib/engine/economy";
import { countThrusters } from "$lib/engine/trading";
import type { GameState, TradeOffer } from "$lib/engine/types";

/** Which side of the exchange a sector toggle targets. */
export type DraftLeg = "from" | "to";

class TradeDraft {
	toId = $state<number | null>(null);
	fromCredits = $state(0);
	toCredits = $state(0);
	fromSectors = $state<readonly number[]>([]);
	toSectors = $state<readonly number[]>([]);
	fromThrusters = $state(0);
	toThrusters = $state(0);

	/** Wipe the draft; `defaultToId` preselects the first counterparty (null = none). */
	reset(defaultToId: number | null): void {
		this.toId = defaultToId;
		this.fromCredits = 0;
		this.toCredits = 0;
		this.fromSectors = [];
		this.toSectors = [];
		this.fromThrusters = 0;
		this.toThrusters = 0;
	}

	/** Select a counterparty and clamp the draft to their holdings. */
	chooseCounterparty(state: GameState | null, id: number): void {
		this.toId = id;
		const player = state?.players[id];
		if (state && player) {
			this.toCredits = Math.min(this.toCredits, player.credits);
			this.toThrusters = Math.min(this.toThrusters, countThrusters(player));
			const tradable = new Set(this.tradableIndices(state, id));
			this.toSectors = this.toSectors.filter((index) => tradable.has(index));
		}
	}

	/** Tradable sectors of a seat: owned, un-upgraded, unmortgaged planets/galaxies. */
	tradableIndices(state: GameState | null, playerId: number): number[] {
		if (!state) {
			return [];
		}
		return Object.entries(state.ownership)
			.filter(([, owned]) => owned.ownerId === playerId && !owned.mortgaged && owned.outposts === 0)
			.map(([key]) => Number(key))
			.filter((index) => isPurchasable(spaceAt(index)))
			.sort((a, b) => a - b);
	}

	toggleSector(leg: DraftLeg, index: number): void {
		const list = leg === "from" ? this.fromSectors : this.toSectors;
		const next = list.includes(index) ? list.filter((entry) => entry !== index) : [...list, index];
		if (leg === "from") {
			this.fromSectors = next;
		} else {
			this.toSectors = next;
		}
	}

	/** Assemble the draft into an engine TradeOffer (null until a counterparty exists). */
	buildOffer(proposerId: number): TradeOffer | null {
		if (this.toId === null) {
			return null;
		}
		return {
			fromId: proposerId,
			toId: this.toId,
			from: {
				credits: this.fromCredits,
				spaceIndices: [...this.fromSectors],
				thrusters: this.fromThrusters,
			},
			to: {
				credits: this.toCredits,
				spaceIndices: [...this.toSectors],
				thrusters: this.toThrusters,
			},
		};
	}

	/** True once either leg carries credits, sectors, or thrusters. */
	hasContent(offer: TradeOffer | null): boolean {
		if (offer === null) {
			return false;
		}
		return [offer.from, offer.to].some(
			(leg) => leg.credits > 0 || leg.spaceIndices.length > 0 || leg.thrusters > 0,
		);
	}
}

/** Singleton draft — reset on every composer open by the TradeComposer effect. */
export const tradeDraft = new TradeDraft();
