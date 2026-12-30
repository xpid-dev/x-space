/**
 * Space Monopoly — Milestone 2 economy actions (docs/3-milestone-economy.md).
 *
 * All pure, phase-guarded (only legal during the `decision` phase), and frozen once
 * `winnerId` is set: the view layer resolves landing prompts through these, never by
 * mutating state directly. Math lives in ./economy.ts; log/clone helpers in ./state.ts.
 */

import { openAuction } from "./auction";
import { spaceAt } from "./board";
import { applyCardEffect } from "./card-effects";
import { cardDef } from "./cards";
import {
	buildCost,
	canBuildOn,
	computeRent,
	isPurchasable,
	liquidationValue,
	tierLabel,
} from "./economy";
import { withLog } from "./state";
import type { GameState, OwnedTile, Player } from "./types";

/** Guard shared by every decision action: match not over, phase is `decision`, actor exists. */
function activeDecisionActor(state: GameState): Player {
	if (state.winnerId !== null) {
		throw new Error("Match complete — the sector net is decided");
	}
	if (state.phase !== "decision") {
		throw new Error(`Cannot act during phase "${state.phase}"`);
	}
	const actor = state.players[state.currentPlayerIndex];
	if (!actor) {
		throw new Error(`No active player at index ${state.currentPlayerIndex}`);
	}
	return actor;
}

/** Liquidation-prompt helper: returns the debt demand without generic-union casts. */
function activeLiquidation(state: GameState): {
	actor: Player;
	debt: number;
	creditorId: number | null;
} {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind !== "liquidation") {
		throw new Error("No liquidation decision pending");
	}
	return { actor, debt: prompt.debt, creditorId: prompt.creditorId };
}

function withCredits(players: readonly Player[], actorId: number, delta: number): Player[] {
	return players.map((player) =>
		player.id === actorId ? { ...player, credits: player.credits + delta } : player,
	);
}

/** Claim an unowned tile offered by a buy prompt (cost = list price). */
export function buyProperty(state: GameState): GameState {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind !== "buy") {
		throw new Error("No buy decision pending");
	}
	const space = spaceAt(prompt.spaceIndex);
	if (!isPurchasable(space)) {
		throw new Error(`${space.name} cannot be claimed`);
	}
	if (actor.credits < space.price) {
		throw new Error("Insufficient credits to claim this sector");
	}
	const ownership: Record<number, OwnedTile> = {
		...state.ownership,
		[prompt.spaceIndex]: { ownerId: actor.id, outposts: 0, mortgaged: false },
	};
	const players = withCredits(state.players, actor.id, -space.price);
	const next: GameState = { ...state, players, ownership, prompt: null, phase: "awaiting-end" };
	return withLog(next, [`${actor.name} claimed ${space.name} · −${space.price} CR.`]);
}

/** Decline a pending prompt. M7 (docs/8 §1): declining a CLAIM no longer leaves the
 * sector quietly unowned — it sends the sector to Orbital Auction among the solvent
 * fleet. Upgrade declines still pass straight through to `awaiting-end`. */
export function declinePrompt(state: GameState): GameState {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind === "buy") {
		const space = spaceAt(prompt.spaceIndex);
		const declined = withLog({ ...state, prompt: null, phase: "awaiting-end" as const }, [
			`${actor.name} declined ${space.name} — the sector goes to auction.`,
		]);
		return openAuction(declined, prompt.spaceIndex);
	}
	if (prompt?.kind !== "upgrade") {
		throw new Error("No declinable decision pending");
	}
	const space = spaceAt(prompt.spaceIndex);
	const next: GameState = { ...state, prompt: null, phase: "awaiting-end" };
	return withLog(next, [`${actor.name} declined expansion at ${space.name}.`]);
}

/** Acknowledge a drawn card: kept cards join the hand, the rest cycle to the discard
 * pile, and the effect applies. The turn then ends — card effects never open prompts. */
export function resolveCard(state: GameState): GameState {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind !== "draw") {
		throw new Error("No card draw pending");
	}
	const card = cardDef(prompt.cardId);
	const players = state.players.map((player) => player);
	const index = state.players.findIndex((player) => player.id === actor.id);
	const held = players[index];
	let decks = state.decks;
	const dispatch: string[] = [`Transmission: ${card.title} — ${card.summary}`];
	if (card.effect.kind === "keep" && held) {
		held.hand = [...held.hand, card.id];
		dispatch.push(`${actor.name} secures ${card.title} — card kept for the Event Horizon.`);
	} else {
		const applied = applyCardEffect(state, actor, card.effect);
		if (held) {
			players[index] = applied.player;
		}
		dispatch.push(...applied.dispatch);
		decks = {
			...decks,
			[card.deck]: { ...decks[card.deck], discard: [...decks[card.deck].discard, card.id] },
		};
	}
	const next: GameState = {
		...state,
		players,
		decks,
		prompt: null,
		phase: "awaiting-end",
	};
	return withLog(next, dispatch);
}

