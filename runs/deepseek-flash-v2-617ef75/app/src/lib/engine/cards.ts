import { BLACK_HOLE_INDEX, BOARD_SIZE, EARTH_GRANT, EARTH_INDEX, getSpace } from "./board";
import { applyLanding, chargePlayer, isOwnable } from "./economy";
import type {
	CardDeckId,
	CardDecks,
	CardDraw,
	CardIconKey,
	CardId,
	CardMovement,
	CardTone,
	DeckState,
	GameState,
	Player,
} from "./types";

export interface CardDefinition {
	readonly id: CardId;
	readonly deck: CardDeckId;
	readonly title: string;
	readonly text: string;
	readonly flavor: string;
	readonly icon: CardIconKey;
	readonly tone: CardTone;
	readonly effect: CardEffect;
}

export type CardEffect =
	| { readonly kind: "collect"; readonly amount: number }
	| { readonly kind: "fee"; readonly amount: number }
	| { readonly kind: "feePerUpgrade"; readonly amountPer: number }
	| { readonly kind: "feePerHolding"; readonly amountPer: number }
	| { readonly kind: "feePerGalaxy"; readonly amountPer: number }
	| { readonly kind: "grantPerHolding"; readonly amountPer: number }
	| { readonly kind: "advanceTo"; readonly to: number }
	| {
			readonly kind: "teleport";
			readonly to: number;
			readonly grantEarth?: boolean;
	  }
	| { readonly kind: "keepThruster" };

export const ESCAPE_THRUSTER_IDS = [
	"subspace-thrusters-a",
	"subspace-thrusters-b",
] as const satisfies readonly CardId[];

export const COSMIC_CARDS: readonly CardDefinition[] = [
	{
		id: "cosmic-gravity-surge",
		deck: "cosmic-anomaly",
		title: "Gravity Surge",
		text: "The Event Horizon's pull is inescapable. Teleport to the Black Hole (14) and become trapped.",
		flavor: "Spaghettification optional.",
		icon: "black-hole",
		tone: "rose",
		effect: { kind: "teleport", to: BLACK_HOLE_INDEX },
	},
	{
		id: "cosmic-solar-flare",
		deck: "cosmic-anomaly",
		title: "Solar Flare",
		text: "Pay 25 CR for each Outpost or Starbase tier you control.",
		flavor: "Radiation-proofing is a subscription service.",
		icon: "sun",
		tone: "amber",
		effect: { kind: "feePerUpgrade", amountPer: 25 },
	},
	{
		id: "cosmic-hyperjump",
		deck: "cosmic-anomaly",
		title: "Hyperjump",
		text: "Advance clockwise to The Moon (27) and resolve that sector.",
		flavor: "The long way around is suddenly very short.",
		icon: "rocket",
		tone: "violet",
		effect: { kind: "advanceTo", to: 27 },
	},
	{
		id: "cosmic-ion-storm",
		deck: "cosmic-anomaly",
		title: "Ion Storm",
		text: "Pay 60 CR to realign your ship's shields.",
		flavor: "Static everywhere. Especially on the invoice.",
		icon: "cloud-lightning",
		tone: "rose",
		effect: { kind: "fee", amount: 60 },
	},
	{
		id: "cosmic-quantum-rift",
		deck: "cosmic-anomaly",
		title: "Quantum Rift",
		text: "Teleport to Earth (0) and collect the 200 CR Mission Grant.",
		flavor: "Home is where the grant is.",
		icon: "orbit",
		tone: "emerald",
		effect: { kind: "teleport", to: EARTH_INDEX, grantEarth: true },
	},
	{
		id: "cosmic-meteor-shower",
		deck: "cosmic-anomaly",
		title: "Meteor Shower",
		text: "Pay 75 CR for emergency hull repairs.",
		flavor: "Duck. Also, open your wallet.",
		icon: "meteor",
		tone: "rose",
		effect: { kind: "fee", amount: 75 },
	},
	{
		id: "cosmic-plasma-windfall",
		deck: "cosmic-anomaly",
		title: "Plasma Windfall",
		text: "Collect 120 CR from a rich plasma cloud.",
		flavor: "Rare isotopes, common profit.",
		icon: "sparkles",
		tone: "emerald",
		effect: { kind: "collect", amount: 120 },
	},
	{
		id: "cosmic-galaxy-toll",
		deck: "cosmic-anomaly",
		title: "Galactic Toll",
		text: "Pay 30 CR for each Warp Gate (Galaxy) you control.",
		flavor: "Even the wormholes have a maintenance fee.",
		icon: "star",
		tone: "amber",
		effect: { kind: "feePerGalaxy", amountPer: 30 },
	},
	{
		id: "cosmic-hull-breach",
		deck: "cosmic-anomaly",
		title: "Hull Breach",
		text: "Pay 50 CR to seal a micrometeorite breach.",
		flavor: "That was load-bearing paint.",
		icon: "wrench",
		tone: "rose",
		effect: { kind: "fee", amount: 50 },
	},
	{
		id: "cosmic-solar-bounty",
		deck: "cosmic-anomaly",
		title: "Solar Bounty",
		text: "Collect 80 CR in solar energy credits.",
		flavor: "The relay pays for daylight.",
		icon: "sun",
		tone: "emerald",
		effect: { kind: "collect", amount: 80 },
	},
	{
		id: "cosmic-rogue-beacon",
		deck: "cosmic-anomaly",
		title: "Rogue Beacon",
		text: "Teleport to Pluto (22) and resolve that sector.",
		flavor: "Who left the distress signal on?",
		icon: "radar",
		tone: "violet",
		effect: { kind: "teleport", to: 22 },
	},
	{
		id: "cosmic-em-pulse",
		deck: "cosmic-anomaly",
		title: "Electromagnetic Pulse",
		text: "Pay 20 CR for each planet and galaxy you control.",
		flavor: "Every holding needs a reset button.",
		icon: "zap",
		tone: "amber",
		effect: { kind: "feePerHolding", amountPer: 20 },
	},
	{
		id: "cosmic-blackout",
		deck: "cosmic-anomaly",
		title: "Relay Blackout",
		text: "Pay 55 CR to restore your navigation link.",
		flavor: "Have you tried turning the galaxy off and on?",
		icon: "radio",
		tone: "rose",
		effect: { kind: "fee", amount: 55 },
	},
	{
		id: "cosmic-supernova",
		deck: "cosmic-anomaly",
		title: "Supernova Dividend",
		text: "Collect 150 CR from an exploding star's rare isotopes.",
		flavor: "A brief, brilliant payday.",
		icon: "sparkles",
		tone: "emerald",
		effect: { kind: "collect", amount: 150 },
	},
];

