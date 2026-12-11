/**
 * Reactive Svelte 5 wrapper around the pure engine.
 * Holds the single source of game state and exposes actions for the UI.
 */

import { playSfx, playStepSequence } from "$lib/audio/sfx";
import {
	acceptTakeover,
	BOARD_SIZE,
	buildUpgrade,
	buyProperty,
	createGame,
	type DieRoller,
	declareBankruptcy,
	declineTakeover,
	dismissCard,
	endTurn,
	type GameSetup,
	type GameState,
	type MovementReport,
	mortgageProperty,
	type PlayerCount,
	passPurchase,
	payBlackHoleFuel,
	randomDie,
	randomRng,
	rollDiceAndMove,
	sellUpgrade,
	settleDebt,
	skipUpgrade,
	useEscapeThrusters,
} from "$lib/engine/game";
import type { DeckId, DeckState, PlayerColor, PlayerIcon } from "$lib/engine/types";
import { clearSave, loadGame, type SaveStorage, saveGame } from "./persistence";

/** localStorage adapter guarded against denied/absent storage. */
const browserStorage: SaveStorage = {
	getItem: (key) => window.localStorage.getItem(key),
	setItem: (key, value) => {
		window.localStorage.setItem(key, value);
	},
	removeItem: (key) => {
		window.localStorage.removeItem(key);
	},
};

const initialGame = createGame(2);
let state = $state<GameState>(initialGame);

// --- Auto-save & resume -----------------------------------------------------

/** A valid in-progress save found on module load, or null. */
let savedGame = $state<GameState | null>(null);
/** True while the Resume / Start New prompt should be shown. */
let resumePromptOpen = $state(false);

{
	const restored = loadGame(browserStorage);
	if (restored.status === "restored" && restored.state.winner === null) {
		savedGame = restored.state;
		resumePromptOpen = true;
	} else if (restored.status === "restored") {
		// A finished match is not worth resuming — drop it.
		clearSave(browserStorage);
	}
}

/** Assign a new state and auto-save it to localStorage. */
function applyState(next: GameState): void {
	state = next;
	saveGame(browserStorage, next);
}
let diceQueue: number[] = $state([]);

// --- Movement signal (consumed by the Enhanced Visuals animation layer) ----

/** A movement report paired with a monotonically increasing sequence id. */
export interface MovementSignal {
	seq: number;
	report: MovementReport;
	/** Visual identity of the moving ship (for the animation layer). */
	color: PlayerColor;
	icon: PlayerIcon;
}

let movementSignal = $state<MovementSignal | null>(null);
let movementSeq = 0;

/**
 * Latest movement report (bumped sequence on every roll that moved a ship).
 * Null reports are still signalled so stale animations are cancelled.
 */
export function movement(): MovementSignal | null {
	return movementSignal;
}

/** True while the New Game Setup screen is open. */
let setupOpen = $state(false);

/** Editable New Game Setup draft, seeded from the current game on open. */
export interface SetupPlayerDraft {
	name: string;
	color: PlayerColor;
	icon: PlayerIcon;
}

export interface SetupDraft {
	playerCount: PlayerCount;
	players: SetupPlayerDraft[];
	speed: { quickStart: boolean; turnLimit: boolean; hostileTakeover: boolean };
}

function draftFromGame(game: GameState): SetupDraft {
	return {
		playerCount: game.playerCount,
		players: game.players.map((player) => ({
			name: player.name,
			color: player.color,
			icon: player.icon,
		})),
		speed: { ...game.speed },
	};
}

let setupDraft = $state<SetupDraft>(draftFromGame(initialGame));

const DRAFT_COLORS: PlayerColor[] = ["cyan", "amber", "fuchsia", "emerald"];
const DRAFT_ICONS: PlayerIcon[] = ["rocket", "satellite", "orbit", "radar"];

/** Current game state (reactive when read inside components/templates). */
export function gameState(): GameState {
	return state;
}

/** True while the New Game Setup screen is open. */
export function setupScreenOpen(): boolean {
	return setupOpen;
}

/** Open the New Game Setup screen (draft re-seeded from the current game). */
export function openSetup(): void {
	setupDraft = draftFromGame(state);
	setupOpen = true;
}

/** Reactive New Game Setup draft (mutated by the setup screen). */
export function setupDraftState(): SetupDraft {
	return setupDraft;
}

export function setDraftPlayerCount(count: PlayerCount): void {
	setupDraft.playerCount = count;
	// Grow the draft roster with fresh default seats when more players join.
	while (setupDraft.players.length < count) {
		const seat = setupDraft.players.length;
		setupDraft.players.push({
			name: "",
			color: DRAFT_COLORS[seat],
			icon: DRAFT_ICONS[seat],
		});
	}
}

export function setDraftName(seat: number, name: string): void {
	setupDraft.players[seat].name = name;
}

