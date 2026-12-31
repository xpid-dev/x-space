/**
 * Reactive game store (Svelte 5 runes, view layer).
 *
 * Owns screen switching, engine invocation, the choreography queue (staged
 * 3D dice + tile-by-tile flight), the dispatch log, and the typed E2E test
 * seam (`window.__XSPACE__`). The engine stays pure and synchronous: state
 * settles immediately and the beat queue animates toward it, cleanly
 * cancellable on reset / rapid input / unmount.
 */
import {
	type BoardGeometry,
	type Cell,
	chooseGeometry,
	ringToCell,
} from "$lib/components/board/geometry";
import { BLACK_HOLE, WORMHOLE_ALPHA } from "$lib/engine/board";
import {
	createGame,
	type DiceRng,
	EngineError,
	endTurn,
	payFuelEscape,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { GameState, Player, TurnEvents, TurnOutcome } from "$lib/engine/types";
import { planTurnChoreography } from "$lib/motion/choreography";

export type Screen = "setup" | "board";

export interface FlightState {
	readonly playerId: string;
	readonly from: Cell;
	readonly to: Cell;
	readonly kind: "idle" | "hop" | "warp";
	readonly durationMs: number;
	/** Bumped on every beat so the view can retrigger hop animations. */
	readonly key: number;
}

export interface DiceState {
	readonly d1: number;
	readonly d2: number;
	readonly tumbling: boolean;
	readonly tumbleMs: number;
}

export type LogTone = "info" | "grant" | "warp" | "hazard";

export interface LogEntry {
	readonly id: number;
	readonly text: string;
	readonly tone: LogTone;
}

export interface TileFx {
	readonly space: number;
	readonly kind: "warp-out" | "warp-in" | "capture" | "arrival";
	readonly key: number;
}

interface RunToken {
	cancelled: boolean;
	timers: number[];
	wake: (() => void)[];
}

function sectorLabel(space: number): string {
	return String(space).padStart(2, "0");
}

function mulberry32(seed: number): DiceRng {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

class GameStore {
	screen = $state<Screen>("setup");
	game = $state<GameState | null>(null);
	viewport = $state({ width: 1440, height: 900 });
	reducedMotion = $state(false);
	dice = $state<DiceState | null>(null);
	flight = $state<FlightState | null>(null);
	/** Player whose docked token is hidden while the flight overlay carries it. */
	hiddenDockedId = $state<string | null>(null);
	log = $state<LogEntry[]>([]);
	tileFx = $state<TileFx | null>(null);
	earthBadge = $state<{ amount: number; key: number } | null>(null);
	busy = $state(false);

	geometry: BoardGeometry = $derived(chooseGeometry(this.viewport.width, this.viewport.height));
	activePlayer: Player | null = $derived(
		this.game ? (this.game.players[this.game.currentPlayerIndex] ?? null) : null,
	);
	canRoll = $derived(
		!this.busy && (this.game?.phase === "awaiting-roll" || this.game?.phase === "trapped-roll"),
	);
	canEnd = $derived(!this.busy && this.game?.phase === "awaiting-end");
	canBurnFuel = $derived(
		!this.busy && this.game?.phase === "trapped-roll" && Boolean(this.activePlayer?.inBlackHole),
	);

	private runToken: RunToken | null = null;
	private logId = 0;
	private fxKey = 0;
	private diceQueue: number[] = [];
	private seededRng: DiceRng | null = null;

	// ---- lifecycle -------------------------------------------------------

	launch = (playerCount: number): void => {
		this.cancelRun();
		this.resetVisuals();
		this.game = createGame(playerCount);
		this.dice = null;
		this.screen = "board";
		this.appendLog(`Mission start — ${playerCount} ships docked at Earth (Sector 00)`, "info");
		this.appendLog(`${this.activePlayer?.callsign ?? "VANGUARD-1"} has the command deck`, "info");
	};

	backToSetup = (): void => {
		this.cancelRun();
		this.resetVisuals();
		this.game = null;
		this.dice = null;
		this.screen = "setup";
	};

	setViewport = (width: number, height: number): void => {
		this.viewport = { width, height };
	};

	setReducedMotion = (value: boolean): void => {
		this.reducedMotion = value;
	};

	// ---- turn actions ----------------------------------------------------

	roll = async (): Promise<void> => {
		const current = this.game;
		if (!current || this.busy) return;
		if (current.phase !== "awaiting-roll" && current.phase !== "trapped-roll") return;

		const snapshot = $state.snapshot(current);
		const actorIndex = snapshot.currentPlayerIndex;
		const actor = snapshot.players[actorIndex];
		if (!actor) return;

		let outcome: TurnOutcome;
		try {
			outcome = rollDiceAndMove(snapshot, this.nextRng());
		} catch (error) {
			if (error instanceof EngineError) return;
			throw error;
		}
		const events = outcome.events;
		const startSpace = actor.position;
		const geometry = this.geometry;

		// Engine settles synchronously; the queue below animates toward it.
		this.game = outcome.state;
		this.appendRollLog(actor, events);

		const choreography = planTurnChoreography(events, { reducedMotion: this.reducedMotion });
		const diceBeat = choreography.beats[0];
		const settleBeat = choreography.beats[1];
		if (!diceBeat || !settleBeat) return;

		const diceState: DiceState = {
			d1: events.dice[0],
			d2: events.dice[1],
			tumbling: choreography.totalMs > 0,
			tumbleMs: diceBeat.durationMs,
		};
		this.dice = diceState;

		if (choreography.totalMs === 0) {
			// Reduced motion: everything is already settled and no flight overlay
			// will carry the token, so it must stay docked at its new position.
			// Never set hiddenDockedId on this path (leak → vanished ship).
			return;
		}

		const token = this.beginRun();
		this.busy = true;
		// From here on the flight overlay carries the token; hide its dock slot.
		this.hiddenDockedId = actor.id;
		const startCell = ringToCell(startSpace, geometry);
		this.flight = {
			playerId: actor.id,
			from: startCell,
			to: startCell,
			kind: "idle",
			durationMs: 0,
			key: ++this.fxKey,
		};
		if (events.earthPayout) {
			this.earthBadge = { amount: 200, key: ++this.fxKey };
		}

		await this.sleep(token, diceBeat.durationMs);
		if (this.runToken !== token) return;
		this.dice = { ...diceState, tumbling: false };
		await this.sleep(token, settleBeat.durationMs);
		if (this.runToken !== token) return;

		let cell = startCell;
		const lastPathSpace = events.path[events.path.length - 1];
		const finalSpace = events.warp ? events.warp.to : (lastPathSpace ?? startSpace);

		for (const beat of choreography.beats) {
			if (beat.kind === "hop") {
				const space = events.path[beat.hopIndex];
				if (space === undefined) continue;
				const to = ringToCell(space, geometry);
				this.flight = {
					playerId: actor.id,
					from: cell,
					to,
					kind: "hop",
					durationMs: beat.durationMs,
					key: ++this.fxKey,
				};
				cell = to;
				await this.sleep(token, beat.durationMs);
				if (this.runToken !== token) return;
			} else if (beat.kind === "warp" && events.warp) {
				const to = ringToCell(events.warp.to, geometry);
				this.tileFx = { space: events.warp.from, kind: "warp-out", key: ++this.fxKey };
				this.flight = {
					playerId: actor.id,
					from: cell,
					to,
					kind: "warp",
					durationMs: beat.durationMs,
					key: ++this.fxKey,
				};
				await this.sleep(token, beat.durationMs);
				if (this.runToken !== token) return;
				this.tileFx = { space: events.warp.to, kind: "warp-in", key: ++this.fxKey };
				cell = to;
			} else if (beat.kind === "capture") {
				this.tileFx = { space: BLACK_HOLE, kind: "capture", key: ++this.fxKey };
				await this.sleep(token, beat.durationMs);
				if (this.runToken !== token) return;
			} else if (beat.kind === "arrival") {
				this.tileFx = { space: finalSpace, kind: "arrival", key: ++this.fxKey };
				await this.sleep(token, beat.durationMs);
				if (this.runToken !== token) return;
			}
		}

		this.endRun();
	};

	endTurnAction = (): void => {
		if (!this.game || this.busy) return;
		try {
			const next = endTurn($state.snapshot(this.game));
			this.game = next;
			const player = next.players[next.currentPlayerIndex];
			if (player) {
				this.appendLog(`Command passed to ${player.callsign}`, "info");
				if (player.inBlackHole) {
					this.appendLog(
						`${player.callsign} is caught in the Event Horizon — roll doubles or burn fuel`,
						"hazard",
					);
				}
			}
		} catch (error) {
			if (!(error instanceof EngineError)) throw error;
		}
	};

	burnFuel = (): void => {
		if (!this.game || this.busy) return;
		try {
			const before = $state.snapshot(this.game);
			const next = payFuelEscape(before);
			this.game = next;
			const actor = before.players[before.currentPlayerIndex];
			const paid = Math.min(50, actor?.credits ?? 0);
			this.appendLog(
				`${actor?.callsign ?? "SHIP"} burns ${paid} CR thruster fuel — Event Horizon released`,
				"grant",
			);
		} catch (error) {
			if (!(error instanceof EngineError)) throw error;
		}
	};

	// ---- choreography control & test seam --------------------------------

	/** Cancel any running choreography and snap all view state to settled. */
	settle = (): void => {
		this.cancelRun();
		this.endRun();
	};

	/** Test seam: teleport a settled ship (cancels any running choreography). */
	place = (playerId: string, space: number): void => {
		this.settle();
		if (!this.game) return;
		const players = this.game.players.map(
			(p): Player => (p.id === playerId ? { ...p, position: ((space % 28) + 28) % 28 } : { ...p }),
		);
		this.game = { ...this.game, players };
	};

	setNextDice = (d1: number, d2: number): void => {
		this.diceQueue = [d1, d2];
	};

	seed = (value: number): void => {
		this.seededRng = mulberry32(value);
		this.diceQueue = [];
	};

	isBusy = (): boolean => this.busy;

	// ---- internals -------------------------------------------------------

	private nextRng(): DiceRng {
		const queue = this.diceQueue;
		const seeded = this.seededRng;
		return () => {
			const queued = queue.shift();
			if (queued !== undefined) return (queued - 0.5) / 6;
			if (seeded) return seeded();
			return Math.random();
		};
	}

	private beginRun(): RunToken {
		this.cancelRun();
		const token: RunToken = { cancelled: false, timers: [], wake: [] };
		this.runToken = token;
		return token;
	}

	private cancelRun(): void {
		const token = this.runToken;
		this.runToken = null;
		if (!token) return;
		token.cancelled = true;
		for (const timer of token.timers) window.clearTimeout(timer);
		for (const wake of token.wake) wake();
	}

	private sleep(token: RunToken, ms: number): Promise<void> {
		return new Promise((resolve) => {
			if (token.cancelled || ms <= 0) {
				resolve();
				return;
			}
			const timer = window.setTimeout(() => resolve(), ms);
			token.timers.push(timer);
			token.wake.push(() => {
				window.clearTimeout(timer);
				resolve();
			});
		});
	}

	private endRun(): void {
		this.cancelRun();
		this.busy = false;
		this.flight = null;
		this.hiddenDockedId = null;
		this.tileFx = null;
		this.earthBadge = null;
		if (this.dice) this.dice = { ...this.dice, tumbling: false };
	}

	private resetVisuals(): void {
		this.log = [];
		this.logId = 0;
		this.flight = null;
		this.tileFx = null;
		this.earthBadge = null;
		this.hiddenDockedId = null;
		this.busy = false;
		this.diceQueue = [];
		this.seededRng = null;
	}

	private appendLog(text: string, tone: LogTone): void {
		this.log = [{ id: ++this.logId, text, tone }, ...this.log].slice(0, 40);
	}

	private appendRollLog(actor: Player, events: TurnEvents): void {
		const name = actor.callsign;
		if (events.path.length > 0) {
			this.appendLog(
				`${name} rolls ${events.dice[0]} + ${events.dice[1]} → ${events.total}`,
				"info",
			);
		} else {
			this.appendLog(
				`${name} rolls ${events.dice[0]} + ${events.dice[1]} — no doubles, horizon holds`,
				"hazard",
			);
		}
		if (events.warp) {
			const gate = events.warp.from === WORMHOLE_ALPHA ? "Alpha" : "Beta";
			this.appendLog(
				`${name} warped via Wormhole ${gate} → Sector ${sectorLabel(events.warp.to)}`,
				"warp",
			);
		}
		if (events.captured) {
			this.appendLog(
				`Event Horizon lock — ${name} must roll doubles or burn 50 CR thruster fuel`,
				"hazard",
			);
		}
		if (events.escaped && !events.captured) {
			if (events.autoFuelPaid > 0) {
				this.appendLog(
					`Fuel auto-burned (−${events.autoFuelPaid} CR) — ${name} drifts free`,
					"grant",
				);
			} else {
				this.appendLog(`Doubles lock — ${name} breaks the Event Horizon`, "grant");
			}
		}
		if (events.earthPayout) {
			this.appendLog(`Earth Flyby: +200 CR Mission Grant credited`, "grant");
		}
		if (events.path.length === 0 && !events.escaped && events.creditsAfter === actor.credits) {
			this.appendLog(
				`Event Horizon holding — trapped turn ${events.trappedTurnsAfter}/3`,
				"hazard",
			);
		}
	}
}

export const gameUi = new GameStore();

/** Typed E2E seam installed once from the root page effect (client-only). */
export interface XSpaceTestSeam {
	readonly version: 1;
	launch(playerCount: number): void;
	state(): GameState | null;
	place(playerId: string, space: number): void;
	setNextDice(d1: number, d2: number): void;
	seed(value: number): void;
	roll(): void;
	endTurn(): void;
	payFuel(): void;
	settle(): void;
	isBusy(): boolean;
}

export function installTestSeam(): void {
	const seam: XSpaceTestSeam = {
		version: 1,
		launch: (count: number) => gameUi.launch(count),
		state: () => (gameUi.game ? $state.snapshot(gameUi.game) : null),
		place: (id: string, space: number) => gameUi.place(id, space),
		setNextDice: (d1: number, d2: number) => gameUi.setNextDice(d1, d2),
		seed: (value: number) => gameUi.seed(value),
		roll: () => void gameUi.roll(),
		endTurn: () => gameUi.endTurnAction(),
		payFuel: () => gameUi.burnFuel(),
		settle: () => gameUi.settle(),
		isBusy: () => gameUi.isBusy(),
	};
	window.__XSPACE__ = seam;
}
