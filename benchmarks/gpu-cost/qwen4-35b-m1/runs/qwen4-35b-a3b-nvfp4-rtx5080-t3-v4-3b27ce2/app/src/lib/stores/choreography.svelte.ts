/**
 * Choreography director (view layer only).
 *
 * Plays staged 3D beats — dice tumble, tile-by-tile ship hops, wormhole warp,
 * Black Hole capture, Earth flyby — over engine state that has ALREADY settled
 * synchronously. Purely view-side: cancellable (generation token + tracked
 * timers), zero orphan timers on reset/unmount, and every duration collapses
 * to 0ms under `prefers-reduced-motion`.
 *
 * Timing budget (docs/DESIGN-BRIEF.md §5): dice 700 + settle 200 + 12 hops ×
 * 170 + arrival 200 = 3.14s worst case ≤ 3.2s. Warp (850ms) and capture
 * (800ms) set-pieces SUBSUME the arrival beat (the flight's final landing
 * pulse), keeping a full turn ≤ ~3.99s, comfortably under Playwright's 5s
 * assertion ceiling; E2E asserts via the settled seam regardless.
 */

import { SvelteSet } from "svelte/reactivity";
import { browser } from "$app/environment";
import { ringBankDeg } from "../components/board/geometry";
import type { DiceResult, GameEvent } from "../engine/types";

export const BEAT = {
	diceTumble: 700,
	diceSettle: 200,
	hop: 170,
	arrival: 200,
	warp: 850,
	capture: 800,
	held: 450,
	freed: 350,
	grantBadge: 750,
} as const;

export type TokenMode = "docked" | "hopping" | "warping" | "captured" | "held";
export type DicePhase = "idle" | "tumbling" | "settled";

export interface TokenView {
	pos: number;
	mode: TokenMode;
	/** Increments per beat to retrigger CSS/WAAPI animations. */
	hopSeq: number;
	/** Banking roll in degrees for the current hop. */
	bank: number;
}

export interface GrantFx {
	playerId: number;
	amount: number;
	seq: number;
}

export interface WarpFx {
	playerId: number;
	from: number;
	to: number;
	seq: number;
}

interface ChoreographyState {
	tokens: TokenView[];
	grantFx: GrantFx | null;
	warpFx: WarpFx | null;
	dicePhase: DicePhase;
	dice: readonly [number, number] | null;
	diceSeq: number;
	busy: boolean;
	reducedMotion: boolean;
	hopMs: number;
}

export const choreography = $state<ChoreographyState>({
	tokens: [],
	grantFx: null,
	warpFx: null,
	dicePhase: "idle",
	dice: null,
	diceSeq: 0,
	busy: false,
	reducedMotion: false,
	hopMs: BEAT.hop,
});

let generation = 0;
let grantSeq = 0;
let warpSeq = 0;
let currentRun: Promise<void> = Promise.resolve();
const timers = new SvelteSet<ReturnType<typeof setTimeout>>();
const pendingResolvers: Array<() => void> = [];

/** Registers the reduced-motion listener; returns a cleanup for `$effect`. */
export function initMotionPreference(): () => void {
	if (!browser) return () => {};
	const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
	const sync = () => {
		choreography.reducedMotion = mq.matches;
		choreography.hopMs = mq.matches ? 0 : BEAT.hop;
	};
	sync();
	mq.addEventListener("change", sync);
	return () => mq.removeEventListener("change", sync);
}

export function syncTokens(playerCount: number): void {
	choreography.tokens = Array.from(
		{ length: playerCount },
		(): TokenView => ({
			pos: 0,
			mode: "docked",
			hopSeq: 0,
			bank: 0,
		}),
	);
}

/** Cancel all queued beats (reset / unmount / new game). Safe to call anytime. */
export function cancel(): void {
	generation += 1;
	for (const id of timers) clearTimeout(id);
	timers.clear();
	const resolvers = pendingResolvers.splice(0);
	for (const resolve of resolvers) resolve();
	choreography.busy = false;
	choreography.dicePhase = "idle";
	choreography.dice = null;
	choreography.warpFx = null;
	choreography.grantFx = null;
}

export function reset(playerCount: number): void {
	cancel();
	syncTokens(playerCount);
}

/** Settled-state seam: resolves when the current beat sequence drains. */
export function settled(): Promise<void> {
	return currentRun;
}

function wait(ms: number): Promise<void> {
	if (choreography.reducedMotion || ms <= 0) return Promise.resolve();
	return new Promise((resolve) => {
		const finish = () => {
			clearTimeout(id);
			timers.delete(id);
			const idx = pendingResolvers.indexOf(finish);
			if (idx >= 0) pendingResolvers.splice(idx, 1);
			resolve();
		};
		const id = setTimeout(finish, ms);
		timers.add(id);
		pendingResolvers.push(finish);
	});
}

