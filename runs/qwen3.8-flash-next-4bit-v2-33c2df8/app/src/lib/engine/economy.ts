/**
 * Pure "economy" rules for Milestone 2: property purchase, rent (with the
 * System Bonus pair-doubling and Galaxy scaling), on-landing Outpost /
 * Starbase construction, and the liquidation → bankruptcy → victory chain.
 *
 * Like `game.ts`, every transition treats GameState as an immutable-by-
 * convention value (clone → modify → return) and knows nothing about the
 * view. The `*Prompt` / `respond*` pairs are the seam the dialog layer and
 * the E2E test seam drive; `applyLandingEffects` is the engine's hook into
 * movement resolution (called by `rollDiceAndMove` on a settled move).
 *
 * Documented two-way-door choices (see docs/1-overview.md §3):
 * - Passing on an unclaimed property does NOT auction it — the deed stays
 *   on the open market until someone buys it (no trading, keep turns fast).
 * - Outpost cost = ½ × property price, Starbase cost = 2 × property price;
 *   everything liquidates (sold back / mortgaged) at exactly 50 % (Liq. 50).
 * - A mortgaged deed pays no rent; owning both members of a colour pair
 *   doubles the current tier rent (System Bonus) and unlocks Starbase.
 */

import { boardAt } from "./board";
import { TURN_LIMIT_ROUNDS } from "./cards";
import type { GameState, Player, Prompt, PropertyState, Space } from "./types";

/** Everything sold back or mortgaged during liquidation refunds 50 % of cost. */
export const LIQUIDATION_RATE = 0.5;

/* -------------------------------- sector siege --------------------------------
 * The documented, STANDARD-RULES escalation (docs/5-milestone-polish.md §4):
 * once every surviving crew has burned through `SIEGE_START_ROUND` rounds, a
 * round of the map pays increasingly hostile rent (+10 % of base rent per
 * round flown, capping at 2× rent). This is NOT a hidden turn cap — the match
 * still ends only by elimination; the Siege simply makes a credit-inflated
 * stalemate bleed faster, keeping standard matches inside human-match length.
 * `rentDue` is the single source of truth for the scaled amount (tiles,
 * dialogs, HUD, inspector, simulation harnesses and tests all read it).
 * ------------------------------------------------------------------------- */

/** Fully-unescalated rounds each crew flies before the Siege bites (1 round = one turn per crew). */
export const SIEGE_START_ROUND = 18;

/** Extra rent charged per Siege round flown (a fully-pressed clock charges double rent). */
export const SIEGE_STEP = 0.1;

/** The cap of the escalation clock (1 + 0.1 × 10 = 2× rent). */
export const SIEGE_MAX_SCALE = 2;

/** Rounds (per surviving crew) flown so far, 1-based — the Siege's clock. */
export function currentSiegeRound(state: GameState): number {
	const active = activePlayers(state);
	if (active.length === 0) return 1;
	return Math.ceil(state.turn / active.length);
}

/** The rent multiplier every enemy deed currently charges (1 = standard tempo). */
export function siegeScale(state: GameState): number {
	const past = currentSiegeRound(state) - SIEGE_START_ROUND;
	if (past <= 0) return 1;
	return Math.min(SIEGE_MAX_SCALE, 1 + past * SIEGE_STEP);
}

/* --------------------------------- queries ---------------------------------- */

/** The owner of a tile's deed (null while unclaimed). */
export function ownerOf(state: GameState, spaceIndex: number): PropertyState | null {
	return state.properties[spaceIndex] ?? null;
}

/** True when the owner holds both members of the colour pair (System Bonus). */
export function hasSystemBonus(state: GameState, spaceIndex: number): boolean {
	const rec = state.properties[spaceIndex];
	if (!rec) return false;
	const space = boardAt(spaceIndex);
	if (space.type !== "property" || space.members.length === 0) return false;
	return space.members.every((m) => state.properties[m]?.ownerId === rec.ownerId);
}

/** Unmortgaged Galaxies owned by a player — drives warp-gate rent scaling. */
export function galaxiesOwned(state: GameState, ownerId: string): number {
	let count = 0;
	for (const [index, rec] of Object.entries(state.properties)) {
		if (rec.ownerId !== ownerId || rec.mortgaged) continue;
		if (boardAt(Number(index)).type === "galaxy") count++;
	}
	return count;
}