export const SUBSPACE_CARDS: readonly CardDefinition[] = [
	{
		id: "subspace-mining-dividend",
		deck: "subspace-transmission",
		title: "Mining Dividend",
		text: "Collect 100 CR from automated asteroid mining.",
		flavor: "The belt pays out on schedule.",
		icon: "coins",
		tone: "emerald",
		effect: { kind: "collect", amount: 100 },
	},
	{
		id: "subspace-thrusters-a",
		deck: "subspace-transmission",
		title: "Escape Thrusters",
		text: "Keep this card. Spend it before rolling to exit the Black Hole free instead of paying fuel.",
		flavor: "Always pack a plan B.",
		icon: "thruster",
		tone: "cyan",
		effect: { kind: "keepThruster" },
	},
	{
		id: "subspace-hull-repair",
		deck: "subspace-transmission",
		title: "Hull Repair",
		text: "Pay 50 CR to patch your hull plating.",
		flavor: "Duct tape is a time-honored spacer tool.",
		icon: "wrench",
		tone: "rose",
		effect: { kind: "fee", amount: 50 },
	},
	{
		id: "subspace-research-grant",
		deck: "subspace-transmission",
		title: "Research Grant",
		text: "Collect 150 CR from the Sol Science Council.",
		flavor: "Funding secured, paperwork filed.",
		icon: "telescope",
		tone: "emerald",
		effect: { kind: "collect", amount: 150 },
	},
	{
		id: "subspace-shipping-manifest",
		deck: "subspace-transmission",
		title: "Shipping Manifest",
		text: "Collect 30 CR for each planet and galaxy you control.",
		flavor: "Logistics is the true space magic.",
		icon: "package",
		tone: "emerald",
		effect: { kind: "grantPerHolding", amountPer: 30 },
	},
	{
		id: "subspace-docking-fees",
		deck: "subspace-transmission",
		title: "Docking Fees",
		text: "Pay 20 CR for each Outpost or Starbase tier you control.",
		flavor: "Every airlock has a meter.",
		icon: "layers",
		tone: "amber",
		effect: { kind: "feePerUpgrade", amountPer: 20 },
	},
	{
		id: "subspace-fuel-subsidy",
		deck: "subspace-transmission",
		title: "Fuel Subsidy",
		text: "Collect 75 CR in relay fuel credits.",
		flavor: "The tank is on the house.",
		icon: "fuel",
		tone: "emerald",
		effect: { kind: "collect", amount: 75 },
	},
	{
		id: "subspace-thrusters-b",
		deck: "subspace-transmission",
		title: "Escape Thrusters",
		text: "Keep this card. Spend it before rolling to exit the Black Hole free instead of paying fuel.",
		flavor: "A second backup is just good manners.",
		icon: "thruster",
		tone: "cyan",
		effect: { kind: "keepThruster" },
	},
	{
		id: "subspace-docking-fee",
		deck: "subspace-transmission",
		title: "Docking Fee",
		text: "Pay 35 CR to clear the orbital toll gate.",
		flavor: "No exact change required.",
		icon: "gauge",
		tone: "amber",
		effect: { kind: "fee", amount: 35 },
	},
	{
		id: "subspace-trade-windfall",
		deck: "subspace-transmission",
		title: "Trade Windfall",
		text: "Collect 90 CR from a favorable cargo sale.",
		flavor: "Sold high, obviously.",
		icon: "coins",
		tone: "emerald",
		effect: { kind: "collect", amount: 90 },
	},
	{
		id: "subspace-salvage-rights",
		deck: "subspace-transmission",
		title: "Salvage Rights",
		text: "Collect 45 CR for each planet and galaxy you control.",
		flavor: "One pilot's wreckage is another's margin.",
		icon: "package",
		tone: "emerald",
		effect: { kind: "grantPerHolding", amountPer: 45 },
	},
	{
		id: "subspace-quantum-bond",
		deck: "subspace-transmission",
		title: "Quantum Bond",
		text: "Collect 120 CR in matured quantum bonds.",
		flavor: "It was always going to be worth 120.",
		icon: "trending-up",
		tone: "emerald",
		effect: { kind: "collect", amount: 120 },
	},
	{
		id: "subspace-relay-levy",
		deck: "subspace-transmission",
		title: "Relay Levy",
		text: "Pay 15 CR for each planet and galaxy you control.",
		flavor: "The relay always gets its cut.",
		icon: "signal",
		tone: "amber",
		effect: { kind: "feePerHolding", amountPer: 15 },
	},
	{
		id: "subspace-relay-beacon",
		deck: "subspace-transmission",
		title: "Subspace Relay",
		text: "Advance clockwise to Earth (0). Passing or landing on Earth collects the 200 CR Mission Grant.",
		flavor: "All roads lead back to Earth.",
		icon: "antenna",
		tone: "cyan",
		effect: { kind: "advanceTo", to: EARTH_INDEX },
	},
];

