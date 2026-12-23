/**
 * The two interstellar card decks — pure, immutable, RNG-injectable.
 *
 * Sits beside game.ts with the same purity contract: no Svelte, no DOM, no
 * globals. Import direction is one-way (game.ts → cards.ts) so the Escape
 * Thruster release paths never reopen the economy↔game cycle this file's
 * siblings document.
 *
 * Milestone 3 rule decisions (documented per docs/ENGINEERING.md §1):
 * - 14 cards per deck (spec range 12–16). Each deck is an independent
 *   draw/discard pair: a draw pops the draw pile; when it empties, the
 *   discard pile is reshuffled back in. No card repeats until both piles
 *   drain (classic Monopoly deck discipline).
 * - Keepable cards (Escape Thrusters) leave the deck and ride with the
 *   player until burned; a burned card lands in its deck's discard pile,
 *   so it re-enters play on the next reshuffle.
 * - Card movement (moveTo) never pays the Earth grant and never chain-warps
 *   or chain-draws: landing on a card space via a card effect simply does
 *   not draw again (the documented no-chain rule — Help copy matches).
 * - Payments the active player cannot cover become a liquidation demand
 *   owed to the bank (null creditor), reusing the M2 debt machinery.
 */
import { spaceAt } from "./board";
import { appendLog, replacePlayer, withCredits } from "./economy";
import type {
	CardDeck,
	CardDef,
	CardId,
	DeckState,
	GameState,
	HeldCardId,
	Player,
	RollOutcome,
} from "./types";

/** Fisher–Yates shuffle over a copy; `rng` is injectable for deterministic tests. */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
	const out = items.slice();
	for (let i = out.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		const swap = out[i];
		out[i] = out[j];
		out[j] = swap;
	}
	return out;
}

/** High-variance events: the Black Hole's whims, stellar weather, and windfalls. */
export const COSMIC_ANOMALY_CARDS: readonly CardDef[] = [
	{
		id: "gravitySurge",
		deck: "cosmicAnomaly",
		title: "Gravity Surge",
		summary: "Flung straight into the Black Hole.",
		icon: "atom",
		effect: { kind: "moveTo", index: 14, trap: true },
	},
	{
		id: "solarFlare",
		deck: "cosmicAnomaly",
		title: "Solar Flare",
		summary: "Pay 25₡ per Outpost you operate.",
		icon: "flame",
		effect: { kind: "payPerUpgrade", amount: 25 },
	},
	{
		id: "hyperjump",
		deck: "cosmicAnomaly",
		title: "Hyperjump",
		summary: "Jump the ring — advance to The Moon.",
		icon: "zap",
		effect: { kind: "moveTo", index: 27 },
	},
	{
		id: "asteroidField",
		deck: "cosmicAnomaly",
		title: "Asteroid Field",
		summary: "Shield repairs after the rock spray.",
		icon: "shield",
		effect: { kind: "credits", amount: -100 },
	},
	{
		id: "darkMatterCache",
		deck: "cosmicAnomaly",
		title: "Dark Matter Cache",
		summary: "Salvage rights to a drifting crate.",
		icon: "gem",
		effect: { kind: "credits", amount: 150 },
	},
	{
		id: "gammaBurst",
		deck: "cosmicAnomaly",
		title: "Gamma Burst",
		summary: "A burst fries the comms array.",
		icon: "radiation",
		effect: { kind: "credits", amount: -60 },
	},
	{
		id: "quasarBeam",
		deck: "cosmicAnomaly",
		title: "Quasar Beam",
		summary: "Detour fuel around the beam.",
		icon: "sun",
		effect: { kind: "credits", amount: -200 },
	},
	{
		id: "solarSail",
		deck: "cosmicAnomaly",
		title: "Solar Sail",
		summary: "Ride the pressure wave home.",
		icon: "sailboat",
		effect: { kind: "credits", amount: 80 },
	},
	{
		id: "nebulaBloom",
		deck: "cosmicAnomaly",
		title: "Nebula Bloom",
		summary: "Harvest the ionized blooms.",
		icon: "sparkles",
		effect: { kind: "credits", amount: 100 },
	},
	{
		id: "micrometeorites",
		deck: "cosmicAnomaly",
		title: "Micrometeorite Swarm",
		summary: "Pitting repairs across the hull.",
		icon: "cloudLightning",
		effect: { kind: "credits", amount: -40 },
	},
	{
		id: "starfall",
		deck: "cosmicAnomaly",
		title: "Starfall",
		summary: "A jewelry strike from a falling star.",
		icon: "star",
		effect: { kind: "credits", amount: 220 },
	},
	{
		id: "gravityWell",
		deck: "cosmicAnomaly",
		title: "Gravity Well",
		summary: "Fighting the well's drag burns fuel.",
		icon: "orbit",
		effect: { kind: "credits", amount: -75 },
	},
	{
		id: "magnetarPulse",
		deck: "cosmicAnomaly",
		title: "Magnetar Pulse",
		summary: "The pulse scrambles the nav computers.",
		icon: "magnet",
		effect: { kind: "credits", amount: -90 },
	},
	{
		id: "eclipse",
		deck: "cosmicAnomaly",
		title: "Eclipse",
		summary: "Sail the shadow current for credit.",
		icon: "moon",
		effect: { kind: "credits", amount: 60 },
	},
];

