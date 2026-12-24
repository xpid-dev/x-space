import { describe, expect, it } from "vitest";
import { CARDS } from "$lib/engine/cards";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	AI_SPEED_KEY,
	browserStorage,
	clearSave,
	LEGACY_SAVE_KEY,
	LEGACY_V2_KEY,
	loadAiSpeed,
	loadMuted,
	loadSave,
	migrateSaveV1,
	migrateSaveV2,
	parseAiSpeed,
	SAVE_KEY,
	SAVE_VERSION,
	type SaveEnvelope,
	type StorageLike,
	validateEnvelope,
	writeAiSpeed,
	writeMuted,
	writeSave,
} from "./persistence";

/** In-memory StorageLike fake — the unit-test seam for persistence. */
function fakeStorage(
	initial: Record<string, string> = {},
): StorageLike & { dump(): Record<string, string> } {
	const map = new Map(Object.entries(initial));
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
		dump: () => Object.fromEntries(map),
	};
}

/** A minimal valid match state for envelope construction. */
function sampleState(): GameState {
	return createGame(2, { dealRng: () => 0.5 });
}

function sampleEnvelope(state: GameState = sampleState()): SaveEnvelope {
	return {
		v: SAVE_VERSION,
		savedAt: 1_700_000_000_000,
		playerCount: 2,
		startOptions: { names: ["Nova", "Rigel"] },
		state,
		prompt: null,
		log: ["Mission start — 2 ships docked at Earth."],
	};
}

/**
 * A valid envelope as a raw, freely-mutable parsed payload — exactly what
 * `validateEnvelope` receives from JSON.parse, so tamper tests mutate fields
 * without fighting the engine's readonly types.
 */
function rawSave(): Record<string, unknown> {
	return JSON.parse(JSON.stringify(sampleEnvelope())) as Record<string, unknown>;
}

describe("persistence — round trip", () => {
	it("writes and loads a valid envelope unchanged", () => {
		const storage = fakeStorage();
		const envelope = sampleEnvelope();
		expect(writeSave(storage, envelope)).toBe(true);
		expect(loadSave(storage)).toEqual(envelope);
	});

	it("persists a pending card prompt (its cardId lives only there)", () => {
		const storage = fakeStorage();
		const envelope = sampleEnvelope();
		const prompt = { kind: "card", deck: "anomaly", cardId: "hyperjump" } as const;
		expect(writeSave(storage, { ...envelope, prompt })).toBe(true);
		expect(loadSave(storage)?.prompt).toEqual(prompt);
	});

	it("never persists events — the envelope carries state only", () => {
		const storage = fakeStorage();
		writeSave(storage, sampleEnvelope());
		const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? "{}") as Record<string, unknown>;
		expect(raw.events).toBeUndefined();
		expect(raw.state).toBeDefined();
	});
});

