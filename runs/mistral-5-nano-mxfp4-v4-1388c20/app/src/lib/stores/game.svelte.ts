import { SvelteURLSearchParams } from "svelte/reactivity";
import { ACTIVITY_LIMIT, DEFAULT_MODIFIERS } from "$lib/engine/rules";
import { actingPlayer } from "$lib/engine/state";
import type {
	CardId,
	Dice,
	GameState,
	PlayerCount,
	PlayerSetup,
	RandomSource,
	SpeedModifiers,
} from "$lib/engine/types";
import { assertGameState } from "$lib/engine/validation";
import type { ActionTransition } from "./action-transitions";
import {
	bankrupt as bankruptGameAction,
	build as buildGameAction,
	buy as buyGameAction,
	buyTakeover as buyTakeoverGameAction,
	type ControllerActionContext,
	cancelUpgrade as cancelUpgradeGameAction,
	endTurn as endTurnGameAction,
	mortgage as mortgageGameAction,
	pass as passGameAction,
	passTakeover as passTakeoverGameAction,
	payDebtAction as payDebtGameAction,
	payFuel as payFuelGameAction,
	resolveCard as resolveCardGameAction,
	roll as rollGameAction,
	sell as sellGameAction,
	skipUpgrade as skipUpgradeGameAction,
	useThrusters as useThrustersGameAction,
} from "./controller-actions";
import {
	canAffordBuild,
	canBuild,
	canBuy,
	canBuyTakeover,
	canPay,
	canPayDebt,
	canRoll,
	canUseThrusters,
	copyDice,
	diceExhausted,
	errorMessage,
	makeSession,
} from "./controller-utils";
import { type DiceSource, parseCardQueue, parseDiceQueue, randomDice } from "./dice";
import { createStartedGame } from "./game-factory";
import type { ControllerSession } from "./persistence";
import { parseScenario, type Scenario } from "./scenarios";
import type { TransitionAction, TransitionListener } from "./transition";
import {
	isTransitionRollbackFailure,
	type PersistenceListener,
	runTransition,
} from "./transition-transaction";

export type { ControllerTransition, TransitionAction, TransitionListener } from "./transition";

export type Screen = "setup" | "board";
export type { DiceSource } from "./dice";
export { parseDiceQueue, randomDice } from "./dice";
export class GameController {
	screen = $state<Screen>("setup");
	state = $state<GameState | null>(null);
	activity = $state<readonly string[]>([]);
	error = $state<string | null>(null);
	inputError = $state<string | null>(null);
	onTransition: TransitionListener | null = null;
	onPersist: PersistenceListener | null = null;
	onPersistRollback: PersistenceListener | null = null;
	onCommit: (() => void) | null = null;
	private aiLock = $state(false);
	private aiAuthorization = false;
	private queue = $state<Dice[]>([]);
	private cardQueue: CardId[];
	private strict: boolean;
	private cardsActive: boolean;
	private diceSource: DiceSource;
	private randomSource: RandomSource;
	private scenario: Scenario | null;
	private initialError: string | null;
	private initialQueue: Dice[];
	private initialCardQueue: CardId[];
	private initialStrict: boolean;
	private initialSearch: string;
	constructor(
		search = "",
		diceSource: DiceSource = randomDice,
		randomSource: RandomSource = Math.random,
	) {
		const parsed = parseDiceQueue(search);
		const params = new SvelteURLSearchParams(search);
		const requestedScenario = params.get("scenario");
		const cards = parseCardQueue(search);
		this.queue = copyDice(parsed.queue);
		this.cardQueue = [...cards.queue];
		this.strict = parsed.strict;
		this.cardsActive = params.has("cards");
		this.error = parsed.error ?? cards.error;
		this.scenario = parseScenario(requestedScenario);
		if (requestedScenario !== null && this.scenario === null) {
			this.error = `Unknown scenario: ${requestedScenario}.`;
		}
		this.initialError = this.error;
		this.diceSource = diceSource;
		this.randomSource = randomSource;
		this.initialQueue = copyDice(parsed.queue);
		this.initialCardQueue = [...cards.queue];
		this.initialStrict = parsed.strict;
		this.initialSearch = search;
	}

	get humanLocked(): boolean {
		if (this.state?.phase.status === "victory") return false;
		const actor = this.state ? actingPlayer(this.state) : null;
		return this.aiLock || actor?.controller === "ai" || false;
	}
	get nextDice(): Dice | null {
		return this.strict && this.queue[0] ? [...this.queue[0]] : null;
	}

	canHumanAct(): boolean {
		if (this.error !== null) return false;
		if (this.aiAuthorization) return true;
		const actor = this.state ? actingPlayer(this.state) : null;
		return (!this.aiLock && actor?.controller === "human") || false;
	}
	setAiLock(locked: boolean): void {
		this.aiLock = locked;
	}
	runAiAction(action: () => void): boolean {
		const actor = this.state ? actingPlayer(this.state) : null;
		if (this.error !== null || this.aiAuthorization || actor?.controller !== "ai") return false;
		if (this.state?.phase.status === "victory") return false;
		this.aiAuthorization = true;
		try {
			action();
			return true;
		} finally {
			this.aiAuthorization = false;
		}
	}
	get canRoll(): boolean {
		return canRoll(this.state, this.error, this.humanLocked, this.strict, this.queue.length);
	}

	get diceExhausted(): boolean {
		return diceExhausted(this.state, this.error, this.strict, this.queue.length);
	}

	get canPay(): boolean {
		return canPay(this.state, this.error, this.humanLocked);
	}

	get canUseThrusters(): boolean {
		return canUseThrusters(this.state, this.error, this.humanLocked);
	}

