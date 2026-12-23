/**
 * Reactive Svelte 5 wrapper around the pure engine.
 *
 * The engine stays pure and synchronous: every action applies an engine
 * transition, then records view-layer metadata (movement path for animation,
 * status messages). Tokens animate toward already-settled state.
 *
 * Turn phases (M2):
 * - "awaitingRoll"     the active pilot may roll (and burn fuel while trapped)
 * - "resolving"        a dialog owns the turn: Card, Buy/Pass, Takeover,
 *                      Upgrade, Liquidation
 * - "awaitingEndTurn"  the landing settled; End Turn hands the clock over
 *
 * Milestone 4 additions: every transition autosaves a versioned envelope
 * (Resume/Discard on the Setup screen — never an auto-restore), the Property
 * Inspector reads the store without ever touching the turn, and settled rolls
 * drive synthesized SFX (the mute preference persists independently).
 *
 * Landing decisions are derived ONCE per roll into `pendingDecision` and
 * consumed by the dialog actions — a re-render can never re-prompt after a
 * Pass or a resolved build. Card draws (M3) present once via `pendingCard`;
 * dismissing the card dialog runs the landing settlement at the FINAL
 * position, so movement/trap cards settle exactly like a dice landing.
 */
import { playSfx } from "$lib/audio/sfx";
import { passToAuction } from "$lib/engine/auction";
import { BOARD } from "$lib/engine/board";
import { DECK_LABELS, hasEscapeThrusters } from "$lib/engine/cards";
import {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	type LandingDecision,
	mortgageProperty,
	passProperty,
	payRent,
	resolveLanding,
	sellUpgrade,
	skipUpgrade,
	type UpgradeTier,
} from "$lib/engine/economy";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_MAX_TURNS,
	createGame,
	EARTH_GRANT,
	endTurn,
	payFuelAndRelease,
	rollDiceAndMove,
} from "$lib/engine/game";
import type {
	DiceRoll,
	DrawnCard,
	GameConfig,
	GameState,
	Player,
	PlayerCount,
	RollOutcome,
} from "$lib/engine/types";
import { aiController } from "$lib/stores/ai-controller.svelte";
import { createDebugSeam } from "$lib/stores/debug-state";
import { createNegotiation } from "$lib/stores/negotiation.svelte";
import {
	clearSave,
	loadSave,
	persistSave,
	SAVE_VERSION,
	type SaveEnvelope,
} from "$lib/stores/persistence";
import { clearSfx, rollSfx } from "$lib/stores/turn-sfx";

export type Screen = "setup" | "board";
export type TurnPhase = "awaitingRoll" | "resolving" | "awaitingEndTurn";

/** Which dialog (if any) currently owns the turn. View-layer state only. */
export type DialogKind = "buy" | "upgrade" | "liquidation" | "victory" | "card" | "takeover";

/** Hotseat turn-handoff banner payload (view layer). */
export interface HandoffInfo {
	/** Monotonic id so the banner can re-animate on every handoff. */
	id: number;
	playerId: number;
	name: string;
	color: string;
	icon: string;
	/** True when an AI Pilot flies this seat (M6 banner chip). */
	ai: boolean;
}

/** View-layer record of one settled move, used to animate the token. */
export interface MovementEvent {
	/** Monotonic id so the view can react to repeated moves. */
	id: number;
	playerId: number;
	/** Ring index the ship moved from (settled). */
	from: number;
	/** Ring indices stepped through, excluding `from`, including the landing tile. */
	path: readonly number[];
	/** Set when the landing tile warped the ship: [landedOn, warpedTo]. */
	warp: readonly [number, number] | null;
	/** Set when a card effect moved the ship: [cardFrom, cardTo]. */
	cardJump: readonly [number, number] | null;
	/** Credits gained from the Earth grant during the dice walk (cards excluded). */
	grant: number;
	/** True when the ship ended the move trapped in the Black Hole. */
	trapped: boolean;
}

function spaceName(index: number): string {
	return BOARD[index].name;
}