describe("persistence — corrupt & incompatible saves", () => {
	it("drops garbage JSON and removes the key", () => {
		const storage = fakeStorage({ [SAVE_KEY]: "{not json" });
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("drops a wrong schema version (future/past incompatible save)", () => {
		const storage = fakeStorage({
			[SAVE_KEY]: JSON.stringify({ ...sampleEnvelope(), v: SAVE_VERSION + 1 }),
		});
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("drops tampered deck ids (unknown card breaks drawCard/reshuffle)", () => {
		const storage = fakeStorage();
		const tampered = rawSave();
		const decks = (tampered.state as Record<string, unknown>).decks as Record<string, unknown>;
		const anomaly = decks.anomaly as Record<string, unknown>;
		anomaly.drawPile = ["not-a-card", ...(anomaly.drawPile as string[]).slice(1)];
		expect(writeSave(storage, tampered as unknown as SaveEnvelope)).toBe(false);
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		expect(validateEnvelope(tampered)).toBeNull();
	});

	it("drops out-of-range positions, credits, and ownership keys", () => {
		// Position out of bounds.
		const pos = rawSave();
		const posPlayers = (pos.state as Record<string, unknown>).players as Array<
			Record<string, unknown>
		>;
		posPlayers[0].position = 28;
		expect(validateEnvelope(pos)).toBeNull();
		// Negative credits.
		const credits = rawSave();
		const creditPlayers = (credits.state as Record<string, unknown>).players as Array<
			Record<string, unknown>
		>;
		creditPlayers[0].credits = -5;
		expect(validateEnvelope(credits)).toBeNull();
		// Ownership key off the ring.
		const owner = rawSave();
		const ownership = (owner.state as Record<string, unknown>).ownership as Record<string, unknown>;
		ownership["99"] = { ownerId: 0, upgrades: 0, mortgaged: false };
		expect(validateEnvelope(owner)).toBeNull();
		// Unknown upgrade tier.
		const tier = rawSave();
		const tierOwnership = (tier.state as Record<string, unknown>).ownership as Record<
			string,
			unknown
		>;
		tierOwnership["2"] = { ownerId: 0, upgrades: 9, mortgaged: false };
		expect(validateEnvelope(tier)).toBeNull();
	});

	it("drops bad dice, debt creditors, prompts, and roster shapes", () => {
		const dice = rawSave();
		(dice.state as Record<string, unknown>).dice = [0, 7];
		expect(validateEnvelope(dice)).toBeNull();

		const debt = rawSave();
		(debt.state as Record<string, unknown>).debt = { amount: 50, creditorId: 9 };
		expect(validateEnvelope(debt)).toBeNull();

		const prompt = rawSave();
		prompt.prompt = { kind: "buy", spaceIndex: 42 };
		expect(validateEnvelope(prompt)).toBeNull();

		const roster = rawSave();
		const rosterState = roster.state as Record<string, unknown>;
		rosterState.players = [rosterState.players as unknown];
		expect(validateEnvelope(roster)).toBeNull();

		const phase = rawSave();
		(phase.state as Record<string, unknown>).phase = "paused";
		expect(validateEnvelope(phase)).toBeNull();

		const mods = rawSave();
		const modState = mods.state as Record<string, unknown>;
		(modState.modifiers as Record<string, unknown>).quickStart = "yes";
		expect(validateEnvelope(mods)).toBeNull();
	});

	it("drops a playing match with fewer than two solvent ships", () => {
		const envelope = rawSave();
		const players = (envelope.state as Record<string, unknown>).players as Array<
			Record<string, unknown>
		>;
		players[1].bankrupt = true;
		expect(validateEnvelope(envelope)).toBeNull();
	});

	it("writeSave refuses to store anything validateEnvelope rejects", () => {
		const storage = fakeStorage();
		const bogus = { ...sampleEnvelope(), state: { players: "no" } } as unknown as SaveEnvelope;
		expect(writeSave(storage, bogus)).toBe(false);
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("survives a storage that throws on every access (private mode)", () => {
		const hostile: StorageLike = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
			removeItem: () => {
				throw new Error("denied");
			},
		};
		expect(loadSave(hostile)).toBeNull();
		expect(writeSave(hostile, sampleEnvelope())).toBe(false);
		expect(() => clearSave(hostile)).not.toThrow();
		expect(loadMuted(hostile)).toBe(false);
		expect(() => writeMuted(hostile, true)).not.toThrow();
	});

	it("browserStorage is null-safe outside the browser", () => {
		// Vitest runs in node: no localStorage global at all.
		expect(browserStorage()).toBeNull();
	});
});

describe("persistence — mute flag", () => {
	it("round-trips through storage and defaults to unmuted", () => {
		const storage = fakeStorage();
		expect(loadMuted(storage)).toBe(false);
		writeMuted(storage, true);
		expect(loadMuted(storage)).toBe(true);
		writeMuted(storage, false);
		expect(loadMuted(storage)).toBe(false);
	});
});

describe("persistence — real match states validate", () => {
	it("accepts every deck id the engine can deal", () => {
		const allIds = Object.values(CARDS).map((card) => card.id);
		expect(allIds.length).toBeGreaterThan(0);
		const envelope = sampleEnvelope();
		expect(validateEnvelope(envelope)).not.toBeNull();
	});
});

/**
 * A concrete legacy v1 payload — exactly what a Milestone 4 browser left in
 * `x-space/save/v1`: mid-match state, custom names, a modifier on, and NO
 * seat-controller metadata (v1 never carried it).
 */
const LEGACY_V1_FIXTURE: Record<string, unknown> = {
	v: 1,
	savedAt: 1_700_000_000_000,
	playerCount: 2,
	startOptions: {
		names: ["Nova", "Rigel"],
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: true },
	},
	state: {
		players: [
			{
				id: 0,
				name: "Nova",
				position: 5,
				credits: 1240,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				ship: { color: "#38bdf8", icon: "rocket" },
				keptCards: [],
			},
			{
				id: 1,
				name: "Rigel",
				position: 12,
				credits: 980,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				ship: { color: "#f472b6", icon: "rocket" },
				keptCards: [],
			},
		],
		currentPlayerIndex: 0,
		dice: [3, 4],
		ownership: {
			5: { ownerId: 0, upgrades: 1, mortgaged: false },
			12: { ownerId: 1, upgrades: 0, mortgaged: false },
		},
		phase: "playing",
		winnerId: null,
		victoryBy: null,
		debt: null,
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: true },
		round: 4,
		decks: {
			anomaly: { drawPile: [], discardPile: [] },
			transmission: { drawPile: [], discardPile: [] },
		},
	},
	prompt: null,
	log: ["Mission start — 2 ships docked at Earth.", "Nova rolls 3 + 4 = 7"],
};

describe("persistence — v1 → v3 migration (Milestone 7, chained through v2)", () => {
	it("migrates a legacy v1 fixture losslessly, defaulting every seat to Human", () => {
		const migrated = migrateSaveV1(LEGACY_V1_FIXTURE);
		expect(migrated).not.toBeNull();
		expect(migrated?.v).toBe(SAVE_VERSION);
		// Seat metadata injected: legacy players are Humans (Conservative profile
		// rides along as inert data until someone flips a seat to AI).
		expect(migrated?.startOptions?.controllers).toEqual(["human", "human"]);
		expect(migrated?.startOptions?.aiProfiles).toEqual(["conservative", "conservative"]);
		// Everything else passes through untouched — names, ships, modifiers,
		// positions, credits, ownership, dice, decks, log. The v3 negotiation
		// fields are the only additions: a v1 save could never hold one.
		expect(migrated?.startOptions?.names).toEqual(["Nova", "Rigel"]);
		expect(migrated?.startOptions?.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: true,
		});
		expect(migrated?.state).toEqual({
			...(LEGACY_V1_FIXTURE.state as object),
			auction: null,
			pendingTrade: null,
		});
		expect(migrated?.log).toEqual(LEGACY_V1_FIXTURE.log);
		expect(migrated?.savedAt).toBe(1_700_000_000_000);
	});

	it("loadSave migrates the legacy key in place: v3 written, v1 removed", () => {
		const storage = fakeStorage({ [LEGACY_SAVE_KEY]: JSON.stringify(LEGACY_V1_FIXTURE) });
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.v).toBe(SAVE_VERSION);
		expect(loaded?.state.players.map((p) => p.name)).toEqual(["Nova", "Rigel"]);
		// The migrated envelope is re-written under the v3 key and validates.
		expect(validateEnvelope(JSON.parse(storage.getItem(SAVE_KEY) ?? "null"))).not.toBeNull();
		// The legacy key is gone — the keys never coexist.
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
		// A second load reads the v3 key directly (migration is one-shot).
		expect(loadSave(storage)?.state).toEqual(loaded?.state);
	});

	it("ignores tampered v2-only fields in a v1 payload (migration re-defaults them)", () => {
		const tampered = JSON.parse(JSON.stringify(LEGACY_V1_FIXTURE)) as Record<string, unknown>;
		const options = tampered.startOptions as Record<string, unknown>;
		options.controllers = ["ai", "ai"]; // a v1 save could never carry this
		const migrated = migrateSaveV1(tampered);
		expect(migrated?.startOptions?.controllers).toEqual(["human", "human"]);
	});

	it("drops a corrupt legacy payload and removes the key for good", () => {
		const storage = fakeStorage({ [LEGACY_SAVE_KEY]: "{truncated" });
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
		// No resume offer, and the garbage cannot re-fail on every load.
		expect(loadSave(storage)).toBeNull();
	});

	it("drops a future-version payload found under the legacy key", () => {
		const future = { ...LEGACY_V1_FIXTURE, v: SAVE_VERSION + 1 };
		const storage = fakeStorage({ [LEGACY_SAVE_KEY]: JSON.stringify(future) });
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
	});

	it("a valid v3 save supersedes (and clears) stale legacy keys", () => {
		const storage = fakeStorage({
			[SAVE_KEY]: JSON.stringify(sampleEnvelope()),
			[LEGACY_SAVE_KEY]: JSON.stringify(LEGACY_V1_FIXTURE),
			[LEGACY_V2_KEY]: JSON.stringify(LEGACY_V2_FIXTURE),
		});
		const loaded = loadSave(storage);
		expect(loaded?.v).toBe(SAVE_VERSION);
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_V2_KEY)).toBeNull();
	});

	it("v2 seat metadata is validated against the crew size and enums", () => {
		const badLength = rawSave();
		(badLength.startOptions as Record<string, unknown>).controllers = ["ai"]; // crew is 2
		expect(validateEnvelope(badLength)).toBeNull();

		const badEnum = rawSave();
		(badEnum.startOptions as Record<string, unknown>).controllers = ["ai", "robot"];
		expect(validateEnvelope(badEnum)).toBeNull();

		const badProfile = rawSave();
		(badProfile.startOptions as Record<string, unknown>).aiProfiles = ["cautious", "aggressive"];
		expect(validateEnvelope(badProfile)).toBeNull();

		// A well-formed roster round-trips.
		const good = rawSave();
		const options = good.startOptions as Record<string, unknown>;
		options.controllers = ["ai", "human"];
		options.aiProfiles = ["aggressive", "conservative"];
		expect(writeSave(fakeStorage(), good as unknown as SaveEnvelope)).toBe(true);
		expect(validateEnvelope(good)).not.toBeNull();
	});

	it("writeSave refuses a v2 envelope whose seat roster disagrees with the crew", () => {
		const storage = fakeStorage();
		const bogus = {
			...sampleEnvelope(),
			startOptions: { controllers: ["ai", "ai", "ai"] }, // crew is 2
		} as unknown as SaveEnvelope;
		expect(writeSave(storage, bogus)).toBe(false);
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});
});