export function setDraftIcon(seat: number, icon: PlayerIcon): void {
	setupDraft.players[seat].icon = icon;
}

/** Assign a color to a seat, swapping with whichever seat already used it. */
export function setDraftColor(seat: number, color: PlayerColor): void {
	const holder = setupDraft.players.findIndex((p, index) => index !== seat && p.color === color);
	const previous = setupDraft.players[seat].color;
	setupDraft.players[seat].color = color;
	if (holder >= 0) {
		setupDraft.players[holder].color = previous;
	}
}

export function setDraftModifier(
	key: "quickStart" | "turnLimit" | "hostileTakeover",
	value: boolean,
): void {
	setupDraft.speed[key] = value;
}

/** Close the New Game Setup screen without starting a game. */
export function closeSetup(): void {
	setupOpen = false;
}

function queuedRoller(values: number[]): DieRoller {
	let cursor = 0;
	return () => values[cursor++];
}

/** Roll the dice for the active player and resolve movement. */
export function rollDice(): void {
	const queued = diceQueue.length >= 2 ? diceQueue : null;
	diceQueue = [];
	const prev = state;
	const next = rollDiceAndMove(prev, queued ? queuedRoller(queued) : randomDie, randomRng);
	playSfx("dice");
	sfxForRoll(prev, next);
	applyState(next);
	const report = next.lastMovement;
	if (report === null) {
		movementSignal = null;
	} else {
		const mover = next.players[report.playerId];
		movementSignal = {
			seq: ++movementSeq,
			report,
			color: mover.color,
			icon: mover.icon,
		};
	}
}

/**
 * Fire movement/landing sound effects by comparing the pre- and post-roll
 * snapshots: wormhole warp, Black Hole capture, ship steps and any income.
 */
function sfxForRoll(prev: GameState, next: GameState): void {
	const mover = prev.players[prev.currentPlayerIndex];
	const moved = next.players[next.currentPlayerIndex];
	if (moved.inBlackHole && !mover.inBlackHole) {
		playSfx("rumble");
		return;
	}
	const total = next.dice?.total ?? 0;
	const landing = (mover.position + total) % BOARD_SIZE;
	const warped =
		moved.position !== mover.position && moved.position === (landing + 14) % BOARD_SIZE;
	if (warped) {
		playSfx("warp");
	} else if (moved.position !== mover.position) {
		playStepSequence(total);
	}
	const gained = next.players.some((player, index) => player.credits > prev.players[index].credits);
	if (gained) {
		playSfx("credits");
	}
}

/** Pass the turn to the next active player. */
export function endTurnAction(): void {
	applyState(endTurn(state));
}

/** Pay fuel credits to escape the Black Hole (active player must be trapped). */
export function payFuel(): void {
	const next = payBlackHoleFuel(state);
	playSfx("warp");
	applyState(next);
}

/** Play the kept Escape Thrusters card for a free Black Hole escape. */
export function useThrustersAction(): void {
	const next = useEscapeThrusters(state);
	playSfx("warp");
	applyState(next);
}

/** Claim the property currently on offer (buy prompt). */
export function buyPropertyAction(): void {
	const next = buyProperty(state);
	playSfx("credits");
	applyState(next);
}

/** Decline the property currently on offer (buy prompt). */
export function passPurchaseAction(): void {
	applyState(passPurchase(state));
}

/** Accept the Hostile Takeover offer and buy the world from its owner. */
export function acceptTakeoverAction(): void {
	const next = acceptTakeover(state);
	playSfx("credits");
	applyState(next);
}

/** Decline the Hostile Takeover offer and pay rent instead. */
export function declineTakeoverAction(): void {
	applyState(declineTakeover(state));
}

/** Build the next upgrade (Outpost → Starbase) on the space on offer. */
export function buildUpgradeAction(): void {
	const next = buildUpgrade(state);
	playSfx("build");
	applyState(next);
}

/** Skip building on the space on offer (upgrade prompt). */
export function skipUpgradeAction(): void {
	applyState(skipUpgrade(state));
}

/** Mortgage one of the active player's properties at 50% value (liquidation). */
export function mortgageAction(spaceIndex: number): void {
	applyState(mortgageProperty(state, spaceIndex));
}

/** Sell one upgrade back to the bank at 50% value (liquidation). */
export function sellUpgradeAction(spaceIndex: number): void {
	applyState(sellUpgrade(state, spaceIndex));
}

/** Pay off the outstanding debt once affordable (liquidation). */
export function settleDebtAction(): void {
	applyState(settleDebt(state));
}

/** Declare bankruptcy: forfeit everything and leave the game (liquidation). */
export function declareBankruptcyAction(): void {
	applyState(declareBankruptcy(state));
}

/** Dismiss the drawn-card dialog (the card effect is already applied). */
export function dismissCardAction(): void {
	applyState(dismissCard(state));
}

