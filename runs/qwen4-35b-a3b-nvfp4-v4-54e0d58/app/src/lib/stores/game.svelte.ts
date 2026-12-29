import { spaceAt } from "$lib/engine/board";
import { ESCAPE_THRUSTER_ID, useEscapeThrusters } from "$lib/engine/cards";
import {
	declareBankruptcy,
	declineTakeover,
	mortgageProperty,
	redeemMortgage,
	sellUpgrade,
} from "$lib/engine/debt";
import {
	buildUpgrade,
	buySpace,
	getLandingDecision,
	passBuy,
	takeoverSpace,
} from "$lib/engine/economy";
import {
	BLACK_HOLE_RELEASE_TURNS,
	createGame,
	endTurn,
	type GameState,
	type LandingDecision,
	type MoveEvent,
	payFuel,
	randomDice,
	rollDiceAndMove,
	type Structure,
	type TransitionResult,
} from "$lib/engine/game";
import type {
	CardDeck,
	CardId,
	DiceRoll,
	GameConfig,
	PlayerState,
	TradeOffer,
} from "$lib/engine/types";
import { type CardReveal, drawLandedCard, findCardReveal } from "./card-flow";
import { buildHandoff, type Handoff } from "./handoff";
import { formatEvents, type LogEntry } from "./log";
import { clearSave, loadSnapshot, type SaveSnapshot, writeSnapshot } from "./persistence";

export type Screen = "setup" | "board";

/**
 * Reactive wrapper over the pure engine (Svelte 5 runes). Owns view-layer turn
 * gating, the activity log, card reveal + hotseat handoff, and the E2E seam
 * queues. The engine stays the source of truth: every mutation goes through an
 * engine transition and its events feed the log.
 */
class GameStore {
	screen = $state<Screen>("setup");
	state = $state<GameState | null>(null);
	/** Observable outcomes of the latest transition — exactly what the token layer consumes. */
	events = $state<readonly MoveEvent[]>([]);
	/** True once the active player has rolled or escaped this turn. */
	hasRolled = $state(false);
	/** Pending landing prompt (buy/upgrade/takeover); resolved by the dialog actions below. */
	decision = $state<LandingDecision | null>(null);
	/** Card reveal dialog payload; set right after a card space landing resolves. */
	cardReveal = $state<CardReveal | null>(null);
	/** Pending Direct Asset Trading offer awaiting the recipient's response (M7). */
	trade = $state<TradeOffer | null>(null);
	/** Hotseat turn-handoff banner (null = hidden; seq changes re-trigger it). */
	handoff = $state<Handoff | null>(null);
	/** Help overlay — reachable from setup and the board HUD without disrupting a turn. */
	helpOpen = $state(false);
	/** Saved match offered on the Setup screen after a reload (null = nothing resumable). */
	resumeOffer = $state<SaveSnapshot | null>(null);
	/** Tile index opened in the Property Inspector (null = closed). Pure read: never gates a turn. */
	inspectIndex = $state<number | null>(null);
	/** Persistent human-readable activity log (oldest → newest; the HUD scrolls). */
	log = $state<LogEntry[]>([]);
	/** Test-seam dice queue (not reactive by design — never rendered). */
	diceQueue: DiceRoll[] = [];
	/** Test-seam forced card draws per deck (not reactive — never rendered). */
	cardDrawQueue: Record<CardDeck, CardId[]> = { anomaly: [], transmission: [] };
	private nextLogId = 0;

	get active(): PlayerState | null {
		return this.state ? this.state.players[this.state.currentPlayerIndex] : null;
	}

	get turnsToRelease(): number {
		const p = this.active;
		return p ? BLACK_HOLE_RELEASE_TURNS - p.blackHoleTurns : BLACK_HOLE_RELEASE_TURNS;
	}

	get pendingDebt() {
		return this.state?.pendingDebt ?? null;
	}

	get auction() {
		return this.state?.auction ?? null;
	}

	get winner(): PlayerState | null {
		const id = this.state?.winnerId;
		return id ? (this.state?.players.find((p) => p.id === id) ?? null) : null;
	}

	get gameOver(): boolean {
		return this.state?.winnerId != null;
	}

	/** Landing prompt visible to the UI — the card reveal owns the screen first. */
	get prompt(): LandingDecision | null {
		return this.cardReveal ? null : this.decision;
	}

	/** Roll is blocked while a dialog, debt, auction, trade, reveal, or victory owns the turn. */
	get canRoll(): boolean {
		return (
			!!this.state &&
			!this.hasRolled &&
			!this.gameOver &&
			!this.pendingDebt &&
			!this.auction &&
			!this.trade &&
			!this.decision &&
			!this.cardReveal &&
			this.active !== null &&
			!this.active.bankrupt
		);
	}

