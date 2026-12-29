import { get, type Writable, writable } from "svelte/store";
import type { GameState } from "$lib/engine/types";
import { analyzeRoll } from "$lib/graphics/effects";
import { defaultStorage, type ReadWriteStorage } from "$lib/stores/storage";

export const MUTE_KEY = "xspace.muted.v1";

type StorageLike = ReadWriteStorage;

/** Factory so tests can inject storage; the singleton uses real localStorage. */
export function createMutedStore(
	storage: StorageLike | null = defaultStorage(),
): Writable<boolean> {
	let initial: boolean;
	try {
		initial = storage?.getItem(MUTE_KEY) === "1";
	} catch {
		initial = false;
	}
	const store = writable(initial);
	store.subscribe((value) => {
		try {
			storage?.setItem(MUTE_KEY, value ? "1" : "0");
		} catch {
			// Mute is a preference; storage failures must never break play.
		}
	});
	return store;
}

export const muted: Writable<boolean> = createMutedStore();

type AudioContextCtor = typeof AudioContext;

let contextFactory: (() => AudioContextCtor | null) | null = null;
let cachedContext: AudioContext | null = null;

/** Test seam: inject an AudioContext constructor factory (or null to force no-op). */
export function setAudioContextFactory(factory: (() => AudioContextCtor | null) | null): void {
	contextFactory = factory;
	cachedContext = null;
}

function ensureContext(): AudioContext | null {
	try {
		if (cachedContext) {
			if (cachedContext.state === "suspended") void cachedContext.resume();
			return cachedContext;
		}
		const Ctor =
			contextFactory?.() ??
			(typeof window === "undefined"
				? null
				: (window.AudioContext ??
					(window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ??
					null));
		if (!Ctor) return null;
		cachedContext = new Ctor();
		if (cachedContext.state === "suspended") void cachedContext.resume();
		return cachedContext;
	} catch {
		return null;
	}
}

function tone(
	ctx: AudioContext,
	freqFrom: number,
	freqTo: number,
	duration: number,
	type: OscillatorType,
	peak = 0.12,
	delay = 0,
): void {
	const start = ctx.currentTime + delay;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freqFrom, start);
	osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), start + duration);
	gain.gain.setValueAtTime(0.0001, start);
	gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	osc.connect(gain).connect(ctx.destination);
	osc.start(start);
	osc.stop(start + duration + 0.05);
}

function noiseBurst(ctx: AudioContext, duration: number, peak = 0.1, delay = 0): void {
	const start = ctx.currentTime + delay;
	const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	const gain = ctx.createGain();
	gain.gain.setValueAtTime(peak, start);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	source.connect(gain).connect(ctx.destination);
	source.start(start);
}

function withAudio(fn: (ctx: AudioContext) => void): void {
	try {
		if (get(muted)) return;
		const ctx = ensureContext();
		if (!ctx) return;
		fn(ctx);
	} catch {
		// Audio is decoration: never throw, never block a transition.
	}
}

export function playDice(): void {
	withAudio((ctx) => {
		noiseBurst(ctx, 0.06, 0.12);
		noiseBurst(ctx, 0.06, 0.12, 0.09);
		noiseBurst(ctx, 0.06, 0.14, 0.18);
		tone(ctx, 220, 160, 0.08, "triangle", 0.06, 0.22);
	});
}

export function playStep(): void {
	withAudio((ctx) => tone(ctx, 520, 760, 0.09, "sine", 0.1));
}

export function playWarp(): void {
	withAudio((ctx) => {
		tone(ctx, 90, 1400, 0.5, "sine", 0.14);
		tone(ctx, 180, 2400, 0.5, "triangle", 0.06, 0.05);
	});
}

export function playBlackHole(): void {
	withAudio((ctx) => {
		tone(ctx, 55, 32, 1.0, "sawtooth", 0.16);
		tone(ctx, 38, 26, 1.0, "sine", 0.18, 0.08);
		noiseBurst(ctx, 0.9, 0.05);
	});
}

export function playCredits(): void {
	withAudio((ctx) => {
		tone(ctx, 880, 880, 0.12, "sine", 0.12);
		tone(ctx, 1318, 1318, 0.18, "sine", 0.12, 0.1);
	});
}

export function playAuctionBid(): void {
	withAudio((ctx) => {
		tone(ctx, 520, 780, 0.12, "triangle", 0.11);
		tone(ctx, 1040, 1240, 0.1, "sine", 0.07, 0.08);
	});
}

