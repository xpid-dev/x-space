import {
	playBlackHoleRumble,
	playCreditChime,
	playDiceRattle,
	playOutpostBuild,
	playWormholeWarp,
} from "$lib/audio/sfx";
import { BLACK_HOLE_FUEL_COST, BLACK_HOLE_INDEX, BOARD_SIZE, getSpace } from "$lib/engine/board";
import {
	dismissCard as dismissCardAction,
	getCard,
	setDeckOrder,
	useEscapeThrusters as useEscapeThrustersAction,
} from "$lib/engine/cards";
import {
	buildUpgrade as buildUpgradeAction,
	buyProperty as buyPropertyAction,
	buyTakeover as buyTakeoverAction,
	declareBankruptcy as declareBankruptcyAction,
	mortgageProperty as mortgagePropertyAction,
	mortgageValue,
	passPurchase as passPurchaseAction,
	passTakeover as passTakeoverAction,
	payDebt as payDebtAction,
	playerNetWorth,
	sellUpgrade as sellUpgradeAction,
	skipUpgrade as skipUpgradeAction,
	upgradeSellValue,
	upgradeTierName,
} from "$lib/engine/economy";
import {
	endTurn as advanceTurn,
	createGame,
	payBlackHoleEscape,
	rollDiceAndMove,
} from "$lib/engine/game";
import type {
	CardDeckId,
	CardDraw,
	CardId,
	DiceRoll,
	GameModifiers,
	GameState,
	MoveSummary,
	PendingAction,
	PlayerSetup,
} from "$lib/engine/types";
import { getGraphicsDiagnostics } from "$lib/graphics/diagnostics";
import {
	clearPersistedGame,
	type PersistedGame,
	readPersistedGame,
	SAVE_VERSION,
	writePersistedGame,
} from "./persistence";

export type EventTone = "info" | "grant" | "warp" | "danger" | "success" | "rent" | "purchase";

export interface LogEntry {
	readonly id: number;
	readonly text: string;
	readonly tone: EventTone;
}

const MAX_LOG_ENTRIES = 60;

export interface StartGameConfig {
	readonly playerCount: 2 | 3 | 4;
	readonly players?: readonly PlayerSetup[];
	readonly modifiers?: Partial<GameModifiers>;
}

const MODIFIER_LABELS: Readonly<Record<keyof GameModifiers, string>> = {
	quickStart: "Quick Start",
	turnLimit: "Turn Limit",
	hostileTakeover: "Hostile Takeover",
};

function spaceName(index: number): string {
	return getSpace(index).name;
}

function playerName(state: GameState, index: number): string {
	return state.players[index]?.name ?? `Player ${index + 1}`;
}

function isDramaticMove(move: MoveSummary): boolean {
	return (
		move.stayedTrapped ||
		move.enteredBlackHole ||
		move.warp !== null ||
		move.earthGrant > 0 ||
		move.fuelPaid > 0 ||
		move.escaped
	);
}

class GameStore {
	state = $state<GameState | null>(null);
	entries = $state<LogEntry[]>([]);
	headline = $state("Select 2–4 pilots to begin the mission.");
	headlineTone = $state<EventTone>("info");
	/** Retains the last pending action so dialogs can animate out with populated content. */
	dialogPending = $state<PendingAction | null>(null);
	/** Retains the last drawn card so the card dialog can animate out with its content. */
	cardSnapshot = $state<CardDraw | null>(null);
	/** Persisted match awaiting Resume / Start New on reload. */
	savedGame = $state<PersistedGame | null>(null);

	#diceQueue: DiceRoll[] = [];
	#logId = 0;
	#config: StartGameConfig = { playerCount: 3 };

	constructor() {
		this.savedGame = readPersistedGame();
	}