export const COSMIC_CARD_IDS: readonly CardId[] = COSMIC_CARDS.map((card) => card.id);
export const SUBSPACE_CARD_IDS: readonly CardId[] = SUBSPACE_CARDS.map((card) => card.id);

export const DECK_CARDS: Readonly<Record<CardDeckId, readonly CardDefinition[]>> = {
	"cosmic-anomaly": COSMIC_CARDS,
	"subspace-transmission": SUBSPACE_CARDS,
};

export const DECK_IDS: Readonly<Record<CardDeckId, readonly CardId[]>> = {
	"cosmic-anomaly": COSMIC_CARD_IDS,
	"subspace-transmission": SUBSPACE_CARD_IDS,
};

const CARD_BY_ID: Readonly<Record<CardId, CardDefinition>> = Object.fromEntries(
	[...COSMIC_CARDS, ...SUBSPACE_CARDS].map((card) => [card.id, card]),
) as Record<CardId, CardDefinition>;

export function getCard(id: CardId): CardDefinition {
	const card = CARD_BY_ID[id];
	if (!card) throw new RangeError(`Unknown card id: ${String(id)}`);
	return card;
}

export function isCardId(value: string): value is CardId {
	return value in CARD_BY_ID;
}

/** Fisher–Yates shuffle returning a new array; injectable RNG for deterministic tests. */
export function shuffleDeck<T>(items: readonly T[], rng: () => number = Math.random): T[] {
	const result = [...items];
	for (let index = result.length - 1; index > 0; index--) {
		const roll = rng();
		const normalized = Number.isFinite(roll) ? Math.min(Math.max(roll, 0), 0.999999999) : 0;
		const swapIndex = Math.floor(normalized * (index + 1));
		const current = result[index];
		const other = result[swapIndex];
		if (current !== undefined && other !== undefined) {
			result[index] = other;
			result[swapIndex] = current;
		}
	}
	return result;
}

