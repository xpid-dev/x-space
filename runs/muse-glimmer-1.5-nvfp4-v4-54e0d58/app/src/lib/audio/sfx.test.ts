import { get } from "svelte/store";
import { beforeEach, describe, expect, it } from "vitest";
import {
	acceptTrade,
	auctionBid,
	createGame,
	passProperty,
	proposeTrade,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { GameState, Player } from "$lib/engine/types";
import {
	createMutedStore,
	MUTE_KEY,
	playAuctionBid,
	playAuctionWon,
	playBlackHole,
	playBuild,
	playCredits,
	playDice,
	playStep,
	playTradeAccept,
	playTradeDecline,
	playTransitionEffects,
	playWarp,
	setAudioContextFactory,
} from "./sfx";

function fakeStorage(seed: Record<string, string> = {}) {
	const map = new Map(Object.entries(seed));
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		map,
	};
}

/** rng yielding dice faces in order: face f -> (f - 0.5) / 6. */
function diceRng(faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return (face - 0.5) / 6;
	};
}

function atPosition(state: GameState, position: number, patch: Partial<Player> = {}): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, position, ...patch } : p,
	);
	return { ...state, players };
}

/** Force the next draw from `deck` to yield `cardId` (drawFromDeck takes drawPile[0]). */
function withDeckTop(
	state: GameState,
	deck: "cosmic-anomaly" | "subspace",
	cardId: string,
): GameState {
	return {
		...state,
		decks: { ...state.decks, [deck]: { drawPile: [cardId], discardPile: [] } },
	};
}

// Recording AudioContext: counts oscillators (tone) and buffer sources
// (noise bursts) so playTransitionEffects dispatch can be asserted.
const counts = { tones: 0, noise: 0 };
function fakeNode() {
	return {
		connect: () => fakeNode(),
		start: () => undefined,
		stop: () => undefined,
	};
}
class FakeAudioContext {
	currentTime = 0;
	sampleRate = 44100;
	state = "running";
	destination = {};
	createOscillator() {
		counts.tones += 1;
		return {
			...fakeNode(),
			type: "",
			frequency: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
		};
	}
	createGain() {
		return {
			...fakeNode(),
			gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
		};
	}
	createBuffer() {
		return { getChannelData: () => new Float32Array(1) };
	}
	createBufferSource() {
		counts.noise += 1;
		return fakeNode();
	}
	resume() {
		return Promise.resolve();
	}
}

function useFakeAudio() {
	counts.tones = 0;
	counts.noise = 0;
	setAudioContextFactory(() => FakeAudioContext as unknown as typeof AudioContext);
}