/** Rent a ship owes for landing on this space right now (0 = free to park). */
export function rentDue(state: GameState, spaceIndex: number): number {
	const rec = state.properties[spaceIndex];
	if (!rec || rec.mortgaged) return 0;
	const siege = siegeScale(state); // Sector Siege inflates enemy rent late-match
	const space = boardAt(spaceIndex);
	if (space.type === "galaxy") {
		const gates = Math.min(galaxiesOwned(state, rec.ownerId), 4);
		return Math.round((space.rentTiers[gates - 1] ?? 0) * siege);
	}
	if (space.type === "property") {
		const base = space.rentTiers[rec.buildings] ?? 0;
		return Math.round((hasSystemBonus(state, spaceIndex) ? base * 2 : base) * siege);
	}
	return 0;
}

/** Cost to advance a tile's fortification one tier (0 = nothing to build). */
export function nextBuildCost(state: GameState, spaceIndex: number): number {
	const rec = state.properties[spaceIndex];
	if (!rec || rec.mortgaged) return 0;
	const space = boardAt(spaceIndex);
	if (space.type !== "property") return 0;
	if (rec.buildings < 3) return Math.round(space.price / 2);
	if (rec.buildings === 3 && hasSystemBonus(state, spaceIndex)) return space.price * 2;
	return 0;
}

/**
 * Cash refund for scrapping the TOP building tier on a tile (exactly 50 %
 * of what it cost; 0 when nothing stands there). Single source of truth for
 * the liquidation dialog's sell-back prices.
 */
export function topBuildingValue(state: GameState, spaceIndex: number): number {
	const rec = state.properties[spaceIndex];
	if (!rec || rec.buildings === 0) return 0;
	const space = boardAt(spaceIndex);
	if (space.type !== "property") return 0;
	const cost = rec.buildings === 4 ? space.price * 2 : Math.round(space.price / 2);
	return Math.round(cost * LIQUIDATION_RATE);
}

/** Human label of the top building tier ("Outpost" / "Starbase"). */
export function topBuildingLabel(state: GameState, spaceIndex: number): string {
	const rec = state.properties[spaceIndex];
	if (!rec || rec.buildings === 0) return "";
	return rec.buildings === 4 ? "Starbase" : "Outpost";
}

/** Cash refund for mortgaging a deed (50 % of price; buildings scrapped too). */
export function mortgageValue(state: GameState, spaceIndex: number): number {
	const rec = state.properties[spaceIndex];
	if (!rec || rec.mortgaged) return 0;
	const space = boardAt(spaceIndex);
	if (space.type !== "property" && space.type !== "galaxy") return 0;
	return Math.round(space.price * LIQUIDATION_RATE);
}

/** Human label for the tier a build would create ("Outpost II", "Starbase"). */
export function buildTierLabel(state: GameState, spaceIndex: number): string {
	const rec = state.properties[spaceIndex];
	if (!rec) return "";
	if (rec.buildings === 3) return "Starbase";
	return `Outpost ${["I", "II", "III"][rec.buildings] ?? ""}`.trim();
}

/** True when `builderId` could raise the next tier on their own tile here. */
export function canBuild(
	state: GameState,
	spaceIndex: number,
	builderId = state.players[state.currentPlayerIndex]?.id ?? "",
): boolean {
	const rec = state.properties[spaceIndex];
	if (!rec || rec.mortgaged || rec.ownerId !== builderId) return false;
	const space = boardAt(spaceIndex);
	if (space.type !== "property") return false;
	if (rec.buildings >= 4) return false;
	if (rec.buildings === 3 && !hasSystemBonus(state, spaceIndex)) return false;
	return true;
}

/** Players still in the match (bankrupt crews are eliminated). */
export function activePlayers(state: GameState): Player[] {
	return state.players.filter((p) => !p.bankrupt);
}

/** Deeds a crew owns (mortgaged or not) — the count behind per-deed card effects. */
export function deedsOwned(state: GameState, ownerId: string): number {
	let count = 0;
	for (const rec of Object.values(state.properties)) {
		if (rec.ownerId === ownerId) count++;
	}
	return count;
}

/**
 * Net worth = credits + everything standing on the crew's deeds at FULL
 * cost: each unmortgaged deed at its price plus each built tier on it
 * (Outposts at ½ × price, a Starbase at 2 × price). Mortgaged deeds and
 * scrapped towers count 0 — this is the value a Turn-Limit judge sums, and
 * the single source of truth for the HUD, the Victory modal and the tests.
 */