function alive(gen: number): boolean {
	return gen === generation;
}

export function playRoll(dice: DiceResult, events: readonly GameEvent[]): void {
	if (choreography.busy) return;
	generation += 1;
	choreography.busy = true;
	currentRun = runSequence(dice, events, generation);
}

/** Runs event beats without a dice phase (manual fuel payment). */
export function playEvents(events: readonly GameEvent[]): void {
	if (choreography.busy) return;
	generation += 1;
	choreography.busy = true;
	currentRun = runSequence(null, events, generation);
}

async function runSequence(
	dice: DiceResult | null,
	events: readonly GameEvent[],
	gen: number,
): Promise<void> {
	if (dice) {
		choreography.dice = dice.dice;
		choreography.diceSeq += 1;
		choreography.dicePhase = "tumbling";
		await wait(BEAT.diceTumble);
		if (!alive(gen)) return;
		await wait(BEAT.diceSettle);
		if (!alive(gen)) return;
		choreography.dicePhase = "settled";
	}

	for (let i = 0; i < events.length; i += 1) {
		if (!alive(gen)) return;
		const event = events[i];
		if (!event) continue;
		switch (event.type) {
			case "moved":
				await playMove(event, events, i, gen);
				break;
			case "earth-grant":
				fireGrant(event, gen);
				break;
			case "warp":
				await playWarp(event, gen);
				break;
			case "blackhole-capture":
				await playCapture(event);
				break;
			case "blackhole-held":
				await playHeld(event, gen);
				break;
			case "blackhole-freed":
				await playFreed(event);
				break;
		}
	}

	if (alive(gen)) choreography.busy = false;
}

async function playMove(
	event: Extract<GameEvent, { type: "moved" }>,
	events: readonly GameEvent[],
	index: number,
	gen: number,
): Promise<void> {
	const token = choreography.tokens[event.playerId];
	if (!token) return;
	for (const tile of event.path) {
		token.pos = tile;
		token.bank = ringBankDeg(tile);
		token.mode = "hopping";
		token.hopSeq += 1;
		await wait(choreography.hopMs);
		if (!alive(gen)) return;
	}
	token.mode = "docked";
	// Arrival beat is subsumed when a warp/capture set-piece immediately follows.
	const next = events[index + 1];
	const subsumed = next?.type === "warp" || next?.type === "blackhole-capture";
	if (!subsumed) await wait(BEAT.arrival);
}

async function playWarp(event: Extract<GameEvent, { type: "warp" }>, gen: number): Promise<void> {
	const token = choreography.tokens[event.playerId];
	if (!token) return;
	token.mode = "warping";
	warpSeq += 1;
	choreography.warpFx = { playerId: event.playerId, from: event.from, to: event.to, seq: warpSeq };
	await wait(BEAT.warp);
	if (!alive(gen)) return;
	token.pos = event.to;
	token.bank = 0;
	token.mode = "docked";
	choreography.warpFx = null;
}

async function playCapture(
	event: Extract<GameEvent, { type: "blackhole-capture" }>,
): Promise<void> {
	const token = choreography.tokens[event.playerId];
	if (!token) return;
	token.mode = "captured";
	token.bank = 0;
	token.hopSeq += 1;
	await wait(BEAT.capture);
}

async function playHeld(
	event: Extract<GameEvent, { type: "blackhole-held" }>,
	gen: number,
): Promise<void> {
	const token = choreography.tokens[event.playerId];
	if (!token) return;
	token.mode = "held";
	token.hopSeq += 1;
	await wait(BEAT.held);
	if (!alive(gen)) return;
	token.mode = "captured";
}

async function playFreed(event: Extract<GameEvent, { type: "blackhole-freed" }>): Promise<void> {
	const token = choreography.tokens[event.playerId];
	if (!token) return;
	token.mode = "docked";
	token.hopSeq += 1;
	await wait(BEAT.freed);
}

/** Earth flyby badge — runs concurrently with the flight (non-blocking). */
function fireGrant(event: Extract<GameEvent, { type: "earth-grant" }>, gen: number): void {
	if (choreography.reducedMotion) return;
	grantSeq += 1;
	const seq = grantSeq;
	choreography.grantFx = { playerId: event.playerId, amount: event.amount, seq };
	const id = setTimeout(() => {
		timers.delete(id);
		if (alive(gen) && choreography.grantFx?.seq === seq) choreography.grantFx = null;
	}, BEAT.grantBadge);
	timers.add(id);
}