	get canBuy(): boolean {
		return canBuy(this.state, this.error, this.humanLocked);
	}

	get canBuyTakeover(): boolean {
		return canBuyTakeover(this.state, this.error, this.humanLocked);
	}

	get canBuild(): boolean {
		return canBuild(this.state, this.error, this.humanLocked);
	}

	get canAffordBuild(): boolean {
		return canAffordBuild(this.state, this.humanLocked);
	}

	get canPayDebt(): boolean {
		return canPayDebt(this.state, this.error, this.humanLocked);
	}
	session(): ControllerSession {
		return makeSession(this.activity, this.queue, this.strict, this.cardsActive, this.cardQueue);
	}

	actionContext(): ControllerActionContext {
		return {
			queue: this.queue,
			cardQueue: this.cardQueue,
			strict: this.strict,
			diceSource: this.diceSource,
			randomSource: this.randomSource,
		};
	}

	restore(state: GameState, session?: ControllerSession): void {
		assertGameState(state);
		this.state = state;
		this.screen = "board";
		this.activity = session ? [...session.activity] : [];
		this.error = this.initialError;
		this.inputError = null;
		this.queue = session?.dice ? copyDice(session.dice.queue) : [];
		this.strict = session?.dice?.strict ?? false;
		this.cardQueue = session?.cards ? [...session.cards] : [];
		this.cardsActive = session?.cards !== undefined;
		this.aiLock = false;
		this.aiAuthorization = false;
		this.onCommit?.();
	}

	startNew(): void {
		this.state = null;
		this.screen = "setup";
		this.activity = [];
		this.error = this.initialError;
		this.inputError = null;
		this.queue = copyDice(this.initialQueue);
		this.cardQueue = [...this.initialCardQueue];
		this.strict = this.initialStrict;
		this.cardsActive = new SvelteURLSearchParams(this.initialSearch).has("cards");
		this.aiLock = false;
		this.aiAuthorization = false;
		this.onCommit?.();
	}

	commit(
		next: GameState,
		action: TransitionAction,
		messages: readonly string[] = [],
		queue: Dice[] = this.queue,
		cardQueue: CardId[] = this.cardQueue,
	): void {
		this.dispatch(action, { next, messages, queue, cardQueue });
	}

	private dispatch(action: TransitionAction, transition: ActionTransition): void {
		try {
			this.commitTransition(action, transition);
		} catch (error) {
			this.error = errorMessage(error);
		}
	}

	private commitTransition(action: TransitionAction, transition: ActionTransition): void {
		const previous = this.state;
		const previousSession = this.session();
		const previousQueue = copyDice(this.queue);
		const previousCards = [...this.cardQueue];
		const previousActivity = [...this.activity];
		const previousScreen = this.screen;
		const previousError = this.error;
		const next = transition.next;
		const messages = transition.messages;
		assertGameState(next);
		const activity = messages.length
			? [...messages].reverse().concat(this.activity).slice(0, ACTIVITY_LIMIT)
			: this.activity;
		const controllerTransition = { previous, next, action };
		this.queue = transition.queue ? copyDice(transition.queue) : copyDice(this.queue);
		this.cardQueue = transition.cardQueue ? [...transition.cardQueue] : [...this.cardQueue];
		this.state = next;
		this.screen = "board";
		this.error = null;
		this.activity = activity;
		try {
			runTransition(this, controllerTransition, this.session(), previousSession);
		} catch (error) {
			const rollbackError = isTransitionRollbackFailure(error) ? error.message : null;
			this.state = previous;
			this.queue = previousQueue;
			this.cardQueue = previousCards;
			this.activity = previousActivity;
			this.screen = previousScreen;
			this.error = rollbackError ?? previousError;
			throw error;
		}
		this.inputError = null;
		this.onCommit?.();
	}

	start(
		playerCountOrPlayers: PlayerCount | readonly PlayerSetup[],
		modifiers: SpeedModifiers = DEFAULT_MODIFIERS,
	): void {
		this.aiLock = false;
		this.aiAuthorization = false;
		this.inputError = null;
		try {
			const { count, next } = createStartedGame(
				playerCountOrPlayers,
				modifiers,
				this.randomSource,
				this.scenario,
			);
			this.commit(next, "start", [`Match started with ${count} players at Earth.`]);
			if (this.error === null) this.error = this.initialError;
		} catch (error) {
			this.error = errorMessage(error);
		}
	}

	roll(requestedDice?: Dice): void {
		rollGameAction(this, requestedDice);
	}

	endTurn(): void {
		endTurnGameAction(this);
	}

	payFuel(): void {
		payFuelGameAction(this);
	}

	useThrusters(): void {
		useThrustersGameAction(this);
	}

	resolveCard(keep = false): void {
		resolveCardGameAction(this, keep);
	}

	buy(): void {
		buyGameAction(this);
	}

	pass(): boolean {
		return passGameAction(this);
	}

	buyTakeover(): void {
		buyTakeoverGameAction(this);
	}

	passTakeover(): boolean {
		return passTakeoverGameAction(this);
	}

	build(): void {
		buildGameAction(this);
	}

	skipUpgrade(): boolean {
		return skipUpgradeGameAction(this);
	}

	cancelUpgrade(): void {
		cancelUpgradeGameAction(this);
	}

	sell(spaceIndex: number): void {
		sellGameAction(this, spaceIndex);
	}

	mortgage(spaceIndex: number): void {
		mortgageGameAction(this, spaceIndex);
	}

	payDebt(): void {
		payDebtGameAction(this);
	}

	bankrupt(): void {
		bankruptGameAction(this);
	}
}