export function playAuctionWon(): void {
	withAudio((ctx) => {
		tone(ctx, 440, 440, 0.12, "triangle", 0.12);
		tone(ctx, 554, 554, 0.12, "triangle", 0.12, 0.11);
		tone(ctx, 659, 659, 0.12, "triangle", 0.12, 0.22);
		tone(ctx, 880, 880, 0.22, "triangle", 0.13, 0.33);
	});
}

export function playTradeAccept(): void {
	withAudio((ctx) => {
		tone(ctx, 587, 587, 0.12, "sine", 0.12);
		tone(ctx, 880, 880, 0.2, "sine", 0.12, 0.1);
	});
}

export function playTradeDecline(): void {
	withAudio((ctx) => {
		tone(ctx, 330, 262, 0.18, "sine", 0.11);
		tone(ctx, 262, 196, 0.2, "sine", 0.11, 0.14);
	});
}

export function playBuild(): void {
	withAudio((ctx) => {
		tone(ctx, 140, 90, 0.12, "square", 0.08);
		tone(ctx, 660, 880, 0.14, "triangle", 0.12, 0.1);
	});
}

/**
 * View-layer diffing: fire one contextual sound per state transition.
 * A roll (hasRolled false → true) rattles the dice — even when a trapped
 * ship does not move. Warp detection replays the engine's movement from
 * the dice landing: the engine applies the +14 warp after the dice
 * travel, and a card drawn on the landing moves the ship again inside
 * the same commit (hasRolled is already true), so a settled position
 * differing from the raw dice landing proves nothing — move-back,
 * move-to and move-forward cards all displace the ship. Only a
 * pre-warp landing on a wormhole warps, so the card's effect is
 * recomputed from the dice-settled position when a card is pending;
 * move-back never warps. Per-step blips are intentionally collapsed to
 * one step sound because the engine settles whole moves atomically. A
 * newly trapped ship rumbles; new ownership or a raised build tier
 * confirms a build; any credit gain chimes.
 */
export function playTransitionEffects(prev: GameState | null, next: GameState): void {
	try {
		if (!prev) return;
		if (prev.winnerId === null && next.winnerId !== null) {
			playCredits();
			return;
		}
		// Auction/trade transitions first: their ownership/credit changes
		// must not fall through to the generic build/credits branches.
		const prevAuction = prev.pendingAction?.type === "auction" ? prev.pendingAction : null;
		const nextAuction = next.pendingAction?.type === "auction" ? next.pendingAction : null;
		if (prevAuction && nextAuction && nextAuction.currentBid > prevAuction.currentBid) {
			playAuctionBid();
			return;
		}
		// AI trades resolve synchronously (no pendingTrade ever set), so
		// accept/decline are detected from the log tail, not the slot.
		if (next.log.length > prev.log.length) {
			const last = next.log.at(-1);
			if (last?.kind === "auction" && last.message.includes("won the auction")) {
				playAuctionWon();
				return;
			}
			if (last?.kind === "trade" && last.message.includes("Trade accepted")) {
				playTradeAccept();
				return;
			}
			if (last?.kind === "trade" && last.message.includes("declined")) {
				playTradeDecline();
				return;
			}
		}
		const prevPlayer = prev.players[prev.currentPlayerIndex];
		const nextPlayer = next.players[next.currentPlayerIndex];
		if (prevPlayer && nextPlayer && !prevPlayer.inBlackHole && nextPlayer.inBlackHole) {
			playBlackHole();
			return;
		}
		const samePlayer = prevPlayer?.id === nextPlayer?.id;
		if (samePlayer && prevPlayer && nextPlayer && !prev.hasRolled && next.hasRolled) {
			playDice();
		}
		if (samePlayer && prevPlayer && nextPlayer && prevPlayer.position !== nextPlayer.position) {
			if (!prev.hasRolled && next.hasRolled && next.lastRoll) {
				// Shared replay (graphics/effects.ts): dice landing first,
				// card move recomputed from the dice-settled position.
				if (analyzeRoll(prev, next).warped) playWarp();
				else playStep();
			} else {
				// The engine only moves ships on a roll; any other settled
				// displacement is a plain step.
				playStep();
			}
		}
		const built = Object.entries(next.ownership).some(([index, ownership]) => {
			if (!ownership) return false;
			const before = prev.ownership[Number(index)];
			return (
				!before ||
				before.ownerId !== ownership.ownerId ||
				before.outposts !== ownership.outposts ||
				before.starbase !== ownership.starbase
			);
		});
		if (built) playBuild();
		else if (
			next.players.some((p) => (prev.players.find((q) => q.id === p.id)?.credits ?? 0) < p.credits)
		) {
			playCredits();
		}
	} catch {
		// Never let audio break a transition.
	}
}