export function netWorth(state: GameState, playerId: string): number {
	const p = state.players.find((x) => x.id === playerId);
	if (!p) return 0;
	let worth = p.credits;
	for (const [index, rec] of Object.entries(state.properties)) {
		if (rec.ownerId !== playerId || rec.mortgaged) continue;
		const space = boardAt(Number(index));
		if (space.type === "galaxy") worth += space.price;
		else if (space.type === "property") {
			worth += space.price;
			worth += rec.buildings === 4 ? space.price * 2 : rec.buildings * Math.round(space.price / 2);
		}
	}
	return worth;
}

/** Cash needed to buy out an enemy deed under Hostile Takeover (0 = not takeable). */
export function takeoverPrice(state: GameState, spaceIndex: number): number {
	const rec = state.properties[spaceIndex];
	const space = boardAt(spaceIndex);
	if (!rec || rec.mortgaged || space.type !== "property") return 0;
	return space.price * 2;
}

/** True once the Turn Limit modifier has burned through its 20 rounds per crew. */
export function turnLimitReached(state: GameState): boolean {
	if (!state.modifiers.turnLimit) return false;
	const active = activePlayers(state);
	if (active.length < 2) return false;
	return active.every((p) => (state.turnsTaken[p.id] ?? 0) >= TURN_LIMIT_ROUNDS);
}

/** Human round counter for the HUD ("Round 7/20") — clamped to the limit. */
export function currentRound(state: GameState): number {
	const active = activePlayers(state);
	if (active.length === 0) return TURN_LIMIT_ROUNDS;
	const least = Math.min(...active.map((p) => state.turnsTaken[p.id] ?? 0));
	return Math.min(TURN_LIMIT_ROUNDS, least + 1);
}

/** True when a crew has been eliminated from the match. */
export function isEliminated(state: GameState, playerId: string): boolean {
	return state.players.find((p) => p.id === playerId)?.bankrupt ?? false;
}

/**
 * The crew that has won, or null while the match is contested. Victory is
 * purely derived — no transition stores it, so the view and the E2E seam
 * always read the same truth from `state.players`. Two paths to a crown:
 * - every rival bankrupt ⇒ the last crew standing wins;
 * - Turn Limit on and every crew has flown its 20 rounds ⇒ the highest net
 *   worth (credits + property value) wins (docs/4-milestone-twists.md §2).
 */
export function winnerId(state: GameState): string | null {
	if (state.players.length < 2) return null;
	const active = activePlayers(state);
	if (active.length === 1) return (active[0] as Player).id;
	if (turnLimitReached(state)) {
		let champion = active[0] as Player;
		for (const p of active) {
			if (netWorth(state, p.id) > netWorth(state, champion.id)) champion = p;
		}
		return champion.id;
	}
	return null;
}

/* ------------------------------- transitions -------------------------------- */

function requirePrompt<K extends Prompt["kind"]>(
	state: GameState,
	kind: K,
): Extract<Prompt, { readonly kind: K }> {
	const prompt = state.prompt;
	if (state.phase !== "action" || prompt?.kind !== kind) {
		throw new RangeError(`economy transition called without a pending "${kind}" prompt`);
	}
	return prompt as Extract<Prompt, { readonly kind: K }>;
}

function clone(state: GameState): GameState {
	return structuredClone(state);
}

function playerById(state: GameState, id: string): Player {
	const p = state.players.find((x) => x.id === id);
	if (!p) throw new RangeError(`unknown player "${id}"`);
	return p;
}

/** Ownable-space guard: only planets, moons and gates carry a deed. */
function deedOf(space: Space): number | null {
	return space.type === "property" || space.type === "galaxy" ? space.price : null;
}

function log(
	state: GameState,
	playerId: string,
	tone: "info" | "gain" | "warp" | "danger",
	text: string,
): void {
	state.log.push({ id: state.nextLogId++, playerId, tone, text });
	if (state.log.length > 24) state.log.splice(0, state.log.length - 24);
}

