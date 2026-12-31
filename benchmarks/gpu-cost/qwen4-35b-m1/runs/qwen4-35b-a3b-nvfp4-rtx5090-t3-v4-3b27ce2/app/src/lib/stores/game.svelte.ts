import { BOARD } from "$lib/engine/board";
import type { DiceRoller } from "$lib/engine/game";
import { createGame, EARTH_GRANT, endTurn, payFuel, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, Hull, Player, TurnEvent } from "$lib/engine/types";
import {
	ARRIVAL_MS,
	captureBeats,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	EARTH_FX_MS,
	fxDuration,
	STEP_MS_MAX,
	stepDuration,
	WARP_MS_MAX,
} from "./choreography";

export type Screen = "setup" | "board";

export interface DiceView {
	a: number;
	b: number;
	tumbling: boolean;
	/** Bumped per roll so the tray can retrigger settle recoil. */
	key: number;
}

export type FxKind = "earth" | "warp" | "capture";

export interface FxInstance {
	id: number;
	kind: FxKind;
	playerId: number;
	/** Ring index the effect is anchored to. */
	space: number;
	/** Warp destination ring index. */
	to: number;
	duration: number;
}

export type LogTone = "ion" | "mint" | "amber" | "crimson" | "violet";

export interface LogLine {
	id: number;
	text: string;
	tone: LogTone;
}

let uid = 0;
function nextId(): number {
	uid += 1;
	return uid;
}

export function pad2(n: number): string {
	return String(n).padStart(2, "0");
}

export function callsign(player: Player): string {
	return `${player.hull.toUpperCase()}-${player.id + 1}`;
}

const HULL_LIVERY: Record<Hull, string> = {
	vanguard: "var(--signal-ion)",
	cassini: "var(--signal-mint)",
	helios: "var(--signal-amber)",
	aegis: "var(--signal-violet)",
};

export function liveryFor(hull: Hull): string {
	return HULL_LIVERY[hull];
}

function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

const randomDice: DiceRoller = () => [
	1 + Math.floor(Math.random() * 6),
	1 + Math.floor(Math.random() * 6),
];

/**
 * Deterministic E2E seam: `?dice=4-3,7-7` queues fixed dice pairs consumed
 * one per roll. Invalid entries are ignored. Never patches Math.random.
 */
function parseDiceQueue(): [number, number][] {
	if (typeof window === "undefined") return [];
	const raw = new URLSearchParams(window.location.search).get("dice");
	if (!raw) return [];
	const queue: [number, number][] = [];
	for (const part of raw.split(",")) {
		const match = /^(\d)-(\d)$/.exec(part.trim());
		if (!match) continue;
		const a = Number(match[1]);
		const b = Number(match[2]);
		if (a >= 1 && a <= 6 && b >= 1 && b <= 6) queue.push([a, b]);
	}
	return queue;
}

interface PendingSleep {
	timer: ReturnType<typeof setTimeout>;
	resolve: (ok: boolean) => void;
}

class GameStore {
	screen = $state<Screen>("setup");
	game = $state<GameState | null>(null);
	/** True while the view-layer choreography queue is playing a turn. */
	busy = $state(false);
	dice = $state<DiceView | null>(null);
	/** View-layer rendered ring index per player id (drives token motion). */
	rendered = $state<Record<number, number>>({});
	/** Current flight step duration (ms) — token transition pacing. */
	stepMs = $state(STEP_MS_MAX);
	fx = $state<FxInstance[]>([]);
	log = $state<LogLine[]>([]);

	private generation = 0;
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private pending = new Set<PendingSleep>();
	private queueSeed = parseDiceQueue();
	private queue: [number, number][] = [...this.queueSeed];

	get activePlayer(): Player | null {
		return this.game?.players[this.game.currentPlayerIndex] ?? null;
	}

	startGame(count: 2 | 3 | 4): void {
		this.cancelChoreography();
		const state = createGame(count);
		this.game = state;
		this.rendered = Object.fromEntries(state.players.map((p) => [p.id, 0]));
		this.dice = null;
		this.stepMs = STEP_MS_MAX;
		this.log = [
			{
				id: nextId(),
				text: `Mission start — ${count} ships deployed to Earth (Sector 00). Awaiting launch orders.`,
				tone: "ion",
			},
		];
		this.screen = "board";
	}

	newGame(): void {
		this.cancelChoreography();
		this.queue = [...this.queueSeed];
		this.game = null;
		this.dice = null;
		this.rendered = {};
		this.log = [];
		this.screen = "setup";
	}

	roll(): void {
		const state = this.game;
		if (!state || this.busy || state.phase !== "await-roll") return;
		const pair = this.queue.shift() ?? randomDice();
		const next = rollDiceAndMove(state, { rng: () => pair });
		this.game = next;
		this.busy = true;
		void this.choreographRoll(next);
	}

	endTurnAction(): void {
		const state = this.game;
		if (!state || this.busy || state.phase !== "await-end") return;
		this.game = endTurn(state);
	}

	burnFuel(): void {
		const state = this.game;
		const active = this.activePlayer;
		if (!state || !active?.inBlackHole || this.busy || state.phase !== "await-roll") return;
		this.game = payFuel(state);
		this.appendEventLog(this.game.events);
	}

	private cancelChoreography(): void {
		this.generation += 1;
		for (const entry of this.pending) {
			clearTimeout(entry.timer);
			entry.resolve(false);
		}
		this.pending.clear();
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
		this.fx = [];
		this.busy = false;
	}