/**
 * A concrete legacy v2 payload — exactly what a Milestone 6 browser left in
 * `x-space/save/v2`: seat metadata present, but no auction/pendingTrade
 * fields (the v2 GameState never carried them).
 */
const LEGACY_V2_FIXTURE: Record<string, unknown> = {
	v: 2,
	savedAt: 1_700_000_000_000,
	playerCount: 2,
	startOptions: {
		names: ["Nova", "Rigel"],
		controllers: ["ai", "human"],
		aiProfiles: ["aggressive", "conservative"],
	},
	state: {
		players: [
			{
				id: 0,
				name: "Nova",
				position: 8,
				credits: 1240,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				ship: { color: "#38bdf8", icon: "rocket" },
				keptCards: [],
			},
			{
				id: 1,
				name: "Rigel",
				position: 12,
				credits: 980,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				ship: { color: "#f472b6", icon: "rocket" },
				keptCards: [],
			},
		],
		currentPlayerIndex: 0,
		dice: null,
		ownership: { 8: { ownerId: 0, upgrades: 0, mortgaged: false } },
		phase: "playing",
		winnerId: null,
		victoryBy: null,
		debt: null,
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		round: 6,
		decks: {
			anomaly: { drawPile: [], discardPile: [] },
			transmission: { drawPile: [], discardPile: [] },
		},
	},
	prompt: null,
	log: ["Mission start — 2 ships docked at Earth."],
};