/** Annex the prompt's space for its player (Buy answer to a buy prompt). */
export function purchase(state: GameState): GameState {
	const prompt = requirePrompt(state, "buy");
	const s = clone(state);
	const p = playerById(s, prompt.playerId);
	const space = boardAt(prompt.spaceIndex);
	const price = deedOf(space);
	if (price === null) throw new RangeError(`space ${prompt.spaceIndex} has no deed to buy`);
	if (p.credits < price) {
		throw new RangeError(`${p.name} cannot afford ${space.name} (${price} ₡)`);
	}
	p.credits -= price;
	s.properties[prompt.spaceIndex] = { ownerId: p.id, mortgaged: false, buildings: 0 };
	s.prompt = null;
	log(s, p.id, "info", `${p.name} annexes ${space.name} for ${price} ₡.`);
	return s;
}

/** Pass on a purchase — the deed stays on the open market. */
export function passProperty(state: GameState): GameState {
	const prompt = requirePrompt(state, "buy");
	const s = clone(state);
	s.prompt = null;
	const space = boardAt(prompt.spaceIndex);
	log(
		s,
		prompt.playerId,
		"info",
		`${playerById(s, prompt.playerId).name} passes on ${space.name} — the deed stays unclaimed.`,
	);
	return s;
}

/** Build the next tier (Outpost ×1–3, or Starbase with a full pair) on a land. */
export function buildUpgrade(state: GameState): GameState {
	const prompt = requirePrompt(state, "build");
	const s = clone(state);
	const p = playerById(s, prompt.playerId);
	const space = boardAt(prompt.spaceIndex);
	const rec = s.properties[prompt.spaceIndex];
	if (!rec || space.type !== "property") {
		throw new RangeError(`no estate to build on space ${prompt.spaceIndex}`);
	}
	const cost = nextBuildCost(s, prompt.spaceIndex);
	if (cost <= 0 || p.credits < cost) {
		throw new RangeError(`${p.name} cannot afford the upgrade on ${space.name}`);
	}
	const label = buildTierLabel(s, prompt.spaceIndex);
	p.credits -= cost;
	rec.buildings += 1;
	s.prompt = null;
	log(s, p.id, "gain", `${p.name} raises a ${label} on ${space.name} (−${cost} ₡).`);
	return s;
}

/** Skip the on-landing upgrade prompt. */
export function declineBuild(state: GameState): GameState {
	requirePrompt(state, "build");
	const s = clone(state);
	s.prompt = null;
	return s;
}

/** Sell one building tier back for exactly 50 % of its cost (liquidation). */
export function sellBuilding(state: GameState, spaceIndex: number): GameState {
	const prompt = requirePrompt(state, "liquidate");
	const s = clone(state);
	const debtor = playerById(s, prompt.playerId);
	const rec = s.properties[spaceIndex];
	const space = boardAt(spaceIndex);
	if (!rec || rec.buildings === 0 || space.type !== "property") {
		throw new RangeError(`no buildings to sell on space ${spaceIndex}`);
	}
	const cost = rec.buildings === 4 ? space.price * 2 : Math.round(space.price / 2);
	const refund = Math.round(cost * LIQUIDATION_RATE);
	rec.buildings -= 1;
	debtor.credits += refund;
	log(
		s,
		debtor.id,
		"gain",
		`${debtor.name} scraps a ${rec.buildings === 3 ? "Starbase" : "Outpost"} on ${space.name} (+${refund} ₡).`,
	);
	return s;
}

/** Mortgage a deed for 50 % of its price — rent stops until it is redeemed. */
export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	const prompt = requirePrompt(state, "liquidate");
	const s = clone(state);
	const debtor = playerById(s, prompt.playerId);
	const rec = s.properties[spaceIndex];
	const space = boardAt(spaceIndex);
	if (space.type !== "property" && space.type !== "galaxy") {
		throw new RangeError(`space ${spaceIndex} has no deed to mortgage`);
	}
	if (!rec || rec.mortgaged) throw new RangeError(`${space.name} is not mortgageable`);
	if (rec.ownerId !== debtor.id) {
		throw new RangeError(
			`${debtor.name} cannot mortgage ${space.name} — it belongs to another crew`,
		);
	}
	let refund = Math.round(space.price * LIQUIDATION_RATE);
	if (rec.buildings > 0) {
		// A mortgage scraps the buildings on the deed — rent cannot flow twice.
		const built =
			rec.buildings === 4 ? space.price * 2 : rec.buildings * Math.round(space.price / 2);
		refund += Math.round(built * LIQUIDATION_RATE);
		rec.buildings = 0;
		rec.mortgaged = true;
		log(
			s,
			debtor.id,
			"info",
			`${debtor.name} mortgages ${space.name} for ${refund} ₡ (towers scrapped).`,
		);
	} else {
		rec.mortgaged = true;
		log(s, debtor.id, "info", `${debtor.name} mortgages ${space.name} for ${refund} ₡.`);
	}
	debtor.credits += refund;
	return s;
}