/** Economy & utility: dividends, fees, and the keepable Escape Thrusters. */
export const SUBSPACE_TRANSMISSION_CARDS: readonly CardDef[] = [
	{
		id: "escapeThrusters",
		deck: "subspaceTransmission",
		title: "Escape Thrusters",
		summary: "Keep: burn to leave the Black Hole without fuel.",
		icon: "rocket",
		effect: { kind: "gainKeepable", held: "escapeThrusters" },
	},
	{
		id: "miningDividend",
		deck: "subspaceTransmission",
		title: "Mining Dividend",
		summary: "The belt pays out.",
		icon: "pickaxe",
		effect: { kind: "credits", amount: 100 },
	},
	{
		id: "hullRepair",
		deck: "subspaceTransmission",
		title: "Hull Repair",
		summary: "Mandatory drydock patch.",
		icon: "wrench",
		effect: { kind: "credits", amount: -50 },
	},
	{
		id: "supplyCache",
		deck: "subspaceTransmission",
		title: "Supply Cache",
		summary: "An abandoned depot, unlocked.",
		icon: "package",
		effect: { kind: "credits", amount: 50 },
	},
	{
		id: "tradeConvoy",
		deck: "subspaceTransmission",
		title: "Trade Convoy",
		summary: "Escort duty pays well.",
		icon: "truck",
		effect: { kind: "credits", amount: 120 },
	},
	{
		id: "deepSpaceSurvey",
		deck: "subspaceTransmission",
		title: "Deep-Space Survey",
		summary: "Star charts sold to the Guild.",
		icon: "telescope",
		effect: { kind: "credits", amount: 75 },
	},
	{
		id: "fuelLevy",
		deck: "subspaceTransmission",
		title: "Fuel Levy",
		summary: "Station tariffs skim the tanks.",
		icon: "fuel",
		effect: { kind: "credits", amount: -40 },
	},
	{
		id: "insurancePayout",
		deck: "subspaceTransmission",
		title: "Insurance Payout",
		summary: "A claim clears.",
		icon: "umbrella",
		effect: { kind: "credits", amount: 90 },
	},
	{
		id: "asteroidClaim",
		deck: "subspaceTransmission",
		title: "Asteroid Claim",
		summary: "A rich seam, staked and strip-mined.",
		icon: "drill",
		effect: { kind: "credits", amount: 110 },
	},
	{
		id: "stationFees",
		deck: "subspaceTransmission",
		title: "Station Fees",
		summary: "Berth, air, and airlock fees.",
		icon: "receipt",
		effect: { kind: "credits", amount: -65 },
	},
	{
		id: "relayBonus",
		deck: "subspaceTransmission",
		title: "Relay Bonus",
		summary: "Your beacon earned transmission fees.",
		icon: "radioTower",
		effect: { kind: "credits", amount: 45 },
	},
	{
		id: "cosmicTariff",
		deck: "subspaceTransmission",
		title: "Cosmic Tariff",
		summary: "Customs drones collect the toll.",
		icon: "landmark",
		effect: { kind: "credits", amount: -30 },
	},
	{
		id: "salvageRights",
		deck: "subspaceTransmission",
		title: "Salvage Rights",
		summary: "A hulk towed in legal.",
		icon: "anchor",
		effect: { kind: "credits", amount: 60 },
	},
	{
		id: "courierRun",
		deck: "subspaceTransmission",
		title: "Courier Run",
		summary: "Priority delivery across the ring.",
		icon: "bird",
		effect: { kind: "credits", amount: 85 },
	},
];