	get canEndTurn(): boolean {
		return (
			!!this.state &&
			this.hasRolled &&
			!this.gameOver &&
			!this.pendingDebt &&
			!this.auction &&
			!this.trade &&
			!this.decision &&
			!this.cardReveal
		);
	}

	/** True when the active player holds a keepable Escape Thruster. */
	get hasThrusters(): boolean {
		return this.active?.heldCards.includes(ESCAPE_THRUSTER_ID) ?? false;
	}

	start(config: GameConfig): void {
		this.state = createGame(config);
		this.resetTurnState();
		this.resumeOffer = null;
		this.screen = "board";
		this.persist();
	}

	quitToSetup(): void {
		this.screen = "setup";
		this.resetTurnState();
		this.state = null;
		this.helpOpen = false;
		this.resumeOffer = null;
		clearSave(); // an intentional quit discards the match
	}

	/** Setup mount (client only): surface a resumable save when the browser has one. */
	refreshResumeOffer(): void {
		this.resumeOffer = loadSnapshot();
	}

	/** Restore the saved match verbatim; presentation (log, queues) starts fresh. */
	resume(): void {
		const snapshot = this.resumeOffer;
		if (!snapshot) return;
		this.resumeOffer = null;
		this.state = snapshot.state;
		this.resetTurnState();
		this.hasRolled = snapshot.hasRolled;
		this.decision = snapshot.decision;
		this.trade = snapshot.trade ?? null;
		this.screen = "board";
		this.announce();
	}

	dismissResumeOffer(): void {
		this.resumeOffer = null;
	}

	openInspector(spaceIndex: number): void {
		this.inspectIndex = spaceIndex;
	}

	closeInspector(): void {
		this.inspectIndex = null;
	}

	private resetTurnState(): void {
		this.events = [];
		this.log = [];
		this.decision = null;
		this.cardReveal = null;
		this.trade = null;
		this.handoff = null;
		this.hasRolled = false;
		this.inspectIndex = null;
		this.diceQueue = [];
		this.cardDrawQueue = { anomaly: [], transmission: [] };
	}

	queueDice(rolls: readonly DiceRoll[]): void {
		this.diceQueue.push(...rolls);
	}

	/** Test-seam: force the upcoming draws of one deck (consumed top-first). */
	queueCardDraws(deck: CardDeck, cardIds: readonly CardId[]): void {
		this.cardDrawQueue[deck].push(...cardIds);
	}

	dismissHandoff(): void {
		this.handoff = null;
	}

	/** Close the card reveal; any landing prompt underneath appears next. */
	dismissCard(): void {
		this.cardReveal = null;
	}

	openHelp(): void {
		this.helpOpen = true;
	}

	closeHelp(): void {
		this.helpOpen = false;
	}

	private apply(result: TransitionResult): void {
		this.state = result.state;
		this.events = result.events;
		if (this.state && result.events.length > 0) {
			const lines = formatEvents(result.events, this.state);
			if (lines.length > 0) {
				this.log = [...this.log, ...lines.map((line) => ({ id: this.nextLogId++, ...line }))];
			}
		}
	}

	/** Public seam for view slices (auction/trade stores): apply, log, persist. */
	commit(result: TransitionResult): void {
		this.apply(result);
		this.persist();
	}

	/**
	 * Persist the current snapshot without an engine transition. View slices
	 * that mutate envelope-level state directly (the pending trade offer) call
	 * this so a mid-dialog reload re-presents the same offer.
	 */
	persistNow(): void {
		this.persist();
	}

	/**
	 * Autosave after every public action (never inside apply(): the decision
	 * lands after the move). Game-over is terminal: clear the save, never
	 * offer a finished match back.
	 */
	private persist(): void {
		const state = this.state;
		if (!state) return;
		if (state.winnerId != null) {
			clearSave();
			return;
		}
		writeSnapshot({ state, hasRolled: this.hasRolled, decision: this.decision, trade: this.trade });
	}

	private announce(): void {
		this.handoff = buildHandoff(this.active);
	}

	/** Card space landing → draw + apply immediately; the dialog presents the settled result. */
	private drawCardIfLanded(): void {
		if (!this.state) return;
		const active = this.active;
		if (!active) return;
		const space = spaceAt(active.pos);
		if (space.kind !== "card") return;
		const forced = this.cardDrawQueue[space.deck].shift();
		const result = drawLandedCard(this.state, space.deck, forced);
		this.apply(result);
		const reveal = findCardReveal(result);
		if (reveal) this.cardReveal = reveal;
	}

