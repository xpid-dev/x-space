import { expect, type Page } from "@playwright/test";
import type { TradeOffer } from "$lib/engine/types";

/**
 * Shared E2E utilities for the Space Monopoly suites.
 *
 * Determinism comes exclusively from the typed window.__xspace seam (?test=1):
 * tests enqueue exact dice rolls and assert settled state — never blind sleeps.
 * M2 added landing prompts (buy/upgrade); M3 added the card reveal (a separate
 * dialog family), forced draws, the round counter, and the handoff banner — so
 * `roll()` now resolves the whole dialog chain before asserting End Turn.
 */

export type Dice = readonly [number, number];
export type DeckName = "anomaly" | "transmission";

export interface SeamOwnership {
	ownerId: string;
	outposts: number;
	starbase: boolean;
	mortgaged: boolean;
}

export interface SeamAuction {
	spaceIndex: number;
	currentBid: number;
	highBidderId: string | null;
	order: string[];
	cursor: number;
	dropped: string[];
}

export interface SeamState {
	players: {
		id: string;
		name: string;
		credits: number;
		pos: number;
		bankrupt: boolean;
		inBlackHole: boolean;
		heldCards: string[];
		/** M6: who drives the seat. */
		controller: string;
		/** M6: the seat's AI strategy profile. */
		aiProfile: string;
	}[];
	currentPlayerIndex: number;
	ownership: Record<string, SeamOwnership>;
	pendingDebt: { playerId: string; creditorId: string | null; amount: number } | null;
	/** M7: the live Orbital Auction, or null. */
	auction: SeamAuction | null;
	winnerId: string | null;
	endReason: string | null;
	round: number;
	modifiers: { quickStart: boolean; turnLimit: boolean; hostileTakeover: boolean };
	decks: Record<DeckName, { draw: string[]; discard: string[] }>;
}

export interface OwnershipPatchArg {
	index: number;
	outposts?: number;
	starbase?: boolean;
	mortgaged?: boolean;
}

export interface SeamEpisode {
	seq: number;
	playerId: string;
	moves: { kind: "step" | "warp" | "teleport"; from: number; to: number; path: number[] }[];
	cues: { kind: string; at?: number; from?: number; to?: number; amount?: number }[];
}

export type SeamGraphicsMode = "classic" | "enhanced";
export type SeamAiSpeed = "normal" | "fast";

export interface SeamAiDiagnostics {
	seatId: string | null;
	busy: boolean;
	pending: boolean;
	stepMs: number;
}

interface Seam {
	getState(): SeamState | null;
	getScreen(): string;
	setNextDice(rolls: readonly Dice[]): void;
	clearDiceQueue(): void;
	setNextCardDraws(deck: DeckName, cardIds: readonly string[]): void;
	setRound(round: number): void;
	setCredits(playerId: string, credits: number): void;
	setPosition(playerId: string, pos: number): void;
	setOwnership(playerId: string, spaces: readonly OwnershipPatchArg[]): void;
	getGraphicsMode(): SeamGraphicsMode;
	getGraphicsDiagnostics(): { loops: number; paused: boolean };
	getLastEpisode(): SeamEpisode | null;
	/** M6: persisted AI pacing preference. */
	getAiSpeed(): SeamAiSpeed;
	/** M6: AI turn driver diagnostics (seat, engagement, pending step, pacing). */
	getAiDiagnostics(): SeamAiDiagnostics;
	/** M7: the pending Direct Asset Trading offer, or null. */
	getPendingTrade(): TradeOffer | null;
}

export function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

export async function boot(page: Page): Promise<void> {
	await page.goto("/?test=1");
	await page.waitForFunction(() => Boolean((window as unknown as { __xspace?: unknown }).__xspace));
}

/**
 * Boot with a deterministic graphics starting mode: prime the prefs record,
 * then reload so the store resolves the seeded preference instead of the
 * (CI-dependent) capability default. No addInitScript: reload-persistence
 * tests must let the app's own writes survive the reload.
 */
export async function bootWithGraphics(page: Page, mode: SeamGraphicsMode): Promise<void> {
	await boot(page);
	await page.evaluate((m) => {
		localStorage.setItem("xspace-prefs", JSON.stringify({ schema: 1, muted: false, graphics: m }));
	}, mode);
	await page.reload();
	await page.waitForFunction(() => Boolean((window as unknown as { __xspace?: unknown }).__xspace));
}

export async function graphicsMode(page: Page): Promise<SeamGraphicsMode | null> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getGraphicsMode() ?? null,
	);
}