/** Build the next upgrade tier on an owned planet/moon (Outposts 1–3, then Starbase). */
export function buildUpgrade(state: GameState): GameState {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind !== "upgrade") {
		throw new Error("No upgrade decision pending");
	}
	const space = spaceAt(prompt.spaceIndex);
	if (space.kind !== "property") {
		throw new Error("Only planetary infrastructure accepts upgrades");
	}
	const owned = state.ownership[prompt.spaceIndex];
	if (!owned || owned.ownerId !== actor.id) {
		throw new Error("Cannot upgrade a sector you do not control");
	}
	if (!canBuildOn(state.ownership, space, actor.id)) {
		throw new Error(
			owned.outposts >= 4
				? "Starbase already online at this sector"
				: "Starbase requires the full color pair",
		);
	}
	const cost = buildCost(space);
	if (actor.credits < cost) {
		throw new Error("Insufficient credits to construct");
	}
	const outposts = (owned.outposts + 1) as OwnedTile["outposts"];
	const ownership: Record<number, OwnedTile> = {
		...state.ownership,
		[prompt.spaceIndex]: { ...owned, outposts },
	};
	const players = withCredits(state.players, actor.id, -cost);
	const line =
		outposts === 4
			? `Starbase online at ${space.name} · Rent escalated to ${computeRent(ownership, prompt.spaceIndex, state.round)} CR.`
			: `${actor.name} raised ${outposts === 1 ? "an Outpost" : tierLabel(outposts)} at ${space.name} · −${cost} CR.`;
	const next: GameState = { ...state, players, ownership, prompt: null, phase: "awaiting-end" };
	return withLog(next, [line]);
}

/** Decommission one infrastructure tier during liquidation (Starbase → 3 Outposts), 50% back. */
export function sellUpgrade(state: GameState, spaceIndex: number): GameState {
	const { actor } = activeLiquidation(state);
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") {
		throw new Error("Only planetary infrastructure can be decommissioned");
	}
	const owned = state.ownership[spaceIndex];
	if (!owned || owned.ownerId !== actor.id || owned.outposts === 0) {
		throw new Error("No infrastructure to decommission at this sector");
	}
	const refund = liquidationValue(buildCost(space));
	const outposts = (owned.outposts - 1) as OwnedTile["outposts"];
	const ownership: Record<number, OwnedTile> = {
		...state.ownership,
		[spaceIndex]: { ...owned, outposts },
	};
	const players = withCredits(state.players, actor.id, refund);
	const label = owned.outposts === 4 ? "the Starbase" : tierLabel(owned.outposts);
	const next: GameState = { ...state, players, ownership };
	return withLog(next, [`${actor.name} decommissioned ${label} at ${space.name} · +${refund} CR.`]);
}

/** Mortgage an owned, structure-free tile during liquidation (galaxies included), 50% back. */
export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	const { actor } = activeLiquidation(state);
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) {
		throw new Error(`${space.name} cannot be mortgaged`);
	}
	const owned = state.ownership[spaceIndex];
	if (!owned || owned.ownerId !== actor.id) {
		throw new Error("You cannot mortgage a sector you do not control");
	}
	if (owned.mortgaged) {
		throw new Error(`${space.name} is already mortgaged`);
	}
	if (owned.outposts > 0) {
		throw new Error("Decommission infrastructure before mortgaging");
	}
	const refund = liquidationValue(space.price);
	const ownership: Record<number, OwnedTile> = {
		...state.ownership,
		[spaceIndex]: { ...owned, mortgaged: true },
	};
	const players = withCredits(state.players, actor.id, refund);
	const next: GameState = { ...state, players, ownership };
	return withLog(next, [`${actor.name} mortgaged ${space.name} · +${refund} CR.`]);
}

/** Settle a liquidation debt (enabled once credits cover it); clears the prompt. */
export function payDebt(state: GameState): GameState {
	const { actor, debt, creditorId } = activeLiquidation(state);
	if (actor.credits < debt) {
		throw new Error("Insufficient credits — liquidate further or declare bankruptcy");
	}
	const creditor = creditorId !== null ? state.players[creditorId] : undefined;
	let players = withCredits(state.players, actor.id, -debt);
	if (creditor) {
		players = players.map((player) =>
			player.id === creditor.id ? { ...player, credits: player.credits + debt } : player,
		);
	}
	const next: GameState = { ...state, players, prompt: null, phase: "awaiting-end" };
	return withLog(next, [
		`${actor.name} settled ${debt} CR debt to ${creditor?.name ?? "the bank"}.`,
	]);
}