describe("persistence — v2 → v3 migration (Milestone 7)", () => {
	it("migrates a v2 fixture losslessly, injecting null negotiations", () => {
		const migrated = migrateSaveV2(LEGACY_V2_FIXTURE);
		expect(migrated).not.toBeNull();
		expect(migrated?.v).toBe(SAVE_VERSION);
		// Seat metadata rides through untouched.
		expect(migrated?.startOptions?.controllers).toEqual(["ai", "human"]);
		expect(migrated?.startOptions?.aiProfiles).toEqual(["aggressive", "conservative"]);
		// A v2 save could never hold mid-auction / mid-trade state.
		expect(migrated?.state).toEqual({
			...(LEGACY_V2_FIXTURE.state as object),
			auction: null,
			pendingTrade: null,
		});
		expect(migrated?.state.players.map((p) => p.position)).toEqual([8, 12]);
		expect(migrated?.log).toEqual(LEGACY_V2_FIXTURE.log);
	});

	it("loadSave migrates the v2 key in place: v3 written, v2 removed", () => {
		const storage = fakeStorage({ [LEGACY_V2_KEY]: JSON.stringify(LEGACY_V2_FIXTURE) });
		const loaded = loadSave(storage);
		expect(loaded?.v).toBe(SAVE_VERSION);
		expect(loaded?.startOptions?.controllers).toEqual(["ai", "human"]);
		expect(validateEnvelope(JSON.parse(storage.getItem(SAVE_KEY) ?? "null"))).not.toBeNull();
		expect(storage.getItem(LEGACY_V2_KEY)).toBeNull();
		expect(loadSave(storage)?.state).toEqual(loaded?.state);
	});

	it("drops a corrupt v2 payload and removes the key for good", () => {
		const storage = fakeStorage({ [LEGACY_V2_KEY]: "{truncated" });
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(LEGACY_V2_KEY)).toBeNull();
		expect(loadSave(storage)).toBeNull();
	});

	it("drops a future-version payload found under the v2 key", () => {
		const future = { ...LEGACY_V2_FIXTURE, v: SAVE_VERSION + 1 };
		const storage = fakeStorage({ [LEGACY_V2_KEY]: JSON.stringify(future) });
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(LEGACY_V2_KEY)).toBeNull();
	});
});