function createGameStore() {
	let screen = $state<Screen>("setup");
	let game = $state<GameState | null>(null);
	let phase = $state<TurnPhase>("awaitingRoll");
	let message = $state("Select a crew and launch the mission.");
	let movement = $state<MovementEvent | null>(null);
	// The current roll's landing decision, consumed once by the view (never
	// re-derived, so Pass/resolve can never re-open a dialog).
	let pendingDecision = $state<LandingDecision | null>(null);
	// The card drawn this roll, presented once (M3); dismissing runs the
	// landing settlement at the final position.
	let pendingCard = $state<DrawnCard | null>(null);
	// Hotseat handoff banner payload (view layer; non-blocking).
	let handoff = $state<HandoffInfo | null>(null);
	// Help overlay (reachable from Setup and the board HUD without breaking a turn).
	let helpOpen = $state(false);
	// M7: which trade overlay is open — "compose" (the active human proposes)
	// or "review" (answer a pending offer). Non-persisted view state.
	let tradeDialog = $state<null | "compose" | "review">(null);
	// Phase to resume when an open liquidation demand is fully settled.
	let resumePhase = $state<TurnPhase>("awaitingRoll");
	// In-progress match recovered from localStorage at boot (M4): the Setup
	// screen offers Resume/New Game only while this is non-null — it never
	// auto-restores before the player chooses.
	let resumeCandidate = $state<SaveEnvelope | null>(initialResume());
	// Ring index of the open Property Inspector, or null (view-only; never saved).
	let inspected = $state<number | null>(null);
	// Non-reactive internals (never read during render).
	let injectedRoll: DiceRoll | null = null;
	let movementId = 0;
	let handoffId = 0;

	function lastLogText(state: GameState): string {
		return state.log[state.log.length - 1]?.text ?? "";
	}

	/** Builds a fresh handoff banner payload for the given pilot. */
	function handoffFor(player: Player): HandoffInfo {
		handoffId += 1;
		return {
			id: handoffId,
			playerId: player.id,
			name: player.name,
			color: player.color,
			icon: player.icon,
			ai: player.controller === "ai",
		};
	}

	/** Boot-time save recovery: null outside the browser or for bad saves. */
	function initialResume(): SaveEnvelope | null {
		if (typeof window === "undefined") return null;
		return loadSave();
	}

	/** Writes the full resume envelope (called by the page-level autosave effect). */
	function persistNow(): void {
		const current = game;
		if (current === null) return;
		persistSave({
			v: SAVE_VERSION,
			savedAt: Date.now(),
			game: current,
			phase,
			resumePhase,
			pendingDecision,
			pendingCard,
			pendingTrade: negotiation.pendingTrade,
			message,
		});
	}

	/** Restores a saved match exactly — including any dialog that was open. */
	function resumeGame(): void {
		const save = resumeCandidate;
		if (save === null) return;
		// A stale AI beat from a previous session must never fire into this match.
		aiController.stop();
		game = save.game;
		phase = save.phase;
		resumePhase = save.resumePhase;
		pendingDecision = save.pendingDecision;
		pendingCard = save.pendingCard;
		// M7: restore the pending offer (the pitch memo resets — session state).
		negotiation.restorePending(save.pendingTrade);
		message = save.message;
		movement = null;
		helpOpen = false;
		tradeDialog = null;
		inspected = null;
		handoff = handoffFor(save.game.players[save.game.currentPlayerIndex]);
		resumeCandidate = null;
		screen = "board";
	}

	/** The player chose a fresh start: the save key is discarded immediately. */
	function discardResume(): void {
		clearSave();
		resumeCandidate = null;
	}

	/** Opens (or re-clicks to close) the Property Inspector for a ring index. */
	function inspectTile(index: number): void {
		inspected = inspected === index ? null : index;
		if (inspected !== null) playSfx("click");
	}

	function closeInspector(): void {
		inspected = null;
	}

	function startMatch(setup: GameConfig | PlayerCount): void {
		// Cancel any in-flight AI beat from a previous match (leak-free restart).
		aiController.stop();
		game = createGame(setup);
		phase = "awaitingRoll";
		movement = null;
		pendingDecision = null;
		pendingCard = null;
		negotiation.clearPending();
		helpOpen = false;
		tradeDialog = null;
		inspected = null;
		resumeCandidate = null;
		clearSfx();
		const first = game.players[0];
		handoff = handoffFor(first);
		message = `${first.name} is on the clock. Roll the dice.`;
		screen = "board";
	}

	function resetToSetup(): void {
		// New Game / victory dismissal cancels any pending AI beat first.
		aiController.stop();
		screen = "setup";
		game = null;
		phase = "awaitingRoll";
		movement = null;
		pendingDecision = null;
		pendingCard = null;
		negotiation.clearPending();
		handoff = null;
		helpOpen = false;
		tradeDialog = null;
		injectedRoll = null;
		inspected = null;
		resumeCandidate = null;
		clearSfx();
		// A finished (or abandoned) match has nothing to resume — drop the key.
		clearSave();
		message = "Select a crew and launch the mission.";
	}

	/** Queues the dice for the next roll (view-layer E2E/test seam). */
	function setInjectedRoll(roll: DiceRoll | null): void {
		injectedRoll = roll;
	}

	// M7: the deterministic E2E staging hooks live in debug-state.ts (pure
	// GameState transformers); the seam is wired over this store's `game` slot.
	const debugSeam = createDebugSeam({
		getGame: () => game,
		setGame: (next) => {
			game = next;
		},
	});

	// M7: the Orbital Auction + Direct Asset Trading dispatch lives in
	// negotiation.svelte.ts (same injected-accessor pattern); it owns the
	// pending offer + pitch memo and drives game/phase/message through here.
	const negotiation = createNegotiation({
		getGame: () => game,
		setGame: (next) => {
			game = next;
		},
		setPhase: (next) => {
			phase = next;
		},
		setMessage: (text) => {
			message = text;
		},
		lastLogText,
	});

	function roll(): void {
		const current = game;
		if (!current || phase !== "awaitingRoll") return;
		const player = current.players[current.currentPlayerIndex];
		const rollToUse = injectedRoll;
		injectedRoll = null;

		const moved = rollDiceAndMove(current, rollToUse ?? undefined);
		const outcome = moved.lastRoll;
		if (!outcome) return; // engine always records a roll outcome
		game = moved;
		inspected = null;
		rollSfx(outcome);

		// Movement event from the engine's settled roll facts: the dice walk,
		// any wormhole warp, and any card jump are separate legs; the grant is
		// dice-only so card credits never pollute the copy.
		movementId += 1;
		movement = {
			id: movementId,
			playerId: player.id,
			from: outcome.from,
			path: outcome.path,
			warp: outcome.warpedTo !== null ? [outcome.landed, outcome.warpedTo] : null,
			cardJump:
				outcome.cardTo !== null && outcome.cardFrom !== null
					? [outcome.cardFrom, outcome.cardTo]
					: null,
			grant: outcome.grant,
			trapped: outcome.trapped,
		};

		// A card draw owns the turn until dismissed; the landing then settles
		// at the FINAL position (movement/trap cards included).
		if (outcome.drawn !== null) {
			pendingCard = outcome.drawn;
			phase = "resolving";
			message = `${player.name} draws from the ${DECK_LABELS[outcome.drawn.deck]} deck…`;
			return;
		}
		settleLanding(outcome);
	}

	/**
	 * Settles the landing once no card dialog remains: a card payment (or any
	 * other open debt) takes precedence; then rent pays automatically; then
	 * Buy/Upgrade/Takeover dialogs own the turn; otherwise the turn is ready
	 * to end. Called by roll() and by dismissCard().
	 */
	function settleLanding(outcome: RollOutcome): void {
		const current = game;
		if (!current) return;
		if (current.liquidation !== null) {
			phase = "resolving";
			resumePhase = "awaitingEndTurn";
			message = lastLogText(current);
			return;
		}
		const decision = resolveLanding(current);
		const next = decision.kind === "rent" ? payRent(current) : current;
		game = next;
		if (next.liquidation !== null) {
			phase = "resolving";
			resumePhase = "awaitingEndTurn";
			message = lastLogText(next);
			return;
		}
		if (decision.kind === "buy" || decision.kind === "upgrade" || decision.kind === "takeover") {
			pendingDecision = decision;
			phase = "resolving";
			message =
				decision.kind === "buy"
					? `${spaceName(decision.index)} is unclaimed — claim it for ${decision.price}₡?`
					: decision.kind === "takeover"
						? `${spaceName(decision.index)} is held by ${next.players[decision.owner].name} — seize it for ${decision.price}₡?`
						: `Your ${spaceName(decision.index)} can be upgraded.`;
			return;
		}
		pendingDecision = null;
		phase = "awaitingEndTurn";
		const after = next.players[next.currentPlayerIndex];
		// A paid rent speaks through its own log line; everything else uses the
		// rich roll copy (warps, grants, traps, card jumps).
		message =
			decision.kind === "rent"
				? lastLogText(next)
				: rollCopy(after.name, outcome.dice, after, outcome);
	}

	/** Rich status copy for a settled roll (M1 wording, kept stable for tests). */
	function rollCopy(name: string, dice: DiceRoll, after: Player, outcome: RollOutcome): string {
		const total = dice[0] + dice[1];
		const rollText = `${name} rolled ${dice[0]} + ${dice[1]} = ${total}.`;
		if (outcome.warpedTo !== null) {
			return `${rollText} Warped ${spaceName(outcome.landed)} → ${spaceName(outcome.warpedTo)}!`;
		}
		if (outcome.trapped) {
			const held = after.position === outcome.landed && !outcome.cardTrap;
			if (held) {
				return `${rollText} Dragged by the Event Horizon… (${after.blackHoleTurns}/${BLACK_HOLE_MAX_TURNS})`;
			}
			return `${rollText} Caught in the Black Hole! Roll doubles or pay ${BLACK_HOLE_FUEL_COST}₡ fuel.`;
		}
		const grantNote = outcome.grant >= EARTH_GRANT ? ` Mission Grant +${EARTH_GRANT}₡.` : "";
		const cardNote =
			outcome.cardTo !== null ? ` The card hurled you to ${spaceName(outcome.cardTo)}!` : "";
		return `${rollText} Landed on ${spaceName(after.position)}.${grantNote}${cardNote}`;
	}

	/** Finishes the card presentation, then settles the landing once. */
	function dismissCard(): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingCard === null) return;
		pendingCard = null;
		const outcome = current.lastRoll;
		if (outcome === null) {
			phase = "awaitingEndTurn";
			return;
		}
		settleLanding(outcome);
	}

	function finishTurn(): void {
		const current = game;
		if (!current || phase !== "awaitingEndTurn" || current.winner !== null) return;
		const ended = endTurn(current);
		// M7: the turn limit can end the match with an offer outstanding —
		// void it, but keep the settle copy as the status message.
		const settleMessage = lastLogText(ended);
		game = negotiation.voidPendingTrade(ended);
		phase = "awaitingRoll";
		movement = null;
		if (game.winner !== null) {
			// Turn Limit ended the match mid-handoff — the victory modal owns it.
			message = settleMessage;
			return;
		}
		const next = game.players[game.currentPlayerIndex];
		handoff = handoffFor(next);
		message = next.inBlackHole
			? `${next.name} is stuck in the Event Horizon.`
			: `${next.name}, you're up.`;
	}

	/** Pays fuel to escape the Black Hole early (button only shown while trapped). */
	function payFuel(): void {
		const current = game;
		if (!current || phase === "resolving" || current.winner !== null) return;
		const player = current.players[current.currentPlayerIndex];
		if (!player.inBlackHole || current.liquidation !== null) return;
		const next = payFuelAndRelease(current);
		game = next;
		if (next.liquidation !== null) {
			resumePhase = phase;
			phase = "resolving";
		}
		message = lastLogText(next);
	}

	/** Claims the pending unowned landing (Buy dialog). */
	function buy(): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingDecision?.kind !== "buy") return;
		game = buyProperty(current, pendingDecision.index);
		pendingDecision = null;
		phase = "awaitingEndTurn";
		message = lastLogText(game);
		playSfx("credits");
	}

	/** Declines the pending unowned landing — M7: routes to the Orbital Auction. */
	function pass(): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingDecision?.kind !== "buy") return;
		const space = BOARD[pendingDecision.index];
		// M7: a pass on an unclaimed Planet/Galaxy opens the gavel instead of
		// leaving the space idle; the auction owns the table until it settles.
		game =
			space.kind === "property" || space.kind === "galaxy"
				? passToAuction(current, pendingDecision.index)
				: passProperty(current, pendingDecision.index);
		pendingDecision = null;
		if (game.auction !== null) {
			// The gavel owns the turn; the phase flips to awaitingEndTurn only
			// once the auction settles (afterAuctionBeat).
			phase = "resolving";
			message = lastLogText(game);
			playSfx("gavel");
			return;
		}
		phase = "awaitingEndTurn";
		message = lastLogText(game);
	}

	/** Builds one upgrade tier on the pending own-property landing. */
	function build(tier: UpgradeTier): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingDecision?.kind !== "upgrade") return;
		game = buildUpgrade(current, pendingDecision.index, tier);
		pendingDecision = null;
		phase = "awaitingEndTurn";
		message = lastLogText(game);
		playSfx("outpost");
	}

	/** Declines the pending upgrade prompt. */
	function declineUpgrade(): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingDecision?.kind !== "upgrade") return;
		game = skipUpgrade(current, pendingDecision.index);
		pendingDecision = null;
		phase = "awaitingEndTurn";
		message = lastLogText(game);
	}

	/** Hostile Takeover: pays 2× base to the owner and flips ownership. */
	function acceptTakeoverAction(): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingDecision?.kind !== "takeover") return;
		game = acceptTakeover(current, pendingDecision.index);
		pendingDecision = null;
		phase = "awaitingEndTurn";
		message = lastLogText(game);
	}

	/** Hostile Takeover declined: fall back to paying the rent (M2 machinery). */
	function declineTakeover(): void {
		const current = game;
		if (!current || phase !== "resolving" || pendingDecision?.kind !== "takeover") return;
		pendingDecision = null;
		game = payRent(current);
		if (game.liquidation !== null) {
			phase = "resolving";
			resumePhase = "awaitingEndTurn";
			message = lastLogText(game);
			return;
		}
		phase = "awaitingEndTurn";
		message = lastLogText(game);
	}

	/** Help overlay (Setup screen + board HUD; never disrupts the turn). */
	function openHelp(): void {
		helpOpen = true;
	}

	function closeHelp(): void {
		helpOpen = false;
	}

	/** M7: opens the trade composer (the active human pilot proposes). */
	function openTradeCompose(): void {
		tradeDialog = "compose";
	}

	/** M7: opens the trade review (answer a pending offer). */
	function openTradeReview(): void {
		tradeDialog = "review";
	}

	function closeTradeDialog(): void {
		tradeDialog = null;
	}

	/** Returns to the resumed phase once an open demand is fully settled. */
	function settleCheck(): void {
		if (game && game.liquidation === null && phase === "resolving" && pendingDecision === null) {
			phase = resumePhase;
		}
	}

	/** Liquidation: sells one upgrade tier; proceeds pay the debt first. */
	function sellUpgradeAt(index: number): void {
		const current = game;
		if (!current || current.liquidation === null) return;
		game = sellUpgrade(current, index);
		settleCheck();
		message = lastLogText(game);
	}

	/** Liquidation: mortgages a property; proceeds pay the debt first. */
	function mortgageAt(index: number): void {
		const current = game;
		if (!current || current.liquidation === null) return;
		game = mortgageProperty(current, index);
		settleCheck();
		message = lastLogText(game);
	}

	/** The debtor gives up: eliminated, credits transfer, victory is checked. */
	function declareBankruptcyAction(): void {
		const current = game;
		if (!current || current.liquidation === null) return;
		const eliminated = current.players[current.currentPlayerIndex];
		const bankrupt = declareBankruptcy(current);
		// M7: an eliminated party voids any pending offer (logged) — capture the
		// settle copy first so the victory message stays honest.
		const settleMessage = lastLogText(bankrupt);
		let next = negotiation.voidPendingTrade(bankrupt);
		game = next;
		pendingDecision = null;
		if (next.winner !== null) {
			// Victory modal; controls stay hidden behind the winner check.
			phase = "resolving";
			message = settleMessage;
			return;
		}
		// Eliminated pilots are skipped cleanly — hand the clock to the next pilot.
		movement = null;
		next = endTurn(next);
		game = next;
		phase = "awaitingRoll";
		const upcoming = next.players[next.currentPlayerIndex];
		if (next.winner === null) {
			handoff = handoffFor(upcoming);
		}
		message = `${eliminated.name} is out — ${upcoming.name}, you're up.`;
	}

	return {
		get screen() {
			return screen;
		},
		get game() {
			return game;
		},
		get phase() {
			return phase;
		},
		get message() {
			return message;
		},
		get movement() {
			return movement;
		},
		get buyDecision(): Extract<LandingDecision, { kind: "buy" }> | null {
			const decision = pendingDecision;
			return decision !== null && decision.kind === "buy" ? decision : null;
		},
		get upgradeDecision(): Extract<LandingDecision, { kind: "upgrade" }> | null {
			const decision = pendingDecision;
			return decision !== null && decision.kind === "upgrade" ? decision : null;
		},
		get takeoverDecision(): Extract<LandingDecision, { kind: "takeover" }> | null {
			const decision = pendingDecision;
			return decision !== null && decision.kind === "takeover" ? decision : null;
		},
		/** The card drawn this roll, or null (CardDialog reads this once). */
		get pendingCard() {
			return pendingCard;
		},
		/**
		 * The raw pending landing decision (M6): the AI turn controller feeds
		 * this + pendingCard into the pure engine's decision context.
		 */
		get decision() {
			return pendingDecision;
		},
		/** True when the active pilot holds an Escape Thrusters card. */
		get thrustersHeld(): boolean {
			const current = game;
			if (current === null) return false;
			return hasEscapeThrusters(current.players[current.currentPlayerIndex]);
		},
		/** Latest turn-handoff payload for the banner (view layer). */
		get handoff() {
			return handoff;
		},
		/** Help overlay visibility (Setup + board HUD entry points). */
		get helpOpen() {
			return helpOpen;
		},
		get liquidation() {
			return game?.liquidation ?? null;
		},
		get winner() {
			return game?.winner ?? null;
		},
		/** The dialog currently owning the turn, or null (test seam reads this). */
		get dialog(): DialogKind | null {
			const current = game;
			if (current === null) return null;
			if (current.winner !== null) return "victory";
			// Card presentation precedes debt/landing dialogs: the player must
			// see what was drawn before the consequences settle.
			if (pendingCard !== null) return "card";
			if (current.liquidation !== null) return "liquidation";
			const decision = pendingDecision;
			if (decision?.kind === "buy") return "buy";
			if (decision?.kind === "upgrade") return "upgrade";
			if (decision?.kind === "takeover") return "takeover";
			return null;
		},
		/** In-progress save recovered at boot (Setup resume prompt), or null. */
		get resumeCandidate() {
			return resumeCandidate;
		},
		/** Ring index of the open Property Inspector, or null. */
		get inspectedIndex() {
			return inspected;
		},
		/** M7: the live Orbital Auction, or null (drives the AuctionDialog). */
		get auction() {
			return game?.auction ?? null;
		},
		/** M7: the pending trade offer (save-envelope state), or null. */
		get pendingTrade() {
			return negotiation.pendingTrade;
		},
		/** M7: recipients the ACTIVE pilot has already proposed to (AI memo). */
		get proposedTo(): readonly number[] {
			const current = game;
			if (current === null) return [];
			return negotiation.getProposedTo(current.players[current.currentPlayerIndex].id);
		},
		/** M7: which trade overlay is open (compose/review), or null. */
		get tradeDialog() {
			return tradeDialog;
		},
		startMatch,
		resetToSetup,
		resumeGame,
		discardResume,
		persistNow,
		inspectTile,
		closeInspector,
		setInjectedRoll,
		...debugSeam,
		bidInAuction: negotiation.bidInAuction,
		dropFromAuction: negotiation.dropFromAuction,
		proposeTrade: negotiation.proposeTrade,
		respondToTrade: negotiation.respondToTrade,
		withdrawTrade: negotiation.withdrawTrade,
		roll,
		finishTurn,
		payFuel,
		buy,
		pass,
		build,
		declineUpgrade,
		dismissCard,
		acceptTakeover: acceptTakeoverAction,
		declineTakeover,
		openHelp,
		closeHelp,
		openTradeCompose,
		openTradeReview,
		closeTradeDialog,
		sellUpgradeAt,
		mortgageAt,
		declareBankruptcy: declareBankruptcyAction,
	};
}

export const gameStore = createGameStore();