/** Start a fresh game with the given player count. */
export function newGame(playerCount: PlayerCount): void {
	diceQueue = [];
	movementSignal = null;
	resumePromptOpen = false;
	savedGame = null;
	applyState(createGame(playerCount));
}

/** Start a fresh game from the current setup draft. */
export function launchSetupGame(): void {
	const next = createGame(setupDraft.playerCount, {
		players: setupDraft.players.map((player) => ({ ...player })),
		speed: { ...setupDraft.speed },
	});
	setupOpen = false;
	diceQueue = [];
	movementSignal = null;
	resumePromptOpen = false;
	savedGame = null;
	applyState(next);
}

/** Start a fresh game from an explicit setup configuration. */
export function startGame(playerCount: PlayerCount, setup: GameSetup): void {
	const next = createGame(playerCount, setup);
	setupOpen = false;
	diceQueue = [];
	movementSignal = null;
	resumePromptOpen = false;
	savedGame = null;
	applyState(next);
}

// --- Resume prompt ----------------------------------------------------------

/** True while the Resume / Start New Game prompt should be visible. */
export function resumePrompt(): boolean {
	return resumePromptOpen;
}

/** The auto-saved match awaiting the resume decision, or null. */
export function resumeCandidate(): GameState | null {
	return savedGame;
}

/** Restore the auto-saved match and hide the prompt. */
export function resumeSavedGameAction(): void {
	if (savedGame === null) return;
	state = savedGame;
	savedGame = null;
	resumePromptOpen = false;
	diceQueue = [];
	movementSignal = null;
}

/** Discard the saved match and keep playing the fresh default game. */
export function startNewFromPrompt(): void {
	clearSave(browserStorage);
	savedGame = null;
	resumePromptOpen = false;
}

// --- Property Inspector -----------------------------------------------------

/** Board index currently shown in the Property Inspector, or null. */
let inspectedIndex = $state<number | null>(null);

/** Board index currently shown in the Property Inspector, or null. */
export function inspectedSpace(): number | null {
	return inspectedIndex;
}

/** Open the Property Inspector for a board tile (never mutates game state). */
export function inspectSpace(index: number): void {
	inspectedIndex = index;
}

/** Close the Property Inspector. */
export function closeInspector(): void {
	inspectedIndex = null;
}

/** Options accepted by the E2E test hook `setOwnership`. */
export interface OwnershipSeed {
	mortgaged?: boolean;
	outposts?: number;
	starbase?: boolean;
}

/**
 * Minimal deterministic test API used by the Playwright E2E suite to script
 * dice outcomes, ship positions, credits, ownership and card draws.
 */
export interface SpaceMonopolyTestApi {
	getState(): GameState;
	/** Queue exact die faces for upcoming rolls (consumed two at a time). */
	setDiceQueue(rolls: number[]): void;
	/** Move a ship without triggering movement effects. */
	teleport(playerIndex: number, position: number): void;
	/** Overwrite a player's credit balance directly. */
	setCredits(playerIndex: number, credits: number): void;
	/** Grant (or with `null`, release) ownership of a space to a player. */
	setOwnership(playerIndex: number, spaceIndex: number, opts?: OwnershipSeed | null): void;
	/** Replace a deck's draw pile with an exact card sequence (top card first). */
	setDrawPile(deck: DeckId, cardIds: string[]): void;
	/** Overwrite the current round number (for Turn Limit scenarios). */
	setTurnNumber(turnNumber: number): void;
	newGame(playerCount: PlayerCount): void;
	startGame(playerCount: PlayerCount, setup: GameSetup): void;
}

const testApi: SpaceMonopolyTestApi = {
	getState: () => state,
	setDiceQueue: (rolls) => {
		diceQueue = [...rolls];
	},
	teleport: (playerIndex, position) => {
		state.players[playerIndex].position = position;
	},
	setCredits: (playerIndex, credits) => {
		state.players[playerIndex].credits = credits;
	},
	setOwnership: (playerIndex, spaceIndex, opts) => {
		if (opts === null) {
			delete state.ownership[spaceIndex];
			return;
		}
		state.ownership[spaceIndex] = {
			owner: playerIndex,
			mortgaged: opts?.mortgaged ?? false,
			outposts: opts?.outposts ?? 0,
			starbase: opts?.starbase ?? false,
		};
	},
	setDrawPile: (deck: DeckId, cardIds: string[]) => {
		const deckState: DeckState = { drawPile: [...cardIds], discardPile: [] };
		state.decks[deck] = deckState;
	},
	setTurnNumber: (turnNumber) => {
		state.turnNumber = turnNumber;
	},
	newGame,
	startGame,
};

(
	globalThis as typeof globalThis & { __SPACE_MONOPOLY__?: SpaceMonopolyTestApi }
).__SPACE_MONOPOLY__ = testApi;