	roll(): void {
		if (!this.canRoll || !this.state) return;
		const dice = this.diceQueue.shift() ?? randomDice();
		this.hasRolled = true;
		this.apply(rollDiceAndMove(this.state, dice));
		this.drawCardIfLanded();
		this.decision = this.state ? getLandingDecision(this.state) : null;
		this.persist();
	}

	payFuel(): void {
		// Fuel escapes the trapped turn any time before End Turn; engine is source of truth.
		if (!this.state || !this.active?.inBlackHole || this.gameOver || this.pendingDebt) return;
		if (this.cardReveal) return;
		this.hasRolled = true;
		this.apply(payFuel(this.state));
		this.persist();
	}

	/** Spend a held Escape Thruster: free release in place, turn ends like fuel. */
	useThrusters(): void {
		if (!this.state || !this.active?.inBlackHole || this.gameOver || this.pendingDebt) return;
		if (this.cardReveal || !this.hasThrusters) return;
		this.hasRolled = true;
		this.apply(useEscapeThrusters(this.state));
		this.persist();
	}

	buy(): void {
		if (!this.state || this.decision?.kind !== "buy") return;
		try {
			this.apply(buySpace(this.state, this.decision.spaceIndex));
		} catch {
			return; // unaffordable — the dialog disables Buy anyway
		}
		this.decision = null;
		this.persist();
	}

	pass(): void {
		if (!this.state || this.decision?.kind !== "buy") return;
		this.apply(passBuy(this.state));
		this.decision = null;
		this.persist();
	}

	/** Build on the landed space; the prompt stays open for further builds. */
	build(structure: Structure): void {
		if (!this.state || this.decision?.kind !== "upgrade") return;
		try {
			this.apply(buildUpgrade(this.state, structure));
		} catch {
			return; // illegal/unaffordable — the dialog disables these buttons anyway
		}
		this.persist();
	}

	skipUpgrade(): void {
		if (this.decision?.kind !== "upgrade") return;
		this.decision = null;
	}

	/** Hostile Takeover: seize the planet for 2× base (rent was deferred for the offer). */
	acceptTakeover(): void {
		if (!this.state || this.decision?.kind !== "takeover") return;
		try {
			this.apply(takeoverSpace(this.state, this.decision.spaceIndex));
		} catch {
			return; // unaffordable — the dialog disables Seize anyway
		}
		this.decision = null;
		this.persist();
	}

	/** Hostile Takeover declined: the deferred rent is charged instead. */
	passTakeover(): void {
		if (!this.state || this.decision?.kind !== "takeover") return;
		this.apply(declineTakeover(this.state));
		this.decision = null;
		this.persist();
	}

	/** Liquidation actions — only while debt is pending; auto-settle is engine-side. */
	sell(spaceIndex: number): void {
		if (!this.state || !this.pendingDebt) return;
		try {
			this.apply(sellUpgrade(this.state, spaceIndex));
		} catch {
			return;
		}
		this.persist();
	}

	mortgage(spaceIndex: number): void {
		if (!this.state || !this.pendingDebt) return;
		try {
			this.apply(mortgageProperty(this.state, spaceIndex));
		} catch {
			return;
		}
		this.persist();
	}

	/** Voluntary mortgage redemption — on your own turn, outside debt. */
	redeem(spaceIndex: number): void {
		if (!this.state || this.pendingDebt || this.gameOver) return;
		try {
			this.apply(redeemMortgage(this.state, spaceIndex));
		} catch {
			return;
		}
		this.persist();
	}

	/** Declare bankruptcy: the turn ends automatically, skipping the eliminated player. */
	bankrupt(): void {
		if (!this.state || !this.pendingDebt) return;
		const before = this.active?.id;
		this.apply(declareBankruptcy(this.state));
		this.decision = null;
		this.hasRolled = false;
		if (!this.gameOver) {
			this.apply(endTurn(this.state));
			if (this.active && this.active.id !== before) this.announce();
		}
		this.persist();
	}

	endTurn(): void {
		if (!this.canEndTurn || !this.state) return;
		const before = this.active?.id;
		this.apply(endTurn(this.state));
		this.hasRolled = false;
		this.decision = null;
		this.cardReveal = null;
		if (!this.gameOver && this.active && this.active.id !== before) this.announce();
		this.persist();
	}

	/** Test-only deterministic setup hooks live in game-seams.ts (LOC ratchet). */
}

export const game = new GameStore();