/** Every card, indexed by id (the registry both decks draw from). */
export const CARDS_BY_ID: Readonly<Record<CardId, CardDef>> = Object.freeze(
	Object.fromEntries(
		[...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].map((card) => [card.id, card]),
	),
);

/** Looks up a card definition; throws on an unknown id (engine invariant). */
export function cardById(id: CardId): CardDef {
	const card = CARDS_BY_ID[id];
	if (!card) throw new Error(`Unknown card: ${id}`);
	return card;
}

/** Deck display names (dialogs, Help, logs). */
export const DECK_LABELS: Readonly<Record<CardDeck, string>> = {
	cosmicAnomaly: "Cosmic Anomaly",
	subspaceTransmission: "Subspace Transmission",
};

/** A fresh shuffled deck from a card list. */
export function freshDeck(cards: readonly CardDef[], rng?: () => number): DeckState {
	return {
		drawPile: shuffle(
			cards.map((card) => card.id),
			rng,
		),
		discardPile: [],
	};
}

/** Both decks, freshly shuffled and independent. */
export function freshDecks(rng?: () => number): Record<CardDeck, DeckState> {
	return {
		cosmicAnomaly: freshDeck(COSMIC_ANOMALY_CARDS, rng),
		subspaceTransmission: freshDeck(SUBSPACE_TRANSMISSION_CARDS, rng),
	};
}

