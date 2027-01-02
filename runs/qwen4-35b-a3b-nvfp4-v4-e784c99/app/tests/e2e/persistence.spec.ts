import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 E2E: auto-save persistence and the Resume boot choice
 * (docs/5-milestone-polish.md §1) — reload mid-match restores the exact
 * state; corrupt/foreign/schema-mismatched saves boot to Setup; START NEW
 * MISSION discards the parked match. M7 proves the full chained migration
 * v1 → v2 → v3 → v4 in the browser (docs/8-milestone-trading-auctions.md
 * §4) plus the M7 mid-auction / mid-trade reload paths. Assertions ride the
 * typed `window.__xspace` seam plus data-* attributes (no blind sleeps).
 */

/** Concrete hand-written v1 envelope (mirrors the Vitest fixture). */
const V1_ENVELOPE = JSON.stringify({
	v: 1,
	game: {
		players: [
			{
				id: 0,
				name: "VANGUARD-1",
				hull: "vanguard",
				livery: "#4be1ff",
				pos: 0,
				credits: 1500,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
			},
			{
				id: 1,
				name: "CASSINI-2",
				hull: "cassini",
				livery: "#ffb84d",
				pos: 4,
				credits: 1440,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
			},
		],
		currentPlayerIndex: 0,
		phase: "rolling",
		lastRoll: null,
		round: 3,
		log: ["Mission start — 2 commanders docked."],
		ownership: { 2: { ownerId: 0, outposts: 1, starbase: false, mortgaged: false } },
		debt: null,
		creditorId: null,
		winnerId: null,
	},
});

/** Canonical deck membership (mirrors cards-catalog — validation rejects
 *  foreign card ids, so the legacy fixtures must carry real ones). */
const ANOMALY_IDS = [
	"gravity-surge",
	"hyperjump",
	"comet-ride",
	"solar-wind",
	"ion-drift",
	"debris-drag",
	"micrometeorite",
	"solar-flare",
	"pirate-ransom",
	"ion-storm",
	"radiation-leak",
	"solar-sail",
	"salvage-bounty",
	"station-grant",
];
const TRANSMISSION_IDS = [
	"mining-dividend",
	"escape-thrusters",
	"hull-repair",
	"science-grant",
	"supply-drop",
	"dock-fee",
	"solar-tax",
	"subspace-toll",
	"outpost-maintenance",
	"comet-sample",
	"deep-space-relay",
	"ion-headwind",
	"bounty-uplink",
	"refinery-share",
];

/** Concrete hand-written v2 envelope (M2/M3-era schema: v1 progress plus
 *  thrusters/decks/modifiers, no seat control, no auction). Derived from
 *  the v1 fixture above; one seat keeps thrusters to prove losslessness. */
const V1_GAME = JSON.parse(V1_ENVELOPE).game as Record<string, unknown>;
const V2_ENVELOPE = JSON.stringify({
	v: 2,
	game: {
		...V1_GAME,
		players: (V1_GAME.players as Record<string, unknown>[]).map((seat, index) => ({
			...seat,
			escapeThrusters: index === 1 ? 2 : 0,
		})),
		round: 5,
		decks: {
			anomaly: { draw: [...ANOMALY_IDS], discard: [] },
			transmission: { draw: [...TRANSMISSION_IDS], discard: [] },
		},
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		pendingCard: null,
		victoryReason: null,
	},
});

/** Concrete hand-written v3 envelope: the v2 payload plus M6 seat control
 *  (seat 1 is an AI pilot) — exactly the shape v3 wrote, minus `auction`. */