/** Declare bankruptcy: credits and holdings transfer to the creditor (or release to
 * unowned), the commander is eliminated, and victory is detected when ≤1 remain. */
export function declareBankruptcy(state: GameState): GameState {
	const { actor, creditorId } = activeLiquidation(state);
	const creditor = creditorId !== null ? state.players[creditorId] : undefined;
	const ownership: Record<number, OwnedTile> = {};
	for (const [key, owned] of Object.entries(state.ownership)) {
		if (owned.ownerId === actor.id) {
			if (creditor) {
				ownership[Number(key)] = { ...owned, ownerId: creditor.id };
			}
			// No creditor (bank debt): holdings release back to unowned — entry dropped.
		} else {
			ownership[Number(key)] = owned;
		}
	}
	const players = state.players.map((player) => {
		if (player.id === actor.id) {
			return { ...player, bankrupt: true, credits: 0 };
		}
		if (creditor && player.id === creditor.id) {
			return { ...player, credits: player.credits + actor.credits };
		}
		return player;
	});
	const dispatch = [
		creditor
			? `${actor.name} declared bankruptcy — ${creditor.name} assumed the holdings · fleet eliminated.`
			: `${actor.name} declared bankruptcy to the bank · fleet eliminated, holdings released.`,
	];
	const active = players.filter((player) => !player.bankrupt);
	const winnerId = active.length <= 1 ? (active[0]?.id ?? null) : null;
	if (winnerId !== null) {
		const winner = players.find((player) => player.id === winnerId);
		dispatch.push(
			`MISSION COMPLETE — ${winner?.name ?? "the surviving commander"} controls the sector net.`,
		);
	}
	const next: GameState = {
		...state,
		players,
		ownership,
		prompt: null,
		phase: "awaiting-end",
		winnerId,
	};
	return withLog(next, dispatch);
}

/** Accept a Hostile Takeover offer: pay the owner 2× list and transfer the sector
 * (gated unmortgaged, structure-free; price re-checked here per the REV-2 rule). */
export function acceptTakeover(state: GameState): GameState {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind !== "takeover") {
		throw new Error("No takeover offer pending");
	}
	const space = spaceAt(prompt.spaceIndex);
	const owned = state.ownership[prompt.spaceIndex];
	const owner = state.players[prompt.ownerId];
	if (!owned || owned.ownerId !== prompt.ownerId || owned.mortgaged || owned.outposts !== 0) {
		throw new Error("This sector is no longer open to takeover");
	}
	if (actor.credits < prompt.price) {
		throw new Error("Insufficient credits for the takeover price");
	}
	const ownership: Record<number, OwnedTile> = {
		...state.ownership,
		[prompt.spaceIndex]: { ownerId: actor.id, outposts: 0, mortgaged: false },
	};
	let players = withCredits(state.players, actor.id, -prompt.price);
	players = players.map((player) =>
		player.id === prompt.ownerId ? { ...player, credits: player.credits + prompt.price } : player,
	);
	const next: GameState = { ...state, players, ownership, prompt: null, phase: "awaiting-end" };
	return withLog(next, [
		`${actor.name} seized ${space.name} from ${owner?.name ?? "a rival"} · −${prompt.price} CR (2× list).`,
	]);
}

/** Decline a takeover offer: the normal rent path resolves (pay, mortgage-free dock,
 * or liquidation prompt when the rent cannot be covered). */
export function declineTakeover(state: GameState): GameState {
	const actor = activeDecisionActor(state);
	const prompt = state.prompt;
	if (prompt?.kind !== "takeover") {
		throw new Error("No takeover offer pending");
	}
	const space = spaceAt(prompt.spaceIndex);
	const rent = computeRent(state.ownership, prompt.spaceIndex, state.round);
	const owner = state.players[prompt.ownerId];
	if (rent === 0) {
		const next: GameState = { ...state, prompt: null, phase: "awaiting-end" };
		return withLog(next, [
			`${actor.name} declined the takeover of ${space.name} — holdings mortgaged, no rent due.`,
		]);
	}
	if (actor.credits >= rent) {
		let players = withCredits(state.players, actor.id, -rent);
		players = players.map((player) =>
			player.id === prompt.ownerId ? { ...player, credits: player.credits + rent } : player,
		);
		const next: GameState = { ...state, players, prompt: null, phase: "awaiting-end" };
		return withLog(next, [
			`${actor.name} declined the takeover — ${rent} CR rent transferred to ${owner?.name ?? "the bank"}.`,
		]);
	}
	const next: GameState = {
		...state,
		prompt: { kind: "liquidation", debt: rent, creditorId: prompt.ownerId },
		phase: "decision",
	};
	return withLog(next, [
		`${actor.name} declined the takeover — ${rent} CR rent due at ${space.name}; liquidation required.`,
	]);
}