describe("sfx", () => {
	beforeEach(() => setAudioContextFactory(null));

	it("play functions never throw without an AudioContext", () => {
		expect(() => {
			playDice();
			playStep();
			playWarp();
			playBlackHole();
			playCredits();
			playBuild();
			playTransitionEffects(null, createGame(2, { rng: () => 0.5 }));
		}).not.toThrow();
	});

	it("playTransitionEffects rattles the dice and steps on a plain roll", () => {
		useFakeAudio();
		const prev = createGame(2, { rng: () => 0.5 });
		const next = rollDiceAndMove(prev, diceRng([2, 1]), () => 0.5);
		expect(next.players[0]?.position).toBe(3);
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3); // playDice: three rattle bursts
		expect(counts.tones).toBe(2); // playDice tail tone + playStep
	});

	it("playTransitionEffects warps (not steps) when a dice landing hits a wormhole", () => {
		useFakeAudio();
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 5);
		const next = rollDiceAndMove(prev, diceRng([1, 1]), () => 0.5);
		expect(next.players[0]?.position).toBe(21); // raw landing 7 warps +14
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3); // dice rattle
		expect(counts.tones).toBe(3); // playDice tail tone + playWarp (2 tones)
	});

	// Card moves settle inside the same roll commit as the dice move
	// (hasRolled false -> true, pendingAction type "card"). These tests
	// drive the real engine, never a fabricated hasRolled:true state.
	it("playTransitionEffects steps (not warps) on a move-to card jumping past the dice landing", () => {
		useFakeAudio();
		// 2+2 from Earth lands on Cosmic Anomaly (4); Hyperjump teleports to 27.
		const prev = withDeckTop(
			createGame(2, { rng: () => 0.5 }),
			"cosmic-anomaly",
			"cosmic-anomaly:hyperjump",
		);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		expect(next.players[0]?.position).toBe(27);
		expect(next.pendingAction?.type).toBe("card");
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3); // dice rattle
		expect(counts.tones).toBe(2); // playDice tail tone + playStep
	});

	it("playTransitionEffects warps on a move-to card landing on a wormhole", () => {
		useFakeAudio();
		// Cosmic Anomaly (4) -> Wormhole Drift moves to 7 and warps to 21.
		const prev = withDeckTop(
			createGame(2, { rng: () => 0.5 }),
			"cosmic-anomaly",
			"cosmic-anomaly:wormhole-drift",
		);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		expect(next.players[0]?.position).toBe(21);
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3); // dice rattle
		expect(counts.tones).toBe(3); // playDice tail tone + playWarp (2 tones)
	});

	it("playTransitionEffects steps (not warps) on a move-back card", () => {
		useFakeAudio();
		// Cosmic Anomaly (4) -> Asteroid Backtrack moves back 8 to space 24.
		// Move-back never warps, even though the ship displaced from the
		// raw dice landing.
		const prev = withDeckTop(
			createGame(2, { rng: () => 0.5 }),
			"cosmic-anomaly",
			"cosmic-anomaly:backtrack",
		);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		expect(next.players[0]?.position).toBe(24);
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3); // dice rattle
		expect(counts.tones).toBe(2); // playDice tail tone + playStep
	});

	it("playTransitionEffects steps (not warps) on a move-forward card", () => {
		useFakeAudio();
		// Cosmic Anomaly (4) -> Gravity Slingshot advances 6 to space 10.
		const prev = withDeckTop(
			createGame(2, { rng: () => 0.5 }),
			"cosmic-anomaly",
			"cosmic-anomaly:slingshot",
		);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		expect(next.players[0]?.position).toBe(10);
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3); // dice rattle
		expect(counts.tones).toBe(2); // playDice tail tone + playStep
	});

	it("playTransitionEffects rattles the dice even when a trapped ship does not move", () => {
		useFakeAudio();
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 14, { inBlackHole: true });
		const next = rollDiceAndMove(prev, diceRng([1, 2]), () => 0.5);
		expect(next.players[0]?.position).toBe(14);
		playTransitionEffects(prev, next);
		expect(counts.noise).toBe(3);
		expect(counts.tones).toBe(1); // playDice tail tone only
	});

	it("auction and trade cues fire from state diffs, before generic build/credits sounds", () => {
		useFakeAudio();
		const prev = rollDiceAndMove(createGame(2, { rng: () => 0.5 }), diceRng([1, 1]), () => 0.5);
		const auction = passProperty(prev);
		playTransitionEffects(prev, auction);
		expect(counts.tones).toBe(0); // opening an auction is silent
		const won = auctionBid(auction);
		playTransitionEffects(auction, won);
		expect(counts.tones).toBe(4); // playAuctionWon fanfare, not playBuild
		counts.tones = 0;
		const traded = {
			...createGame(2, { rng: () => 0.5 }),
			ownership: {
				2: { ownerId: 0 as const, outposts: 0 as const, starbase: false, mortgaged: false },
			},
		};
		const proposed = proposeTrade(traded, {
			proposerId: 0,
			recipientId: 1,
			proposerCredits: 0,
			recipientCredits: 60,
			proposerIndices: [2],
			recipientIndices: [],
			proposerThrusters: 0,
			recipientThrusters: 0,
		});
		const accepted = acceptTrade(proposed);
		playTransitionEffects(proposed, accepted);
		expect(counts.tones).toBe(2); // playTradeAccept
	});

	it("auction bid and trade decline cues play directly", () => {
		useFakeAudio();
		playAuctionBid();
		expect(counts.tones).toBe(2);
		counts.tones = 0;
		playTradeDecline();
		expect(counts.tones).toBe(2);
		counts.tones = 0;
		playAuctionWon();
		expect(counts.tones).toBe(4);
		counts.tones = 0;
		playTradeAccept();
		expect(counts.tones).toBe(2);
	});

	it("mute store round-trips through injected storage", () => {
		const storage = fakeStorage();
		const store = createMutedStore(storage);
		expect(get(store)).toBe(false);
		store.set(true);
		expect(storage.map.get(MUTE_KEY)).toBe("1");
		expect(get(createMutedStore(storage))).toBe(true);
		store.set(false);
		expect(get(createMutedStore(storage))).toBe(false);
	});

	it("mute store starts muted when storage says so and tolerates hostile storage", () => {
		expect(get(createMutedStore(fakeStorage({ [MUTE_KEY]: "1" })))).toBe(true);
		const hostile = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		expect(() => get(createMutedStore(hostile))).not.toThrow();
	});
});