/** Settle the debt in full to the creditor (or the bank) and close the prompt. */
export function payDebt(state: GameState): GameState {
	const prompt = requirePrompt(state, "liquidate");
	const s = clone(state);
	const debtor = playerById(s, prompt.playerId);
	if (debtor.credits < prompt.debt) {
		throw new RangeError(`${debtor.name} cannot cover the ${prompt.debt} ₡ debt yet`);
	}
	debtor.credits -= prompt.debt;
	if (prompt.creditorId !== null) {
		const creditor = playerById(s, prompt.creditorId);
		creditor.credits += prompt.debt;
		log(
			s,
			debtor.id,
			"danger",
			`${debtor.name} liquidates assets and pays ${prompt.debt} ₡ rent to ${creditor.name}.`,
		);
	} else {
		log(s, debtor.id, "danger", `${debtor.name} settles a ${prompt.debt} ₡ debt with the bank.`);
	}
	s.prompt = null;
	return s;
}

/**
 * Declare bankruptcy: the crew strikes its colours. Remaining credits go to
 * the creditor (or burn at the bank), every owned deed reverts to unowned
 * (buildings scrapped), and the ship is withdrawn — the crew is skipped in
 * turn order, and one crew left means the match is decided.
 */
export function declareBankruptcy(state: GameState): GameState {
	const prompt = requirePrompt(state, "liquidate");
	const s = clone(state);
	const debtor = playerById(s, prompt.playerId);
	if (prompt.creditorId !== null) {
		const creditor = playerById(s, prompt.creditorId);
		creditor.credits += debtor.credits;
		log(
			s,
			debtor.id,
			"danger",
			`${debtor.name} cannot pay ${prompt.debt} ₡ — the crew surrenders its remaining credits to ${creditor.name}.`,
		);
	} else {
		log(
			s,
			debtor.id,
			"danger",
			`${debtor.name} cannot pay ${prompt.debt} ₡ — the crew surrenders its remaining credits to the bank.`,
		);
	}
	debtor.credits = 0;
	debtor.bankrupt = true;
	for (const [index, rec] of Object.entries(s.properties)) {
		if (rec.ownerId === debtor.id) delete s.properties[Number(index)];
	}
	s.prompt = null;
	log(
		s,
		debtor.id,
		"danger",
		`${debtor.name} strikes its colours — the fleet is withdrawn from the board.`,
	);
	return s;
}

/**
 * Hostile Takeover answer 1: annex the undefended enemy deed for 2× base
 * price (paid to the owner). Rent is skipped entirely — the takeover bid IS
 * the landing fee. The deed arrives bare (it offered no towers to surrender).
 */
export function takeoverDeed(state: GameState): GameState {
	const prompt = requirePrompt(state, "takeover");
	const s = clone(state);
	const buyer = playerById(s, prompt.playerId);
	const space = boardAt(prompt.spaceIndex);
	const rec = s.properties[prompt.spaceIndex];
	if (!rec) throw new RangeError(`no deed to take over on space ${prompt.spaceIndex}`);
	const seller = playerById(s, rec.ownerId);
	const cost = takeoverPrice(s, prompt.spaceIndex);
	if (buyer.credits < cost) {
		throw new RangeError(`${buyer.name} cannot afford the ${cost} ₡ takeover of ${space.name}`);
	}
	buyer.credits -= cost;
	seller.credits += cost;
	s.properties[prompt.spaceIndex] = { ownerId: buyer.id, mortgaged: false, buildings: 0 };
	s.prompt = null;
	log(
		s,
		buyer.id,
		"info",
		`${buyer.name} launches a hostile takeover of ${space.name} — buys out ${seller.name}'s deed for ${cost} ₡.`,
	);
	return s;
}

/**
 * Hostile Takeover answer 2: pay the rent like a normal landing and let the
 * owner keep the deed (there is no free pass — you either pay rent or buy out).
 */