/** The active player (local copy — this module never imports game.ts). */
function active(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

/** Total Outposts the player operates (a Starbase counts as its 3 Outposts). */
function outpostCount(state: GameState, playerId: number): number {
	let total = 0;
	for (const key of Object.keys(state.owners).map(Number)) {
		if (state.owners[key] !== playerId) continue;
		const space = spaceAt(key);
		if (space.kind !== "property") continue;
		total += Math.min(state.upgrades[key] ?? 0, 3);
	}
	return total;
}

/** True when the player holds at least one Escape Thrusters card. */
export function hasEscapeThrusters(player: Player): boolean {
	return player.heldCards.includes("escapeThrusters");
}

/**
 * Burns the active player's Escape Thrusters card: it leaves `heldCards`
 * and joins the Subspace Transmission discard pile (re-entering play on the
 * next reshuffle). Callers log the escape itself.
 */
export function consumeEscapeThruster(state: GameState): GameState {
	const player = active(state);
	if (!hasEscapeThrusters(player)) throw new Error("No Escape Thrusters to burn.");
	const held = player.heldCards.filter((card) => card !== ("escapeThrusters" as HeldCardId));
	const without = replacePlayer(state, state.currentPlayerIndex, { ...player, heldCards: held });
	const deck = without.decks.subspaceTransmission;
	return {
		...without,
		decks: {
			...without.decks,
			subspaceTransmission: {
				drawPile: deck.drawPile,
				discardPile: [...deck.discardPile, "escapeThrusters"],
			},
		},
	};
}

/** Extends the roll outcome after a card effect settles. */
function withCardOutcome(
	state: GameState,
	drawn: RollOutcome["drawn"],
	cardFrom: number,
	cardTo: number | null,
	cardTrap: boolean,
	cardGrant: number,
): GameState {
	const outcome = state.lastRoll;
	if (outcome === null || drawn === null) return state;
	return {
		...state,
		lastRoll: { ...outcome, drawn, cardFrom, cardTo, cardTrap, cardGrant },
	};
}

/**
 * Draws one card from `deck` for the active player and applies it purely:
 * pops the draw pile (reshuffling the discard when empty), resolves the
 * effect (credits, per-Outpost payments, movement/trap, keepable gains),
 * routes unpayable debts into liquidation, records the draw on `lastRoll`,
 * and logs everything. Keepable cards ride with the player instead of
 * entering the discard pile.
 */
export function drawCard(state: GameState, deck: CardDeck, rng?: () => number): GameState {
	const player = active(state);
	const piles = state.decks[deck];
	let drawPile = piles.drawPile.slice();
	let discardPile = piles.discardPile.slice();
	let next = state;

	if (drawPile.length === 0) {
		if (discardPile.length === 0) {
			throw new Error(`${DECK_LABELS[deck]} deck is exhausted — every card is held in play.`);
		}
		drawPile = shuffle(discardPile, rng);
		discardPile = [];
		next = appendLog(
			{ ...next, decks: { ...next.decks, [deck]: { drawPile, discardPile } } },
			null,
			`The ${DECK_LABELS[deck]} deck is reshuffled.`,
		);
	}

	const cardId = drawPile.shift() as CardId;
	const card = cardById(cardId);
	const cardFrom = player.position;
	next = {
		...next,
		decks: { ...next.decks, [deck]: { drawPile, discardPile: discardPile.slice() } },
	};

	const effect = card.effect;
	switch (effect.kind) {
		case "credits": {
			if (effect.amount >= 0) {
				next = withCredits(next, player.id, effect.amount);
				next = withCardOutcome(
					next,
					{ deck, cardId, playerId: player.id },
					cardFrom,
					null,
					false,
					effect.amount,
				);
			} else {
				const owed = -effect.amount;
				if (player.credits >= owed) {
					next = withCredits(next, player.id, -owed);
					next = withCardOutcome(
						next,
						{ deck, cardId, playerId: player.id },
						cardFrom,
						null,
						false,
						0,
					);
				} else {
					next = {
						...next,
						liquidation: { owed, creditorId: null, source: "card" },
					};
					next = withCardOutcome(
						next,
						{ deck, cardId, playerId: player.id },
						cardFrom,
						null,
						false,
						0,
					);
				}
			}
			break;
		}
		case "payPerUpgrade": {
			const outposts = outpostCount(next, player.id);
			const cost = effect.amount * outposts;
			if (cost === 0) {
				next = withCardOutcome(
					next,
					{ deck, cardId, playerId: player.id },
					cardFrom,
					null,
					false,
					0,
				);
				break;
			}
			if (player.credits >= cost) {
				next = withCredits(next, player.id, -cost);
			} else {
				next = { ...next, liquidation: { owed: cost, creditorId: null, source: "card" } };
			}
			next = withCardOutcome(next, { deck, cardId, playerId: player.id }, cardFrom, null, false, 0);
			break;
		}
		case "moveTo": {
			const trapped = effect.trap === true;
			const moved: Player = {
				...player,
				position: effect.index,
				inBlackHole: trapped,
				blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
			};
			next = replacePlayer(next, next.currentPlayerIndex, moved);
			next = withCardOutcome(
				next,
				{ deck, cardId, playerId: player.id },
				cardFrom,
				effect.index,
				trapped,
				0,
			);
			// A trapping card owns the trapped flag too — the view styles the
			// token from the roll outcome, not from player state directly.
			if (trapped && next.lastRoll !== null) {
				next = { ...next, lastRoll: { ...next.lastRoll, trapped: true } };
			}
			break;
		}
		case "gainKeepable": {
			const held: Player = {
				...player,
				heldCards: [...player.heldCards, effect.held],
			};
			next = replacePlayer(next, next.currentPlayerIndex, held);
			next = withCardOutcome(next, { deck, cardId, playerId: player.id }, cardFrom, null, false, 0);
			// Keepable cards skip the discard pile until burned.
			break;
		}
	}

	// Non-keepable cards land in the discard pile (keepables already rode with
	// the player; moveTo/credit cases recorded above keep the pile current).
	if (effect.kind !== "gainKeepable") {
		const updated = next.decks[deck];
		next = {
			...next,
			decks: {
				...next.decks,
				[deck]: { drawPile: updated.drawPile, discardPile: [...updated.discardPile, cardId] },
			},
		};
	}

	const effectText = describeEffect(card, next, player.id);
	return appendLog(next, player.id, `${player.name} drew ${card.title} — ${effectText}`);
}

/** Human-readable effect outcome for the log (post-state aware). */
function describeEffect(card: CardDef, state: GameState, playerId: number): string {
	const effect = card.effect;
	switch (effect.kind) {
		case "credits":
			return effect.amount >= 0 ? `+${effect.amount}₡.` : `−${-effect.amount}₡.`;
		case "payPerUpgrade": {
			const outposts = outpostCount(state, playerId);
			return outposts === 0
				? "no Outposts — nothing due."
				: `pay ${effect.amount * outposts}₡ across ${outposts} Outpost${outposts > 1 ? "s" : ""}.`;
		}
		case "moveTo":
			return effect.trap ? "flung into the Black Hole!" : `moved to ${spaceAt(effect.index).name}.`;
		case "gainKeepable":
			return "kept for a rainy Event Horizon.";
	}
}