describe("persistence — v3 schema (Milestone 7)", () => {
	it("validates the persisted auction and trade fields", () => {
		// A tampered auction fails: pointer off the eligible list, a dropped
		// high bidder, or a bid below the opening bid all break the contract.
		const badPointer = rawSave();
		(badPointer.state as Record<string, unknown>).auction = {
			spaceIndex: 5,
			listPrice: 100,
			minBid: 10,
			increment: 10,
			highBid: 0,
			highBidderId: null,
			eligible: [0, 1],
			pointer: 2,
		};
		expect(validateEnvelope(badPointer)).toBeNull();

		const droppedBidder = rawSave();
		(droppedBidder.state as Record<string, unknown>).auction = {
			spaceIndex: 5,
			listPrice: 100,
			minBid: 10,
			increment: 10,
			highBid: 10,
			highBidderId: 0,
			eligible: [1],
			pointer: 0,
		};
		expect(validateEnvelope(droppedBidder)).toBeNull();

		const badTrade = rawSave();
		(badTrade.state as Record<string, unknown>).pendingTrade = {
			proposerId: 0,
			recipientId: 0, // self-trade
			creditsA: 0,
			creditsB: 0,
			spacesA: [],
			spacesB: [],
			thrusters: 0,
		};
		expect(validateEnvelope(badTrade)).toBeNull();

		// A well-formed auction + proposal round-trip through writeSave.
		const good = rawSave();
		(good.state as Record<string, unknown>).auction = {
			spaceIndex: 5,
			listPrice: 100,
			minBid: 10,
			increment: 10,
			highBid: 20,
			highBidderId: 1,
			eligible: [0, 1],
			pointer: 0,
		};
		(good.state as Record<string, unknown>).pendingTrade = {
			proposerId: 0,
			recipientId: 1,
			creditsA: 100,
			creditsB: 0,
			spacesA: [5],
			spacesB: [],
			thrusters: 0,
		};
		expect(writeSave(fakeStorage(), good as unknown as SaveEnvelope)).toBe(true);
		expect(validateEnvelope(good)).not.toBeNull();
	});

	it("a mid-auction / mid-trade v3 save reloads intact (resume mid-negotiation)", () => {
		const auction = {
			spaceIndex: 5,
			listPrice: 100,
			minBid: 10,
			increment: 10,
			highBid: 20,
			highBidderId: 1,
			eligible: [0, 1],
			pointer: 0,
		};
		const pendingTrade = {
			proposerId: 0,
			recipientId: 1,
			creditsA: 100,
			creditsB: 0,
			spacesA: [5],
			spacesB: [],
			thrusters: 0,
		};
		const mid = rawSave();
		(mid.state as Record<string, unknown>).auction = auction;
		(mid.state as Record<string, unknown>).pendingTrade = pendingTrade;
		const storage = fakeStorage();
		expect(writeSave(storage, mid as unknown as SaveEnvelope)).toBe(true);
		// The full reload path (not just validation): a match resumed mid-auction
		// or mid-trade restores both negotiation fields and the playing phase.
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.state.auction).toEqual(auction);
		expect(loaded?.state.pendingTrade).toEqual(pendingTrade);
		expect(loaded?.state.phase).toBe("playing");
	});

	it("v1/v2 payloads are rejected by the v3 validator and vice versa", () => {
		// A v2-shaped payload (no negotiation fields) is not a valid v3 save.
		expect(validateEnvelope(LEGACY_V2_FIXTURE)).toBeNull();
		expect(validateEnvelope(LEGACY_V1_FIXTURE, 1)).not.toBeNull();
		expect(validateEnvelope(LEGACY_V2_FIXTURE, 2)).not.toBeNull();
	});
});

describe("persistence — AI speed preference (Milestone 6)", () => {
	it("round-trips through storage and defaults to null (→ Normal)", () => {
		const storage = fakeStorage();
		expect(loadAiSpeed(storage)).toBeNull();
		writeAiSpeed(storage, "fast");
		expect(loadAiSpeed(storage)).toBe("fast");
		writeAiSpeed(storage, "normal");
		expect(loadAiSpeed(storage)).toBe("normal");
		expect(storage.getItem(AI_SPEED_KEY)).toBe("normal");
	});

	it("parses only the two known paces; corrupt values read as null", () => {
		expect(parseAiSpeed("normal")).toBe("normal");
		expect(parseAiSpeed("fast")).toBe("fast");
		expect(parseAiSpeed("turbo")).toBeNull();
		expect(parseAiSpeed(null)).toBeNull();
	});

	it("the preference lives beside the save — clearing the save keeps it", () => {
		const storage = fakeStorage({ [AI_SPEED_KEY]: "fast" });
		writeSave(storage, sampleEnvelope());
		clearSave(storage);
		expect(loadAiSpeed(storage)).toBe("fast");
	});
});