	private sleep(ms: number, gen: number): Promise<boolean> {
		return new Promise<boolean>((resolve) => {
			const entry: PendingSleep = {
				timer: setTimeout(
					() => {
						this.pending.delete(entry);
						resolve(this.generation === gen);
					},
					Math.max(0, ms),
				),
				resolve,
			};
			this.pending.add(entry);
		});
	}

	private schedule(fn: () => void, ms: number): void {
		const timer = setTimeout(
			() => {
				this.timers.delete(timer);
				fn();
			},
			Math.max(0, ms),
		);
		this.timers.add(timer);
	}

	private spawnFx(
		kind: FxKind,
		playerId: number,
		space: number,
		to: number,
		duration: number,
	): void {
		const fx: FxInstance = { id: nextId(), kind, playerId, space, to, duration };
		this.fx = [...this.fx, fx];
		this.schedule(() => {
			this.fx = this.fx.filter((f) => f.id !== fx.id);
		}, duration);
	}

	private async choreographRoll(next: GameState): Promise<void> {
		const gen = this.generation;
		const active = next.players[next.currentPlayerIndex];
		if (!active) return;
		try {
			const settled = next.players[next.currentPlayerIndex];
			if (!settled) return;
			const dice = next.dice ?? [1, 1];

			if (prefersReducedMotion()) {
				this.dice = { a: dice[0], b: dice[1], tumbling: false, key: nextId() };
				this.rendered = { ...this.rendered, [active.id]: settled.pos };
				this.appendEventLog(next.events);
				return;
			}

			// Beat 1 — 3D dice tumble + settle hold.
			this.dice = { a: dice[0], b: dice[1], tumbling: true, key: nextId() };
			let elapsed = DICE_TUMBLE_MS;
			if (!(await this.sleep(DICE_TUMBLE_MS, gen))) return;
			this.dice = { ...this.dice, tumbling: false };
			elapsed += DICE_SETTLE_MS;
			if (!(await this.sleep(DICE_SETTLE_MS, gen))) return;

			const moved = next.events.find((e) => e.type === "moved");
			const warp = next.events.find((e) => e.type === "warp");

			// Beat 2 — tile-by-tile flight with Z-lift hops.
			if (moved?.type === "moved") {
				this.stepMs = stepDuration(moved.path.length);
				const passesEarth = next.events.some((e) => e.type === "earthPayout");
				for (const tile of moved.path) {
					this.rendered = { ...this.rendered, [active.id]: tile };
					if (tile === 0 && passesEarth) {
						this.spawnFx("earth", active.id, 0, 0, EARTH_FX_MS);
					}
					elapsed += this.stepMs;
					if (!(await this.sleep(this.stepMs, gen))) return;
				}
			}

			if (warp?.type === "warp") {
				// Beat 3 — wormhole streak; arrival folds into the exit shockwave.
				const dur = fxDuration(elapsed, WARP_MS_MAX);
				this.spawnFx("warp", active.id, warp.from, warp.to, dur);
				if (warp.passesEarth) this.spawnFx("earth", active.id, 0, 0, EARTH_FX_MS);
				this.schedule(
					() => {
						this.rendered = { ...this.rendered, [active.id]: warp.to };
					},
					Math.floor(dur / 2),
				);
				elapsed += dur;
				if (!(await this.sleep(dur, gen))) return;
			} else if (next.events.some((e) => e.type === "trapped")) {
				// Beat 4 — Black Hole capture spiral as the arrival beat. The
				// arrival pulse shrinks first so the spiral floor stays inside
				// the 3.2s turn budget (REV-1).
				const beats = captureBeats(elapsed);
				if (beats.arrival > 0) {
					elapsed += beats.arrival;
					if (!(await this.sleep(beats.arrival, gen))) return;
				}
				this.spawnFx("capture", active.id, 14, 14, beats.spiral);
				elapsed += beats.spiral;
				if (!(await this.sleep(beats.spiral, gen))) return;
			} else {
				// Arrival pulse before the commander acts.
				if (!(await this.sleep(ARRIVAL_MS, gen))) return;
			}

			this.appendEventLog(next.events);
		} finally {
			if (this.generation === gen) this.busy = false;
		}
	}

	private appendEventLog(events: readonly TurnEvent[]): void {
		for (const event of events) {
			const player = this.game?.players.find((p) => p.id === event.playerId);
			const name = player ? callsign(player) : `SHIP-${event.playerId + 1}`;
			switch (event.type) {
				case "moved":
					this.pushLog(`${name} advanced to Sector ${pad2(event.to)}.`, "ion");
					break;
				case "warp":
					this.pushLog(
						`${name} warped via ${BOARD[event.from]?.name ?? "Wormhole"} → Sector ${pad2(event.to)}.`,
						"violet",
					);
					break;
				case "earthPayout":
					this.pushLog(
						`Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited to ${name}.`,
						"mint",
					);
					break;
				case "trapped":
					this.pushLog(`Event Horizon lock — ${name} captured at Sector 14.`, "crimson");
					break;
				case "fuelPaid":
					this.pushLog(`Thruster fuel burned: -${event.amount} CR.`, "amber");
					break;
				case "freed": {
					const by =
						event.by === "doubles"
							? `Doubles lock! ${name} breaks the Event Horizon.`
							: event.by === "fuel"
								? `${name} burned fuel and escaped the Event Horizon.`
								: `Fuel reserves depleted — ${name} auto-released from the Event Horizon.`;
					this.pushLog(by, "mint");
					break;
				}
			}
		}
	}

	private pushLog(text: string, tone: LogTone): void {
		this.log = [...this.log.slice(-39), { id: nextId(), text, tone }];
	}
}

export const game = new GameStore();
