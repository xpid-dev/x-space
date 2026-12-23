/**
 * One-shot generator for the committed legacy save fixtures (M6 v1, M7 v2).
 *
 * Builds real mid-match GameStates with the CURRENT engine, then strips the
 * fields each legacy era never carried so the outputs are byte-faithful:
 * - legacy-v1-save.json — M4/M5-era v1 envelope (no seat controller/aiProfile,
 *   no game.auction, no envelope pendingTrade).
 * - legacy-v2-save.json — M6-era v2 envelope (seat metadata present; still no
 *   auction/pendingTrade — those arrived with v3).
 * Run:
 *
 *   npx esbuild scripts/gen-legacy-fixture.ts --bundle --platform=node \
 *     --format=esm --outfile=scripts/.gen-legacy-fixture.mjs
 *   node scripts/.gen-legacy-fixture.mjs
 *
 * Both files are committed; Vitest and Playwright load them as the canonical
 * migration fixtures.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createGame } from "../src/lib/engine/game";

/** Seeded mulberry32 — the fixtures must be reproducible across regenerations. */
function createRng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const game = createGame(2, createRng(20_260_101));
const players = game.players.map((player, index) => ({
	...player,
	credits: index === 0 ? 1240 : 1500,
	position: index === 0 ? 6 : 0,
}));
const enriched = {
	...game,
	players,
	owners: { 1: 0, 2: 1 },
	log: [
		{ id: 0, turn: 1, playerId: 0, text: "Nova bought Mercury for 60₡." },
		{ id: 1, turn: 1, playerId: 1, text: "Orion bought Venus for 100₡." },
	],
};

// Seat 0 flies as an AI Pilot in the v2 era — migration must never touch it.
const v2Players = enriched.players.map((player, index) => ({
	...player,
	controller: index === 0 ? ("ai" as const) : ("human" as const),
	aiProfile: index === 0 ? ("aggressive" as const) : ("conservative" as const),
}));

/** Strip the M7 fields — no v1/v2 envelope ever carried them. */
function withoutM7Fields(source: typeof enriched) {
	const { auction: _auction, ...rest } = source;
	return rest;
}

const baseEnvelope = {
	savedAt: 1_699_000_000_000,
	phase: "resolving",
	resumePhase: "awaitingEndTurn",
	// Seat 0 stands on Phobos (index 6, 180₡) with the Buy prompt open —
	// a realistic mid-decision snapshot for the lossless-resume assertions.
	pendingDecision: { kind: "buy", index: 6, price: 180 },
	pendingCard: null,
	message: "Phobos is unclaimed — claim it for 180₡?",
};

// Strip the M6 seat fields — a v1 envelope never carried them.
const v1Players = enriched.players.map(
	({ controller: _controller, aiProfile: _aiProfile, ...rest }) => rest,
);

const v1Envelope = {
	v: 1,
	...baseEnvelope,
	game: { ...withoutM7Fields(enriched), players: v1Players },
};

const v2Envelope = {
	v: 2,
	...baseEnvelope,
	game: { ...withoutM7Fields({ ...enriched, players: v2Players }) },
};

const outDir = resolve(import.meta.dirname, "../tests/fixtures");
mkdirSync(outDir, { recursive: true });
writeFileSync(
	resolve(outDir, "legacy-v1-save.json"),
	`${JSON.stringify(v1Envelope, null, "\t")}\n`,
);
writeFileSync(
	resolve(outDir, "legacy-v2-save.json"),
	`${JSON.stringify(v2Envelope, null, "\t")}\n`,
);
console.info(`wrote legacy-v1-save.json + legacy-v2-save.json to ${outDir}`);