const V3_ENVELOPE = (() => {
	const game = JSON.parse(V2_ENVELOPE).game as Record<string, unknown>;
	const players = (game.players as Record<string, unknown>[]).map((seat, index) => ({
		...seat,
		controller: index === 1 ? "ai" : "human",
		aiProfile: index === 1 ? "conservative" : null,
	}));
	return JSON.stringify({ v: 3, game: { ...game, players } });
})();

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMission(page: Page, crew: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (crew !== 2) {
		await page.getByRole("button", { name: `${crew} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

async function seamState(page: Page) {
	return page.evaluate(() => window.__xspace?.getState() ?? null);
}

test.describe("Space Monopoly — persistence & resume (M4)", () => {
	test("reload mid-match parks on Resume with telemetry; RESUME restores exact state", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		const before = await page.evaluate(() => window.__xspace?.getState() ?? null);
		await page.evaluate(() => {
			const seam = window.__xspace;
			if (!seam) throw new Error("window.__xspace test seam is missing");
			seam.setPosition(1, 10);
			seam.setCredits(1, 900);
		});

		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await expect(page.locator("[data-resume-round]")).toHaveText("1");
		await expect(page.locator("[data-resume-phase]")).toHaveAttribute(
			"data-resume-phase",
			"rolling",
		);
		await expect(page.locator(".saved-seat").nth(1)).toContainText("900 CR");

		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const state = await seamState(page);
		expect(state?.phase).toBe("rolling");
		expect(state?.players[1]?.pos).toBe(10);
		expect(state?.players[1]?.credits).toBe(900);
		// The dispatch log round-trips line-for-line through the save.
		expect(state?.log).toEqual(before?.log);
		expect((state?.log.length ?? 0) >= 1).toBe(true);
		await expect(page.locator('.ship[data-player="1"]')).toHaveAttribute("data-pos", "10");
		expect(errors).toEqual([]);
	});

	test("a decision-phase save resumes with the dialog still open", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await page.evaluate(() => {
			const seam = window.__xspace;
			if (!seam) throw new Error("window.__xspace test seam is missing");
			// 1+2 → Sector 03 (unclaimed Andromeda gate) opens the Buy prompt.
			seam.seedRolls([[1, 2]]);
		});
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();

		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await expect(page.locator("[data-resume-phase]")).toHaveAttribute(
			"data-resume-phase",
			"awaitingLandingAction",
		);

		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		const state = await seamState(page);
		expect(state?.phase).toBe("awaitingLandingAction");
		expect(state?.players[0]?.pos).toBe(3);
		expect(errors).toEqual([]);
	});

	test("corrupt, foreign, and schema-mismatched saves boot to Setup", async ({ page }) => {
		await page.goto("/");
		// Garbage payload.
		await page.evaluate(() => {
			localStorage.setItem("xspace.save", "{corrupt");
		});
		await page.reload();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await expect(page.locator('[data-screen="resume"]')).toHaveCount(0);

		// Schema-version guard: a future envelope is discarded, never guessed.
		await page.evaluate(() => {
			localStorage.setItem("xspace.save", JSON.stringify({ v: 99, game: { players: [] } }));
		});
		await page.reload();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await expect(page.locator('[data-screen="resume"]')).toHaveCount(0);

		// Valid envelope, invalid game payload.
		await page.evaluate(() => {
			localStorage.setItem("xspace.save", JSON.stringify({ v: 2, game: { players: [] } }));
		});
		await page.reload();
		await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
		await expect(page.locator('[data-screen="resume"]')).toHaveCount(0);

		// M8 hardening: a valid v4 envelope whose ownership references a seat
		// outside the loaded roster never boots — recover to Setup, never throw.
		await launchMission(page, 2);
		await page.evaluate(() => {
			const state = window.__xspace?.getState();
			if (!state) throw new Error("no live state to forge");
			const tampered = {
				...state,
				ownership: {
					...state.ownership,
					2: { ownerId: 9, outposts: 0, starbase: false, mortgaged: false },
				},
			};
			localStorage.setItem("xspace.save", JSON.stringify({ v: 4, game: tampered }));
		});
		await page.reload();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await expect(page.locator('[data-screen="resume"]')).toHaveCount(0);
	});

	test("START NEW MISSION from Resume discards the parked match", async ({ page }) => {
		await launchMission(page, 2);
		await page.evaluate(() => {
			window.__xspace?.setPosition(0, 5);
		});
		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();

		await page.locator('[data-action="new-game"]').click();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		const saved = await page.evaluate(() => localStorage.getItem("xspace.save"));
		expect(saved).toBeNull();
	});

	test("a legacy v1 save migrates losslessly to v4 with Human seat defaults", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await page.evaluate((envelope) => {
			localStorage.setItem("xspace.save", envelope);
		}, V1_ENVELOPE);
		await page.reload();

		// The v1 envelope boots to Resume through the chained migration.
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await expect(page.locator("[data-resume-round]")).toHaveText("3");

		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const state = await seamState(page);
		// M6 seat defaults: every legacy commander is Human with no profile.
		expect(state?.players.every((p) => p.controller === "human")).toBe(true);
		expect(state?.players.every((p) => p.aiProfile === null)).toBe(true);
		// M7 default: a pre-auction save restores with no open auction.
		expect(state?.auction).toBeNull();
		// Lossless: v1 progress fields survive the v1 → v2 → v3 → v4 chain.
		expect(state?.players[1]?.pos).toBe(4);
		expect(state?.players[1]?.credits).toBe(1440);
		expect(state?.ownership[2]?.outposts).toBe(1);
		expect(state?.log).toEqual(["Mission start — 2 commanders docked."]);
		// v2-era fields backfilled by the chain: thrusters zero, modifiers off.
		expect(state?.players[0]?.escapeThrusters).toBe(0);
		expect(state?.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(state?.decks).toBeTruthy();
		expect(errors).toEqual([]);
	});

	test("a legacy v2 save migrates losslessly to v4 with seat defaults and no auction", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await page.evaluate((envelope) => {
			localStorage.setItem("xspace.save", envelope);
		}, V2_ENVELOPE);
		await page.reload();

		// The v2 envelope boots to Resume through the v2 → v3 → v4 steps.
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await expect(page.locator("[data-resume-round]")).toHaveText("5");

		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const state = await seamState(page);
		// v2 → v3 step: every legacy seat becomes Human with no profile.
		expect(state?.players.every((p) => p.controller === "human")).toBe(true);
		expect(state?.players.every((p) => p.aiProfile === null)).toBe(true);
		// v3 → v4 step: pre-M7 saves restore with no open auction.
		expect(state?.auction).toBeNull();
		// Lossless: everything the v2 envelope carried survives the chain.
		expect(state?.players[1]?.pos).toBe(4);
		expect(state?.players[1]?.credits).toBe(1440);
		expect(state?.players[1]?.escapeThrusters).toBe(2);
		expect(state?.ownership[2]?.outposts).toBe(1);
		expect(state?.log).toEqual(["Mission start — 2 commanders docked."]);
		expect(state?.decks.anomaly.draw).toEqual([...ANOMALY_IDS]);
		// The migrated state re-persists under schema v4.
		await page.evaluate(() => window.__xspace?.setPosition(0, 1));
		const envelope = await page.evaluate(() => localStorage.getItem("xspace.save"));
		expect(envelope !== null && JSON.parse(envelope).v).toBe(4);
		expect(errors).toEqual([]);
	});

	test("a legacy v3 save migrates losslessly to v4, keeping seat control", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await page.evaluate((envelope) => {
			localStorage.setItem("xspace.save", envelope);
		}, V3_ENVELOPE);
		await page.reload();

		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const state = await seamState(page);
		// M6 seat control survives the v3 → v4 step verbatim.
		expect(state?.players[0]?.controller).toBe("human");
		expect(state?.players[0]?.aiProfile).toBeNull();
		expect(state?.players[1]?.controller).toBe("ai");
		expect(state?.players[1]?.aiProfile).toBe("conservative");
		// M7 default: no auction block in a pre-auction save.
		expect(state?.auction).toBeNull();
		// Lossless: progress fields and decks survive the chain.
		expect(state?.players[1]?.pos).toBe(4);
		expect(state?.players[1]?.credits).toBe(1440);
		expect(state?.players[1]?.escapeThrusters).toBe(2);
		expect(state?.log).toEqual(["Mission start — 2 commanders docked."]);
		expect(state?.decks.transmission.draw).toEqual([...TRANSMISSION_IDS]);
		expect(errors).toEqual([]);
	});

	test("reloading mid-auction resumes the live ladder with bid state intact", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// 1+1 → unclaimed Venus: PASS opens the Orbital Auction.
		await page.evaluate(() => window.__xspace?.seedRolls([[1, 1]]));
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		await page.getByRole("button", { name: /^PASS$/ }).click();
		await expect(page.locator('[data-dialog="auction"]')).toBeVisible();

		// Open the ladder at 20 CR, then pull the plug mid-auction.
		await page.locator("#auction-bid").fill("20");
		await page.locator('[data-action="bid"]').click();
		await expect(page.locator("[data-auction-bid]")).toHaveAttribute("data-auction-bid", "20");

		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await expect(page.locator("[data-resume-phase]")).toHaveAttribute(
			"data-resume-phase",
			"awaitingAuction",
		);

		await page.locator('[data-action="resume-game"]').click();
		// The auction dialog re-opens from the restored phase — ladder intact.
		await expect(page.locator('[data-dialog="auction"]')).toBeVisible();
		await expect(page.locator('[data-roster-seat="0"]')).toContainText("HIGH BIDDER");
		await expect(page.locator('[data-roster-seat="1"]')).toContainText("ON THE CLOCK");
		const state = await seamState(page);
		expect(state?.auction).toEqual({
			tile: 2,
			currentBid: 20,
			highBidderId: 0,
			order: [0, 1],
			cursor: 1,
		});

		// The resumed ladder stays operable: raise, drop, claim.
		await page.locator("#auction-bid").fill("30");
		await page.locator('[data-action="bid"]').click();
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await page.locator('[data-action="claim"]').click();
		await expect(page.locator('[data-tile="2"]')).toHaveAttribute("data-owner", "1");
		await expect(page.locator('[data-standing="1"]')).toHaveAttribute("data-credits", "1470");
		expect(errors).toEqual([]);
	});

	test("reloading mid-trade discards the parked proposal and leaves the match untouched", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await page.locator('[data-action="open-trade"]').click();
		await page.locator("#credits-0").fill("100");
		await page.locator('[data-action="propose-trade"]').click();
		await expect(page.locator('[data-dialog="trade-review"]')).toBeVisible();
		// The parked proposal is view state — the engine state never moved.
		const parked = await seamState(page);
		expect(parked?.players[0]?.credits).toBe(1500);

		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await expect(page.locator("[data-resume-phase]")).toHaveAttribute(
			"data-resume-phase",
			"rolling",
		);

		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();
		// Transient proposal discarded: no review UI, no draft, nothing moved.
		await expect(page.locator('[data-dialog="trade-review"]')).toHaveCount(0);
		await expect(page.locator('[data-dialog="trade"]')).toHaveCount(0);
		const state = await seamState(page);
		expect(state?.players[0]?.credits).toBe(1500);
		expect(state?.players[1]?.credits).toBe(1500);
		expect(state?.log).toEqual(parked?.log);

		// A fresh proposal opens on a clean draft.
		await page.locator('[data-action="open-trade"]').click();
		await expect(page.locator("#credits-0")).toHaveValue("0");
		expect(errors).toEqual([]);
	});
});