export function createDecks(rng: () => number = Math.random): CardDecks {
	return {
		"cosmic-anomaly": {
			draw: shuffleDeck(COSMIC_CARD_IDS, rng),
			discard: [],
		},
		"subspace-transmission": {
			draw: shuffleDeck(SUBSPACE_CARD_IDS, rng),
			discard: [],
		},
	};
}

/**
 * Replaces a deck's draw pile with a specific order (used by tests and the
 * deterministic E2E seam). Invalid IDs or cards from the wrong deck are ignored.
 */
export function setDeckOrder(
	decks: CardDecks,
	deckId: CardDeckId,
	cardIds: readonly CardId[],
): CardDecks {
	const allowed = new Set<string>(DECK_IDS[deckId]);
	const draw = cardIds.filter((id) => allowed.has(id));
	return {
		...decks,
		[deckId]: { draw: [...draw], discard: [] },
	};
}

export interface DrawResult {
	readonly decks: CardDecks;
	readonly cardId: CardId;
	readonly reshuffled: boolean;
	readonly deckRemaining: number;
}

/**
 * Draws the top card from a deck. When the draw pile is empty, the discard pile
 * is shuffled into a fresh draw pile (counting as a reshuffle). If both piles
 * are empty the full deck is rebuilt as a safety fallback.
 */
export function drawFromDeck(
	decks: CardDecks,
	deckId: CardDeckId,
	rng: () => number = Math.random,
): DrawResult {
	const current = decks[deckId];
	let draw = current.draw;
	let discard = current.discard;
	let reshuffled = false;

	if (draw.length === 0) {
		if (discard.length > 0) {
			draw = shuffleDeck(discard, rng);
			discard = [];
			reshuffled = true;
		} else {
			draw = shuffleDeck(DECK_IDS[deckId], rng);
			discard = [];
			reshuffled = true;
		}
	}

	const [cardId, ...remaining] = draw;
	if (!cardId) throw new Error(`Deck ${deckId} has no cards available.`);
	const nextDeck: DeckState = { draw: remaining, discard };
	return {
		decks: { ...decks, [deckId]: nextDeck },
		cardId,
		reshuffled,
		deckRemaining: remaining.length,
	};
}

function addToDiscard(
	decks: CardDecks,
	deckId: CardDeckId,
	cardId: CardId,
	kept: boolean,
): CardDecks {
	if (kept) return decks;
	const deck = decks[deckId];
	return {
		...decks,
		[deckId]: { draw: deck.draw, discard: [...deck.discard, cardId] },
	};
}

function replacePlayer(players: readonly Player[], index: number, next: Player): Player[] {
	return players.map((player, i) => (i === index ? next : player));
}

function countHoldings(state: GameState, playerId: number): number {
	let count = 0;
	for (let index = 0; index < state.holdings.length; index++) {
		const holding = state.holdings[index];
		if (holding?.ownerId !== playerId) continue;
		if (isOwnable(getSpace(index))) count += 1;
	}
	return count;
}

function countGalaxies(state: GameState, playerId: number): number {
	let count = 0;
	for (let index = 0; index < state.holdings.length; index++) {
		const holding = state.holdings[index];
		if (holding?.ownerId !== playerId) continue;
		if (getSpace(index).kind === "galaxy") count += 1;
	}
	return count;
}

function countUpgradeTiers(state: GameState, playerId: number): number {
	let count = 0;
	for (let index = 0; index < state.holdings.length; index++) {
		const holding = state.holdings[index];
		if (holding?.ownerId !== playerId) continue;
		const space = getSpace(index);
		if (space.kind === "property") count += holding.upgrades;
	}
	return count;
}

export function hasEscapeThrusters(player: Player): boolean {
	return player.keptCards.some((cardId) =>
		(ESCAPE_THRUSTER_IDS as readonly string[]).includes(cardId),
	);
}

interface FeeApplication {
	readonly state: GameState;
	readonly outcome: string;
}

function applyComputedFee(
	state: GameState,
	playerIndex: number,
	amount: number,
	formula: string,
	zeroMessage: string,
): FeeApplication {
	if (amount <= 0) return { state, outcome: zeroMessage };
	const charged = chargePlayer(state, playerIndex, amount, "fee");
	if (charged.paid) {
		return { state: charged.state, outcome: `${formula}Pay ${amount} CR.` };
	}
	return {
		state: charged.state,
		outcome: `${formula}Owes ${amount} CR — settle the debt next.`,
	};
}