export async function graphicsDiagnostics(
	page: Page,
): Promise<{ loops: number; paused: boolean } | null> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getGraphicsDiagnostics() ?? null,
	);
}

export async function lastEpisode(page: Page): Promise<SeamEpisode | null> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getLastEpisode() ?? null,
	);
}

/** M6: the persisted AI pacing preference through the seam. */
export async function aiSpeed(page: Page): Promise<SeamAiSpeed> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getAiSpeed() ?? "normal",
	);
}

/** M6: AI turn driver diagnostics through the seam. */
export async function aiDiagnostics(page: Page): Promise<SeamAiDiagnostics | null> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getAiDiagnostics() ?? null,
	);
}

/** M7: the pending trade offer through the seam. */
export async function pendingTrade(page: Page): Promise<TradeOffer | null> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getPendingTrade() ?? null,
	);
}

/** Setup screen: flip seat `seat` (1-based) between Human and AI Pilot. */
export async function setSeatController(
	page: Page,
	seat: number,
	controller: "human" | "ai",
): Promise<void> {
	await page.getByTestId(`setup-seat-${controller}-${String(seat)}`).click();
}

/** Setup screen: pick an AI strategy profile for seat `seat` (1-based). */
export async function setAiProfile(
	page: Page,
	seat: number,
	profile: "conservative" | "aggressive",
): Promise<void> {
	await page.getByTestId(`setup-profile-${profile}-${String(seat)}`).click();
}

export async function startMatch(page: Page, count = 2): Promise<void> {
	await page.getByRole("radio", { name: String(count), exact: true }).click();
	await page.getByRole("button", { name: "Start Match" }).click();
	await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();
}

export async function queueDice(page: Page, rolls: readonly Dice[]): Promise<void> {
	await page.evaluate((rs) => {
		(window as unknown as { __xspace?: Seam }).__xspace?.setNextDice(rs);
	}, rolls);
}

export async function setCredits(page: Page, playerId: string, credits: number): Promise<void> {
	await page.evaluate(
		({ id, amount }) => {
			(window as unknown as { __xspace?: Seam }).__xspace?.setCredits(id, amount);
		},
		{ id: playerId, amount: credits },
	);
}

export async function setPosition(page: Page, playerId: string, pos: number): Promise<void> {
	await page.evaluate(
		({ id, at }) => {
			(window as unknown as { __xspace?: Seam }).__xspace?.setPosition(id, at);
		},
		{ id: playerId, at: pos },
	);
}

export async function setOwnership(
	page: Page,
	playerId: string,
	spaces: readonly OwnershipPatchArg[],
): Promise<void> {
	await page.evaluate(
		({ id, patches }) => {
			(window as unknown as { __xspace?: Seam }).__xspace?.setOwnership(id, patches);
		},
		{ id: playerId, patches: spaces },
	);
}

/** Force the upcoming draws of one deck (consumed top-first). */
export async function setNextCardDraws(
	page: Page,
	deck: DeckName,
	cardIds: readonly string[],
): Promise<void> {
	await page.evaluate(
		({ d, ids }) => {
			(window as unknown as { __xspace?: Seam }).__xspace?.setNextCardDraws(d, ids);
		},
		{ d: deck, ids: cardIds },
	);
}

/** Jump the round counter (Turn Limit E2E). */
export async function setRound(page: Page, round: number): Promise<void> {
	await page.evaluate((r) => {
		(window as unknown as { __xspace?: Seam }).__xspace?.setRound(r);
	}, round);
}

export async function seamState(page: Page): Promise<SeamState | null> {
	return page.evaluate(
		() => (window as unknown as { __xspace?: Seam }).__xspace?.getState() ?? null,
	);
}

export async function creditsOf(page: Page, playerId: string): Promise<number> {
	const state = await seamState(page);
	return state?.players.find((p) => p.id === playerId)?.credits ?? -1;
}

export const token = (page: Page, playerId: string) => page.locator(`[data-player="${playerId}"]`);

export const dialog = (page: Page) => page.locator("[data-testid='action-dialog']");
export const cardDialog = (page: Page) => page.locator("[data-testid='card-dialog']");
/** M7: the Orbital Auction dialog (a distinct test id from the action family). */
export const auctionDialog = (page: Page) => page.locator("[data-testid='auction-dialog']");

/**
 * Click Roll Dice and wait for the turn to settle: the End Turn button (safe
 * landing), a landing prompt, the card reveal, or an Orbital Auction —
 * whichever gates first.
 */