	startGame(config: StartGameConfig | 2 | 3 | 4): void {
		const resolved: StartGameConfig =
			typeof config === "number"
				? { playerCount: config }
				: {
						playerCount: config.playerCount,
						players: config.players?.map((player) => ({ ...player })),
						modifiers: config.modifiers ? { ...config.modifiers } : undefined,
					};
		this.#config = resolved;
		this.savedGame = null;
		this.state = createGame(resolved.playerCount, {
			players: resolved.players,
			modifiers: resolved.modifiers,
		});
		this.#diceQueue = [];
		this.#logId = 0;
		this.entries = [];
		this.dialogPending = null;
		this.cardSnapshot = null;
		const active = this.state.players[this.state.currentPlayerIndex];
		this.headline = `${active?.name ?? "Player 1"}, roll the dice to launch.`;
		this.headlineTone = "info";
		const launchEntries: { text: string; tone: EventTone }[] = [
			{
				text: `Mission launched — ${resolved.playerCount} pilots docked at Earth with 1,500 CR each.`,
				tone: "info",
			},
		];
		const activeModifiers = (Object.keys(MODIFIER_LABELS) as (keyof GameModifiers)[]).filter(
			(key) => this.state?.modifiers[key] === true,
		);
		if (activeModifiers.length > 0) {
			launchEntries.push({
				text: `Fast-Pace Modifiers active: ${activeModifiers.map((key) => MODIFIER_LABELS[key]).join(", ")}.`,
				tone: "warp",
			});
		}
		if (this.state.modifiers.quickStart) {
			for (const player of this.state.players) {
				const dealt: string[] = [];
				for (let index = 0; index < this.state.holdings.length; index++) {
					if (this.state.holdings[index]?.ownerId !== player.id) continue;
					const space = getSpace(index);
					if (space.kind === "property") dealt.push(space.name);
				}
				launchEntries.push({
					text: `Quick Start — ${player.name} received ${dealt.join(" and ") || "no sectors"}.`,
					tone: "purchase",
				});
			}
		}
		launchEntries.push({ text: `${active?.name ?? "Player 1"} has the conn.`, tone: "info" });
		this.#addEntries(launchEntries);
		this.#persist();
	}

	newGame(): void {
		this.state = null;
		this.entries = [];
		this.headline = "Select 2–4 pilots to begin the mission.";
		this.headlineTone = "info";
		this.dialogPending = null;
		this.cardSnapshot = null;
		this.savedGame = null;
		this.#diceQueue = [];
		clearPersistedGame();
	}