export function payRentAndPass(state: GameState): GameState {
	const prompt = requirePrompt(state, "takeover");
	const s = clone(state);
	const ship = playerById(s, prompt.playerId);
	const rec = s.properties[prompt.spaceIndex];
	if (!rec) throw new RangeError(`no deed to pay rent on for space ${prompt.spaceIndex}`);
	const owner = playerById(s, rec.ownerId);
	const rent = rentDue(s, prompt.spaceIndex);
	if (ship.credits < rent) {
		throw new RangeError(`${ship.name} cannot cover the ${rent} ₡ rent yet`);
	}
	ship.credits -= rent;
	owner.credits += rent;
	s.prompt = null;
	log(
		s,
		ship.id,
		"danger",
		`${ship.name} waves the takeover through and pays ${rent} ₡ rent to ${owner.name}.`,
	);
	return s;
}

/**
 * Test / simulation helper: answer whatever prompt is pending with its
 * "decline" branch (Pass, Skip, or bankruptcy). Keeps scripted play-throughs
 * and purity probes free of dialog plumbing.
 */
export function declinePrompt(state: GameState): GameState {
	switch (state.prompt?.kind) {
		case "buy":
			return passProperty(state);
		case "build":
			return declineBuild(state);
		case "liquidate":
			return declareBankruptcy(state);
		case "takeover":
			return payRentAndPass(state);
		default:
			return state;
	}
}

/**
 * Engine hook called by `rollDiceAndMove` once the ship has settled on
 * `spaceIndex` (NOT a pure transition — mutates the working clone):
 * unclaimed → Buy prompt (when affordable), own tile → optional Build
 * prompt, enemy tile → rent auto-transfers, or a Liquidation prompt when the
 * debt exceeds the payer's credits. With Hostile Takeover on, an unfortified
 * enemy deed offers the buy-out prompt instead. Corners and card spaces
 * keep their own mechanics (card draws resolve through `game.ts`).
 */
export function applyLandingEffects(state: GameState, ship: Player, spaceIndex: number): void {
	const space = boardAt(spaceIndex);
	if (space.type !== "property" && space.type !== "galaxy") return;
	const rec = state.properties[spaceIndex];
	if (!rec) {
		if (ship.credits >= space.price) {
			state.prompt = { kind: "buy", playerId: ship.id, spaceIndex };
		} else {
			log(
				state,
				ship.id,
				"info",
				`${ship.name} cannot afford ${space.name} (${space.price} ₡) — the deed stays unclaimed.`,
			);
		}
		return;
	}
	if (rec.ownerId === ship.id) {
		if (space.type === "property" && canBuild(state, spaceIndex, ship.id)) {
			const cost = nextBuildCost(state, spaceIndex);
			if (ship.credits >= cost) {
				state.prompt = { kind: "build", playerId: ship.id, spaceIndex };
			} else {
				log(
					state,
					ship.id,
					"info",
					`${ship.name} eyes an upgrade on ${space.name}, but ${cost} ₡ is out of reach.`,
				);
			}
		}
		return;
	}
	if (rec.mortgaged) {
		log(state, ship.id, "info", `${ship.name} parks on mortgaged ${space.name} — rent waived.`);
		return;
	}
	const rent = rentDue(state, spaceIndex);
	if (rent <= 0) return;
	const owner = playerById(state, rec.ownerId);
	// Hostile Takeover (M3): an UNFORTIFIED enemy deed may simply be bought
	// out for 2× base price — offered only when the payer can afford the bid.
	if (
		space.type === "property" &&
		state.modifiers.hostileTakeover &&
		rec.buildings === 0 &&
		ship.credits >= takeoverPrice(state, spaceIndex)
	) {
		state.prompt = { kind: "takeover", playerId: ship.id, spaceIndex };
		log(
			state,
			ship.id,
			"danger",
			`${ship.name} eyes ${owner.name}'s undefended ${space.name} — takeover offer drafted.`,
		);
		return;
	}
	if (ship.credits >= rent) {
		ship.credits -= rent;
		owner.credits += rent;
		log(
			state,
			ship.id,
			"danger",
			`${ship.name} lands on ${space.name} — pays ${rent} ₡ rent to ${owner.name}.`,
		);
	} else {
		state.prompt = { kind: "liquidate", playerId: ship.id, debt: rent, creditorId: rec.ownerId };
		log(
			state,
			ship.id,
			"danger",
			`${ship.name} lands on ${space.name} — owes ${rent} ₡ to ${owner.name} and cannot cover it.`,
		);
	}
}