export async function rollSettled(page: Page): Promise<void> {
	await page.getByRole("button", { name: "Roll Dice" }).click();
	const endTurn = page.getByRole("button", { name: "End Turn" });
	await expect(cardDialog(page).or(dialog(page)).or(auctionDialog(page)).or(endTurn)).toBeVisible();
}

/**
 * Resolve the gating dialog chain in order: the card reveal first (Continue),
 * then any landing prompt underneath (Pass / Done / Pay Rent), then any
 * Orbital Auction (Drop Out — repeated until the rotation resolves; an AI
 * cursor resolves itself through the driver). After each click, wait for the
 * panel to fully unmount when the dialog family is done — bits-ui keeps it
 * mounted through the exit animation, and re-entering a moving panel detaches
 * the click. Bounded loop: an unresolved shape falls through to the caller's
 * assertion.
 */
async function resolveDialogs(page: Page): Promise<void> {
	for (let i = 0; i < 10; i += 1) {
		const card = cardDialog(page);
		if (await card.isVisible()) {
			await card.getByRole("button", { name: "Continue" }).click();
			await expect(card).toHaveCount(0);
			continue;
		}
		const auc = auctionDialog(page);
		if (await auc.isVisible()) {
			const drop = auc.getByTestId("auction-drop");
			if (await drop.isVisible()) {
				await drop.click();
				// Branch on the seam: the drop may have resolved the auction
				// (dialog exits) or passed the cursor to the next bidder.
				const resolved = (await seamState(page))?.auction === null;
				if (resolved) await expect(auc).toHaveCount(0, { timeout: 3_000 });
				continue;
			}
			// AI cursor: step the driver until the auction resolves OR the cursor
			// rotates back to a human seat (the loop then clicks Drop Out — a 2p
			// auction commonly alternates AI bid → human cursor).
			await expect
				.poll(
					async () => {
						const s = await seamState(page);
						if (!s || s.auction === null) return true;
						const cursorId = s.auction.order[s.auction.cursor];
						const seat = s.players.find((p) => p.id === cursorId);
						return seat?.controller === "human";
					},
					{ timeout: 15_000 },
				)
				.toBe(true);
			continue;
		}
		const dlg = dialog(page);
		if (!(await dlg.isVisible())) return;
		const pass = page.getByRole("button", { name: "Pass" });
		const payRent = page.getByRole("button", { name: "Pay Rent" });
		const done = page.getByRole("button", { name: "Done" });
		if (await pass.isVisible()) await pass.click();
		else if (await payRent.isVisible()) await payRent.click();
		else if (await done.isVisible()) await done.click();
		else return;
		await expect(dlg).toHaveCount(0);
	}
}

/** Roll for the active player, resolve every prompt, assert End Turn. */
export async function roll(page: Page): Promise<void> {
	await rollSettled(page);
	await resolveDialogs(page);
	await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
}

/** One full hotseat turn: roll (prompts resolved), then hand over. */
export async function takeTurn(page: Page): Promise<void> {
	await roll(page);
	await page.getByRole("button", { name: "End Turn" }).click();
}

/**
 * Wait for every finite entry animation to settle (WAAPI `finished`, never
 * wall-clock) so bounding boxes are measured at rest. Infinite ambient
 * animations (orbit rings, token pulses) are excluded — they never settle.
 */
export async function settleAnimations(page: Page): Promise<void> {
	await page.evaluate(() =>
		Promise.all(
			document
				.getAnimations()
				.filter((a) => {
					const effect = a.effect;
					return effect !== null && effect.getTiming().iterations !== Infinity;
				})
				.map((a) => a.finished.catch(() => undefined)),
		),
	);
}

/**
 * Wait for one player's enhanced choreography episode to run and fully
 * finish. The TokenLayer driver adds `token--stepping` when the WAAPI
 * animation starts and its finished handler removes it when the animation
 * ends; this waiter observes that full lifecycle across polls (state-based,
 * never wall-clock). Times out if the episode never animated at all.
 */
export async function settleEpisode(page: Page, playerId: string): Promise<void> {
	await page.waitForFunction((id: string) => {
		const el = document.querySelector<HTMLElement>(`[data-player="${id}"]`);
		if (!el) return false;
		const w = window as unknown as Record<string, boolean>;
		const flag = `__xspaceSawStepping:${id}`;
		if (el.classList.contains("token--stepping")) {
			w[flag] = true;
			return false;
		}
		return w[flag] === true;
	}, playerId);
}