function applyCardEffect(
	state: GameState,
	playerIndex: number,
	cardId: CardId,
	deckId: CardDeckId,
	reshuffled: boolean,
	deckRemaining: number,
): { state: GameState; draw: CardDraw } {
	const card = getCard(cardId);
	const effect = card.effect;
	const actor = state.players[playerIndex];
	if (!actor) throw new RangeError(`No player at index ${playerIndex}.`);

	let nextState = state;
	let outcome = "";
	let kept = false;
	let movement: CardMovement | null = null;

	const updateActor = (patch: Partial<Player>, baseState = nextState) => {
		const current = baseState.players[playerIndex];
		if (!current) return;
		nextState = {
			...baseState,
			players: replacePlayer(baseState.players, playerIndex, { ...current, ...patch }),
		};
	};

	switch (effect.kind) {
		case "keepThruster": {
			kept = true;
			updateActor({ keptCards: [...actor.keptCards, cardId] });
			outcome =
				"Kept Escape Thrusters — spend before rolling to exit the Black Hole free instead of paying fuel.";
			break;
		}
		case "collect": {
			updateActor({ credits: actor.credits + effect.amount });
			outcome = `Collected ${effect.amount} CR.`;
			break;
		}
		case "fee": {
			const charged = chargePlayer(nextState, playerIndex, effect.amount, "fee");
			nextState = charged.state;
			outcome = charged.paid
				? `Paid ${effect.amount} CR.`
				: `Owes ${effect.amount} CR — settle the debt next.`;
			break;
		}
		case "feePerUpgrade": {
			const tiers = countUpgradeTiers(nextState, playerIndex);
			const amount = tiers * effect.amountPer;
			const applied = applyComputedFee(
				nextState,
				playerIndex,
				amount,
				tiers > 0
					? `${tiers} upgrade tier${tiers === 1 ? "" : "s"} × ${effect.amountPer} CR. `
					: "",
				"No Outposts or Starbases — nothing to pay.",
			);
			nextState = applied.state;
			outcome = applied.outcome;
			break;
		}
		case "feePerHolding": {
			const holdings = countHoldings(nextState, playerIndex);
			const amount = holdings * effect.amountPer;
			const applied = applyComputedFee(
				nextState,
				playerIndex,
				amount,
				holdings > 0
					? `${holdings} holding${holdings === 1 ? "" : "s"} × ${effect.amountPer} CR. `
					: "",
				"No holdings — nothing to pay.",
			);
			nextState = applied.state;
			outcome = applied.outcome;
			break;
		}
		case "feePerGalaxy": {
			const galaxies = countGalaxies(nextState, playerIndex);
			const amount = galaxies * effect.amountPer;
			const applied = applyComputedFee(
				nextState,
				playerIndex,
				amount,
				galaxies > 0
					? `${galaxies} Warp Gate${galaxies === 1 ? "" : "s"} × ${effect.amountPer} CR. `
					: "",
				"No Warp Gates — nothing to pay.",
			);
			nextState = applied.state;
			outcome = applied.outcome;
			break;
		}
		case "grantPerHolding": {
			const holdings = countHoldings(nextState, playerIndex);
			const amount = holdings * effect.amountPer;
			if (holdings === 0) {
				outcome = "No holdings — 0 CR collected.";
			} else {
				updateActor({ credits: actor.credits + amount });
				outcome = `${holdings} holding${holdings === 1 ? "" : "s"} × ${effect.amountPer} CR = ${amount} CR collected.`;
			}
			break;
		}
		case "advanceTo":
		case "teleport": {
			const from = actor.position;
			const to = effect.to;
			const path: number[] = [];
			let earthGrant = 0;
			if (effect.kind === "advanceTo") {
				const steps = (((to - from) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
				for (let step = 1; step <= steps; step++) {
					path.push((from + step) % BOARD_SIZE);
				}
				if (steps > 0 && from + steps >= BOARD_SIZE) earthGrant += EARTH_GRANT;
			} else {
				path.push(to);
				if (effect.grantEarth) earthGrant += EARTH_GRANT;
			}

			const destination = getSpace(to);
			const trapped = to === BLACK_HOLE_INDEX;
			const nextActor: Player = {
				...actor,
				position: to,
				credits: actor.credits + earthGrant,
				inBlackHole: trapped,
				blackHoleTurns: 0,
			};
			nextState = {
				...nextState,
				players: replacePlayer(nextState.players, playerIndex, nextActor),
				pending: null,
			};
			movement = {
				from,
				to,
				path,
				mode: effect.kind === "advanceTo" ? "advance" : "teleport",
			};

			const verb = effect.kind === "advanceTo" ? "Advanced to" : "Teleported to";
			outcome = `${verb} ${destination.name} (${to}).`;
			if (earthGrant > 0) outcome += ` Collected the ${earthGrant} CR Mission Grant.`;
			if (trapped) {
				outcome += " Trapped in the Event Horizon.";
			} else if (destination.kind === "property" || destination.kind === "galaxy") {
				const landed = applyLanding(nextState, playerIndex, to);
				nextState = landed.state;
				const rent = landed.rent;
				if (rent) {
					const ownerName = nextState.players[rent.ownerId]?.name ?? "the relay";
					if (rent.skippedMortgaged) {
						outcome += ` ${destination.name} is mortgaged — no rent due.`;
					} else if (rent.paid) {
						outcome += ` Paid ${rent.amount} CR rent to ${ownerName}.`;
					} else {
						outcome += ` Owes ${rent.amount} CR rent to ${ownerName} — settle the debt next.`;
					}
				}
				const pending = nextState.pending;
				if (pending?.kind === "buy") {
					outcome += " Unclaimed sector — purchase decision follows.";
				} else if (pending?.kind === "upgrade") {
					outcome += " Your sector — development decision follows.";
				} else if (pending?.kind === "takeover") {
					outcome += " Hostile takeover available — decision follows.";
				} else if (pending?.kind === "debt" && !rent) {
					outcome += " Debt settlement follows.";
				}
			}
			break;
		}
	}

	const finalActor = nextState.players[playerIndex];
	const creditsDelta = (finalActor?.credits ?? actor.credits) - actor.credits;
	const decks = addToDiscard(nextState.decks, deckId, cardId, kept);
	const serial = nextState.cardCounter + 1;
	const draw: CardDraw = {
		serial,
		playerId: playerIndex,
		deck: deckId,
		cardId,
		outcome,
		creditsDelta,
		kept,
		reshuffled,
		deckRemaining,
		movement,
	};
	return {
		state: {
			...nextState,
			decks,
			cardCounter: serial,
			pendingCard: draw,
		},
		draw,
	};
}

/**
 * Draws one card for the active pilot and applies its effect immediately. The
 * returned `draw` snapshot stays on `state.pendingCard` until `dismissCard` is
 * called so the UI can present the card before any follow-up prompt.
 */
export function applyCardDraw(
	state: GameState,
	playerIndex: number,
	deckId: CardDeckId,
	rng: () => number = Math.random,
): { state: GameState; draw: CardDraw } {
	const drawn = drawFromDeck(state.decks, deckId, rng);
	const withDecks: GameState = { ...state, decks: drawn.decks, pending: null };
	return applyCardEffect(
		withDecks,
		playerIndex,
		drawn.cardId,
		deckId,
		drawn.reshuffled,
		drawn.deckRemaining,
	);
}

export function dismissCard(state: GameState): GameState {
	if (state.pendingCard === null) return state;
	return { ...state, pendingCard: null };
}

/**
 * Spends a held Escape Thrusters card to leave the Black Hole free before
 * rolling. The spent card returns to the Subspace Transmission discard pile.
 */
export function useEscapeThrusters(state: GameState): GameState {
	if (state.winnerId !== null || state.turnPhase !== "roll") return state;
	const playerIndex = state.currentPlayerIndex;
	const player = state.players[playerIndex];
	if (!player || player.bankrupt || !player.inBlackHole) return state;
	const spent = player.keptCards.find((cardId) =>
		(ESCAPE_THRUSTER_IDS as readonly string[]).includes(cardId),
	);
	if (!spent) return state;

	const keptCards = [...player.keptCards];
	const removeAt = keptCards.indexOf(spent);
	if (removeAt >= 0) keptCards.splice(removeAt, 1);

	const nextPlayer: Player = {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		keptCards,
	};
	const subspace = state.decks["subspace-transmission"];
	const decks: CardDecks = {
		...state.decks,
		"subspace-transmission": {
			draw: subspace.draw,
			discard: [...subspace.discard, spent],
		},
	};
	return {
		...state,
		players: replacePlayer(state.players, playerIndex, nextPlayer),
		decks,
		lastMove: null,
	};
}