	/** Restores the exact saved match (state, log, config) into the live board. */
	resumeSavedGame(): boolean {
		const saved = this.savedGame;
		if (!saved) return false;
		this.#config = {
			playerCount: saved.config.playerCount,
			players: saved.config.players?.map((player) => ({ ...player })),
			modifiers: saved.config.modifiers ? { ...saved.config.modifiers } : undefined,
		};
		this.state = saved.state;
		this.entries = saved.entries.map((entry) => ({ ...entry }));
		this.headline = saved.headline;
		this.headlineTone = saved.headlineTone;
		this.#logId = saved.logId;
		this.dialogPending = saved.state.pending;
		this.cardSnapshot = saved.state.pendingCard;
		this.#diceQueue = [];
		this.savedGame = null;
		return true;
	}

	/** Dismisses the saved match so the pilot can configure a fresh launch. */
	discardSavedGame(): void {
		clearPersistedGame();
		this.savedGame = null;
	}

	rematch(): void {
		this.startGame(this.#config);
	}

	roll(): MoveSummary | null {
		const current = this.state;
		if (!current) return null;
		const queued = this.#diceQueue.shift();
		const next = rollDiceAndMove(current, queued ? { dice: queued } : undefined);
		if (next === current) {
			if (queued) this.#diceQueue.unshift(queued);
			return null;
		}
		this.state = next;
		playDiceRattle();
		if (next.pending) this.dialogPending = next.pending;
		if (next.pendingCard) this.cardSnapshot = next.pendingCard;
		const move = next.lastMove;
		if (move) {
			this.#recordMove(move);
			this.#recordLanding(move, next);
			if (move.rent?.paid && move.rent.amount > 0) playCreditChime();
		}
		if (next.pendingCard) {
			this.#recordCard(next.pendingCard, next);
			if (next.pendingCard.creditsDelta > 0 && (move?.earthGrant ?? 0) === 0) {
				playCreditChime();
			}
		}
		this.#persist();
		return move;
	}

	dismissCard(): boolean {
		const current = this.state;
		if (!current?.pendingCard) return false;
		const next = dismissCardAction(current);
		if (next === current) return false;
		this.state = next;
		if (next.pending) {
			this.dialogPending = next.pending;
			this.#setPendingHeadline(next.pending, next);
		}
		this.#persist();
		return true;
	}

	useThruster(): boolean {
		const current = this.state;
		if (!current) return false;
		const next = useEscapeThrustersAction(current);
		if (next === current) return false;
		this.state = next;
		playWormholeWarp();
		const active = next.players[next.currentPlayerIndex];
		this.headline = `Escape Thrusters fired — ${active?.name ?? "Pilot"} is free!`;
		this.headlineTone = "success";
		this.#addEntries([
			{
				text: `${active?.name ?? "Pilot"} spent Escape Thrusters and slipped free of the Event Horizon without paying fuel.`,
				tone: "success",
			},
		]);
		this.#persist();
		return true;
	}

	endTurn(): void {
		const current = this.state;
		if (!current || current.winnerId !== null) return;
		const next = advanceTurn(current);
		this.state = next;
		if (next.winnerId !== null) {
			const winner = next.players[next.winnerId];
			if (next.victoryReason === "turn-limit") {
				const netWorth = winner ? playerNetWorth(next, winner.id) : 0;
				this.headline = `Turn Limit reached — ${winner?.name ?? "Pilot"} wins on net worth!`;
				this.headlineTone = "success";
				this.#addEntries([
					{
						text: `Turn limit reached — ${winner?.name ?? "Pilot"} won on net worth with ${netWorth.toLocaleString("en-US")} CR.`,
						tone: "success",
					},
				]);
			} else {
				this.headline = `Victory — ${winner?.name ?? "Pilot"} wins the relay!`;
				this.headlineTone = "success";
				this.#addEntries([
					{ text: `Victory! ${winner?.name ?? "Pilot"} outlasted the fleet.`, tone: "success" },
				]);
			}
			this.#persist();
			return;
		}
		const active = next.players[next.currentPlayerIndex];
		if (!active) {
			this.#persist();
			return;
		}
		this.headline = `${active.name}'s turn — roll the dice.`;
		this.headlineTone = "info";
		this.#addEntries([{ text: `${active.name} takes the helm.`, tone: "info" }]);
		this.#persist();
	}

	payFuel(): boolean {
		const current = this.state;
		if (!current) return false;
		const next = payBlackHoleEscape(current);
		if (next === current) return false;
		this.state = next;
		const active = next.players[next.currentPlayerIndex];
		this.headline = "Fuel ignited — Event Horizon released. Roll to move.";
		this.headlineTone = "success";
		this.#addEntries([
			{
				text: `${active?.name ?? "Pilot"} paid ${BLACK_HOLE_FUEL_COST} CR fuel and escaped the Event Horizon.`,
				tone: "success",
			},
		]);
		this.#persist();
		return true;
	}

	buy(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "buy") return false;
		const next = buyPropertyAction(current);
		if (next === current) return false;
		this.state = next;
		playCreditChime();
		const space = getSpace(pending.spaceIndex);
		const buyer = playerName(current, pending.playerId);
		this.headline = `${buyer} claimed ${space.name}!`;
		this.headlineTone = "success";
		this.#addEntries([
			{
				text: `${buyer} bought ${space.name} for ${pending.price} CR.`,
				tone: "purchase",
			},
		]);
		this.#persist();
		return true;
	}

	pass(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "buy") return false;
		const next = passPurchaseAction(current);
		if (next === current) return false;
		this.state = next;
		const space = getSpace(pending.spaceIndex);
		const actor = playerName(current, pending.playerId);
		this.headline = `${space.name} remains unclaimed.`;
		this.headlineTone = "info";
		this.#addEntries([
			{
				text: `${actor} passed on ${space.name} (${pending.price} CR).`,
				tone: "info",
			},
		]);
		this.#persist();
		return true;
	}

	buyTakeover(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "takeover") return false;
		const next = buyTakeoverAction(current);
		if (next === current) return false;
		this.state = next;
		playCreditChime();
		const space = getSpace(pending.spaceIndex);
		const buyer = playerName(current, pending.playerId);
		const seller = playerName(current, pending.ownerId);
		this.headline = `${buyer} seized ${space.name} from ${seller}!`;
		this.headlineTone = "success";
		this.#addEntries([
			{
				text: `${buyer} bought ${space.name} from ${seller} for ${pending.price} CR (Hostile Takeover).`,
				tone: "purchase",
			},
		]);
		this.#persist();
		return true;
	}

	passTakeover(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "takeover") return false;
		const next = passTakeoverAction(current);
		if (next === current) return false;
		this.state = next;
		if (next.pending) this.dialogPending = next.pending;
		const space = getSpace(pending.spaceIndex);
		const buyer = playerName(current, pending.playerId);
		const seller = playerName(current, pending.ownerId);
		const rent = next.lastMove?.rent;
		if (rent && !rent.paid) {
			this.headline = `Rent due — ${buyer} owes ${rent.amount} CR to ${seller}.`;
			this.headlineTone = "danger";
			this.#addEntries([
				{
					text: `${buyer} declined the takeover of ${space.name} and owes ${rent.amount} CR rent to ${seller}.`,
					tone: "danger",
				},
			]);
		} else if (rent) {
			this.headline = `Takeover declined — ${rent.amount} CR rent paid to ${seller}.`;
			this.headlineTone = "rent";
			this.#addEntries([
				{
					text: `${buyer} declined the takeover of ${space.name} and paid ${rent.amount} CR rent to ${seller}.`,
					tone: "rent",
				},
			]);
		} else {
			this.headline = `${space.name} stays with ${seller}.`;
			this.headlineTone = "info";
			this.#addEntries([
				{
					text: `${buyer} declined the takeover of ${space.name}.`,
					tone: "info",
				},
			]);
		}
		this.#persist();
		return true;
	}

	buildUpgrade(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "upgrade") return false;
		const next = buildUpgradeAction(current);
		if (next === current) return false;
		this.state = next;
		playOutpostBuild();
		const space = getSpace(pending.spaceIndex);
		const actor = playerName(current, pending.playerId);
		const label = upgradeTierName(pending.nextTier);
		this.headline = `${space.name} upgraded — ${label} online!`;
		this.headlineTone = "success";
		this.#addEntries([
			{
				text: `${actor} built ${label} on ${space.name} for ${pending.cost} CR.`,
				tone: "success",
			},
		]);
		this.#persist();
		return true;
	}

	skipUpgrade(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "upgrade") return false;
		const next = skipUpgradeAction(current);
		if (next === current) return false;
		this.state = next;
		const space = getSpace(pending.spaceIndex);
		const actor = playerName(current, pending.playerId);
		this.headline = `${space.name} left as-is.`;
		this.headlineTone = "info";
		this.#addEntries([
			{
				text: `${actor} skipped development on ${space.name}.`,
				tone: "info",
			},
		]);
		this.#persist();
		return true;
	}

	sellUpgrade(spaceIndex: number): boolean {
		const current = this.state;
		if (!current) return false;
		const space = getSpace(spaceIndex);
		const holding = current.holdings[spaceIndex];
		if (
			space.kind !== "property" ||
			!holding ||
			holding.ownerId === null ||
			holding.upgrades <= 0
		) {
			return false;
		}
		const next = sellUpgradeAction(current, spaceIndex);
		if (next === current) return false;
		const refund = upgradeSellValue(space);
		const label = upgradeTierName(holding.upgrades);
		const owner = playerName(current, holding.ownerId);
		this.state = next;
		playCreditChime();
		this.headline = `Liquidation — sold ${label} on ${space.name} for +${refund} CR.`;
		this.headlineTone = "grant";
		this.#addEntries([
			{
				text: `${owner} sold ${label} on ${space.name} for +${refund} CR.`,
				tone: "grant",
			},
		]);
		this.#persist();
		return true;
	}

	mortgage(spaceIndex: number): boolean {
		const current = this.state;
		if (!current) return false;
		const space = getSpace(spaceIndex);
		const holding = current.holdings[spaceIndex];
		if (
			(space.kind !== "property" && space.kind !== "galaxy") ||
			!holding ||
			holding.ownerId === null ||
			holding.mortgaged ||
			holding.upgrades > 0
		) {
			return false;
		}
		const next = mortgagePropertyAction(current, spaceIndex);
		if (next === current) return false;
		const advance = mortgageValue(space);
		const owner = playerName(current, holding.ownerId);
		this.state = next;
		playCreditChime();
		this.headline = `Mortgage filed — +${advance} CR secured on ${space.name}.`;
		this.headlineTone = "grant";
		this.#addEntries([
			{
				text: `${owner} mortgaged ${space.name} for +${advance} CR.`,
				tone: "grant",
			},
		]);
		this.#persist();
		return true;
	}

	payDebt(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "debt") return false;
		const next = payDebtAction(current);
		if (next === current) return false;
		this.state = next;
		playCreditChime();
		const debtor = playerName(current, pending.playerId);
		const creditor =
			pending.creditorId !== null ? playerName(current, pending.creditorId) : "the relay";
		this.headline = `Debt settled — ${pending.amount} CR paid to ${creditor}.`;
		this.headlineTone = "success";
		this.#addEntries([
			{
				text: `${debtor} paid ${pending.amount} CR to ${creditor}.`,
				tone: "grant",
			},
		]);
		this.#persist();
		return true;
	}

	declareBankruptcy(): boolean {
		const current = this.state;
		const pending = current?.pending;
		if (!current || !pending || pending.kind !== "debt") return false;
		const debtor = current.players[pending.playerId];
		if (!debtor) return false;
		const remaining = Math.max(0, debtor.credits);
		const next = declareBankruptcyAction(current);
		if (next === current) return false;
		this.state = next;

		const debtorName = debtor.name;
		const creditor =
			pending.creditorId !== null ? (current.players[pending.creditorId] ?? null) : null;
		const fresh: { text: string; tone: EventTone }[] = [
			{
				text: `${debtorName} declared bankruptcy and was removed from the relay.`,
				tone: "danger",
			},
		];
		if (creditor && remaining > 0) {
			fresh.push({
				text: `${creditor.name} received ${remaining} CR in settlement.`,
				tone: "info",
			});
		}
		fresh.push({
			text: `${debtorName}'s holdings returned to unclaimed space.`,
			tone: "info",
		});

		if (next.winnerId !== null) {
			const winner = next.players[next.winnerId];
			this.headline = `Victory — ${winner?.name ?? "Pilot"} is the last pilot standing!`;
			this.headlineTone = "success";
			fresh.push({
				text: `Victory! ${winner?.name ?? "Pilot"} outlasted the fleet.`,
				tone: "success",
			});
		} else {
			const active = next.players[next.currentPlayerIndex];
			this.headline = `${active?.name ?? "Next pilot"}'s turn — roll the dice.`;
			this.headlineTone = "info";
			fresh.push({
				text: `${active?.name ?? "Next pilot"} takes the helm.`,
				tone: "info",
			});
		}
		this.#addEntries(fresh);
		if (next.winnerId !== null) playBlackHoleRumble();
		this.#persist();
		return true;
	}

	queueDice(...rolls: DiceRoll[]): void {
		this.#diceQueue.push(...rolls);
	}

	clearDice(): void {
		this.#diceQueue = [];
	}

	/** Test-only state setup seam for E2E scenarios (e.g. wrap-around boundary). */
	setPlayerPosition(playerIndex: number, spaceIndex: number): void {
		const current = this.state;
		if (!current) return;
		const normalized = ((spaceIndex % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
		const players = current.players.map((player, index) =>
			index === playerIndex
				? {
						...player,
						position: normalized,
						inBlackHole: normalized === BLACK_HOLE_INDEX ? player.inBlackHole : false,
						blackHoleTurns: normalized === BLACK_HOLE_INDEX ? player.blackHoleTurns : 0,
					}
				: player,
		);
		this.state = {
			...current,
			players,
			turnPhase: "roll",
			lastRoll: null,
			lastMove: null,
			pending: null,
			pendingCard: null,
		};
		this.#persist();
	}

	/** Test-only seam for ordering a deck deterministically in E2E scenarios. */
	stackDeck(deck: CardDeckId, cardIds: readonly CardId[]): boolean {
		const current = this.state;
		if (!current) return false;
		this.state = { ...current, decks: setDeckOrder(current.decks, deck, cardIds) };
		this.#persist();
		return true;
	}

	/** Test-only seam for starting near the Turn Limit boundary in E2E scenarios. */
	setRound(round: number): void {
		const current = this.state;
		if (!current) return;
		this.state = { ...current, round: Math.max(1, Math.floor(round)) };
		this.#persist();
	}

	/** Test-only seam for deterministic balances in E2E economy scenarios. */
	setPlayerCredits(playerIndex: number, credits: number): void {
		const current = this.state;
		if (!current) return;
		const safeCredits = Math.max(0, Math.floor(credits));
		this.state = {
			...current,
			players: current.players.map((player, index) =>
				index === playerIndex ? { ...player, credits: safeCredits } : player,
			),
		};
		this.#persist();
	}

	/** Test-only seam for deterministic ownership setups in E2E scenarios. */
	setHolding(spaceIndex: number, ownerId: number | null, upgrades = 0, mortgaged = false): void {
		const current = this.state;
		if (!current) return;
		const normalized = ((spaceIndex % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
		const space = getSpace(normalized);
		const ownable = space.kind === "property" || space.kind === "galaxy";
		if (!ownable) return;
		const safeOwner = ownerId !== null && current.players[ownerId] ? ownerId : null;
		const safeUpgrades =
			safeOwner !== null && space.kind === "property"
				? Math.max(0, Math.min(4, Math.floor(upgrades)))
				: 0;
		this.state = {
			...current,
			holdings: current.holdings.map((holding, index) =>
				index === normalized
					? {
							ownerId: safeOwner,
							upgrades: safeUpgrades,
							mortgaged: safeOwner !== null ? mortgaged : false,
						}
					: holding,
			),
		};
		this.#persist();
	}

	#persist(): void {
		const state = this.state;
		if (!state) return;
		writePersistedGame({
			version: SAVE_VERSION,
			savedAt: Date.now(),
			config: {
				playerCount: this.#config.playerCount,
				...(this.#config.players
					? { players: this.#config.players.map((player) => ({ ...player })) }
					: {}),
				...(this.#config.modifiers ? { modifiers: { ...this.#config.modifiers } } : {}),
			},
			state,
			entries: this.entries.map((entry) => ({ ...entry })),
			headline: this.headline,
			headlineTone: this.headlineTone,
			logId: this.#logId,
		});
	}

	#recordLanding(move: MoveSummary, state: GameState): void {
		const name = playerName(state, move.playerIndex);
		const space = getSpace(move.to);
		const dramatic = isDramaticMove(move);
		const rent = move.rent;

		if (rent) {
			const owner = playerName(state, rent.ownerId);
			const escalationLabel =
				rent.escalationMultiplier > 1 ? ` (Relay Escalation ×${rent.escalationMultiplier})` : "";
			if (rent.skippedMortgaged) {
				this.#addEntries([
					{
						text: `${name} landed on ${space.name} (mortgaged) — no rent due.`,
						tone: "info",
					},
				]);
				if (!dramatic) {
					this.headline = `${space.name} is mortgaged — no rent collected.`;
					this.headlineTone = "info";
				}
				return;
			}
			if (rent.paid) {
				const bonusLabel = `${rent.systemBonus ? " (System Bonus 2×)" : ""}${escalationLabel}`;
				this.#addEntries([
					{
						text: `${name} landed on ${space.name}, paid ${rent.amount} CR to ${owner}${bonusLabel}.`,
						tone: "rent",
					},
				]);
				if (!dramatic) {
					this.headline = `Rent paid — ${rent.amount} CR to ${owner}${rent.systemBonus ? " (2×)" : ""}${escalationLabel}.`;
					this.headlineTone = "rent";
				}
				return;
			}
			this.#addEntries([
				{
					text: `${name} owes ${rent.amount} CR rent to ${owner} on ${space.name}${rent.systemBonus ? " (System Bonus 2×)" : ""}${escalationLabel}.`,
					tone: "danger",
				},
			]);
			if (!dramatic) {
				this.headline = `Rent due — ${name} owes ${rent.amount} CR to ${owner}${escalationLabel}.`;
				this.headlineTone = "danger";
			}
			return;
		}

		const pending = state.pending;
		if (!pending) return;
		if (pending.kind === "buy") {
			if (!dramatic) {
				this.headline = `${space.name} is unclaimed — buy for ${pending.price} CR or pass.`;
				this.headlineTone = "purchase";
			}
			return;
		}
		if (pending.kind === "upgrade") {
			if (!dramatic) {
				const label = upgradeTierName(pending.nextTier);
				this.headline = `${space.name} is yours — build ${label} for ${pending.cost} CR?`;
				this.headlineTone = "success";
			}
			return;
		}
		if (pending.kind === "takeover") {
			const owner = playerName(state, pending.ownerId);
			this.#addEntries([
				{
					text: `${name} may seize ${space.name} from ${owner} for ${pending.price} CR (Hostile Takeover).`,
					tone: "purchase",
				},
			]);
			if (!dramatic) {
				this.headline = `Hostile Takeover — buy ${space.name} for ${pending.price} CR or pay rent.`;
				this.headlineTone = "purchase";
			}
		}
	}

	#recordCard(draw: CardDraw, state: GameState): void {
		const card = getCard(draw.cardId);
		const name = playerName(state, draw.playerId);
		const deckLabel = draw.deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
		const tone: EventTone = draw.kept
			? "purchase"
			: draw.creditsDelta < 0
				? "danger"
				: draw.movement
					? "warp"
					: draw.creditsDelta > 0
						? "grant"
						: "info";
		this.#addEntries([
			{
				text: `${name} drew ${card.title} (${deckLabel}) — ${draw.outcome}`,
				tone,
			},
		]);
		this.headline = `${card.title} — ${draw.outcome}`;
		this.headlineTone = tone;
	}

	#setPendingHeadline(pending: PendingAction, state: GameState): void {
		if (pending.kind === "buy") {
			const space = getSpace(pending.spaceIndex);
			this.headline = `${space.name} is unclaimed — buy for ${pending.price} CR or pass.`;
			this.headlineTone = "purchase";
			return;
		}
		if (pending.kind === "upgrade") {
			const space = getSpace(pending.spaceIndex);
			const label = upgradeTierName(pending.nextTier);
			this.headline = `${space.name} is yours — build ${label} for ${pending.cost} CR?`;
			this.headlineTone = "success";
			return;
		}
		if (pending.kind === "takeover") {
			const space = getSpace(pending.spaceIndex);
			const owner = playerName(state, pending.ownerId);
			this.headline = `Hostile Takeover — buy ${space.name} from ${owner} for ${pending.price} CR or pay rent.`;
			this.headlineTone = "purchase";
			return;
		}
		if (pending.kind === "debt") {
			const debtor = playerName(state, pending.playerId);
			const creditor =
				pending.creditorId !== null ? playerName(state, pending.creditorId) : "the relay bank";
			this.headline = `Debt settlement — ${debtor} owes ${pending.amount} CR to ${creditor}.`;
			this.headlineTone = "danger";
		}
	}

	#recordMove(move: MoveSummary): void {
		const player = this.state?.players[move.playerIndex];
		const name = player?.name ?? `Player ${move.playerIndex + 1}`;
		const diceText = `${move.dice[0]} + ${move.dice[1]}`;
		const fresh: { text: string; tone: EventTone }[] = [];

		if (move.stayedTrapped) {
			this.headline = `Event Horizon holds — ${name} rolled ${move.total}.`;
			this.headlineTone = "danger";
			fresh.push({
				text: `${name} rolled ${diceText} and remained trapped in the Event Horizon (${player?.blackHoleTurns ?? 1}/3).`,
				tone: "danger",
			});
			this.#addEntries(fresh);
			return;
		}

		let headlineAssigned = false;
		if (move.escaped && move.fuelPaid > 0) {
			this.headline = `Auto-fuel engaged — ${move.fuelPaid} CR paid, ${name} is free!`;
			this.headlineTone = "success";
			headlineAssigned = true;
			fresh.push({
				text: `${name} auto-paid ${move.fuelPaid} CR fuel on turn 3 and broke free.`,
				tone: "success",
			});
		} else if (move.escaped) {
			this.headline = `Doubles! ${name} broke free of the Event Horizon.`;
			this.headlineTone = "success";
			headlineAssigned = true;
			fresh.push({
				text: `${name} rolled doubles (${diceText}) and blasted out of the Event Horizon.`,
				tone: "success",
			});
		}

		if (move.enteredBlackHole) {
			this.headline = `Black Hole! ${name} is trapped in the Event Horizon.`;
			this.headlineTone = "danger";
			fresh.push({
				text: `${name} landed on Black Hole and was pulled into the Event Horizon.`,
				tone: "danger",
			});
		} else if (move.warp === "alpha") {
			this.headline = "Wormhole Alpha → Beta — hyperspace jump!";
			this.headlineTone = "warp";
			fresh.push({
				text: `${name} rolled ${diceText} and warped Wormhole Alpha (7) → Beta (21).`,
				tone: "warp",
			});
		} else if (move.warp === "beta") {
			this.headline = "Wormhole Beta → Alpha — crossed Earth, +200 CR!";
			this.headlineTone = "warp";
			fresh.push({
				text: `${name} rolled ${diceText} and warped Wormhole Beta (21) → Alpha (7), collecting the Earth Mission Grant (+200 CR).`,
				tone: "warp",
			});
		} else if (move.earthGrant > 0) {
			this.headline = `Earth flyby — Mission Grant +${move.earthGrant} CR!`;
			this.headlineTone = "grant";
			fresh.push({
				text: `${name} rolled ${diceText}, passed Earth, and collected +${move.earthGrant} CR.`,
				tone: "grant",
			});
		} else if (move.path.length > 0) {
			if (!headlineAssigned) {
				this.headline = `${name} moved to ${spaceName(move.to)}.`;
				this.headlineTone = "info";
			}
			fresh.push({
				text: `${name} rolled ${diceText} and moved ${move.from} → ${move.to} (${spaceName(move.to)}).`,
				tone: "info",
			});
		}

		if (fresh.length === 0) {
			fresh.push({ text: `${name} rolled ${diceText}.`, tone: "info" });
		}
		this.#addEntries(fresh);
	}

	#addEntries(fresh: readonly { text: string; tone: EventTone }[]): void {
		for (let index = fresh.length - 1; index >= 0; index--) {
			const entry = fresh[index];
			if (!entry) continue;
			this.#logId += 1;
			this.entries.unshift({ id: this.#logId, text: entry.text, tone: entry.tone });
		}
		if (this.entries.length > MAX_LOG_ENTRIES) {
			this.entries = this.entries.slice(0, MAX_LOG_ENTRIES);
		}
	}
}

export const gameStore = new GameStore();

export function installTestHook(): () => void {
	if (typeof window === "undefined") return () => {};
	window.__spaceTest = {
		queueDice: (rolls) => gameStore.queueDice(...rolls),
		clearDice: () => gameStore.clearDice(),
		setPlayerPosition: (playerIndex, spaceIndex) =>
			gameStore.setPlayerPosition(playerIndex, spaceIndex),
		setPlayerCredits: (playerIndex, credits) => gameStore.setPlayerCredits(playerIndex, credits),
		setHolding: (spaceIndex, ownerId, upgrades, mortgaged) =>
			gameStore.setHolding(spaceIndex, ownerId, upgrades, mortgaged),
		stackDeck: (deck, cardIds) => gameStore.stackDeck(deck, cardIds),
		setRound: (round) => gameStore.setRound(round),
		getState: () => gameStore.state,
		getGraphicsDiagnostics: () => getGraphicsDiagnostics(),
	};
	return () => {
		delete window.__spaceTest;
	};
}
