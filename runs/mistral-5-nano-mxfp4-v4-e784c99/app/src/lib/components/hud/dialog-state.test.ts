import { describe, expect, it } from "vitest";
import { passPurchase } from "$lib/engine/economy";
import { createGame } from "$lib/engine/game";
import { canAcknowledgeDecision } from "./action-types";
import {
	completeDialogExit,
	completeResetExit,
	liquidationBalanceLabel,
	liquidationDescription,
	liquidationRecovery,
	requestResetExit,
	resolutionDescription,
	victoryCrestLabel,
} from "./dialog-state";
import { economyMessage } from "./dispatch";

describe("action dialog remediation", () => {
	it("acknowledges only the current resolution and decision seat", () => {
		const base = createGame(2, undefined, () => 0.5);
		const auction = passPurchase({
			...base,
			players: base.players.map((player) =>
				player.id === 0 ? { ...player, position: 2 } : player,
			),
			phase: "purchase",
			resolution: { kind: "purchase", playerId: 0, space: 2 },
		}).state;
		if (auction.phase !== "auction") throw new Error("Expected auction fixture");
		const resolution = auction.resolution;
		expect(canAcknowledgeDecision(auction, resolution, 1)).toBe(true);
		expect(canAcknowledgeDecision(auction, { ...resolution }, 1)).toBe(false);
		expect(canAcknowledgeDecision(auction, resolution, 0)).toBe(false);
		expect(
			canAcknowledgeDecision({ ...auction, phase: "roll", resolution: null }, resolution, 1),
		).toBe(false);
	});

	it("emits victory reset only after the dialog exit has completed", () => {
		const request = requestResetExit("idle", false);
		expect(request).toEqual({ phase: "exiting", emitReset: false });
		expect(requestResetExit(request.phase, false).emitReset).toBe(false);
		expect(completeResetExit("idle").emitReset).toBe(false);
		expect(completeResetExit(request.phase)).toEqual({ phase: "committed", emitReset: true });
		expect(completeResetExit("committed").emitReset).toBe(false);
		expect(requestResetExit("idle", true)).toEqual({ phase: "committed", emitReset: true });
	});

	it("finishes suspended exits without losing queued resolutions or resets", () => {
		const current = { kind: "purchase", playerId: 0, space: 1 } as const;
		const next = {
			kind: "card",
			playerId: 0,
			cardId: "anomaly-solar-wind",
			deck: "anomaly",
		} as const;
		const snapshot = {
			resetPhase: "idle" as const,
			displayedResolution: current,
			pendingResolution: next,
			dialogOpen: false,
		};
		expect(completeDialogExit(snapshot, true)).toMatchObject({
			displayedResolution: current,
			pendingResolution: next,
			dialogOpen: false,
			emitReset: false,
		});
		expect(completeDialogExit(snapshot, false)).toMatchObject({
			displayedResolution: next,
			dialogOpen: true,
		});
		expect(completeDialogExit({ ...snapshot, resetPhase: "exiting" }, true)).toMatchObject({
			resetPhase: "committed",
			displayedResolution: null,
			pendingResolution: null,
			dialogOpen: false,
			emitReset: true,
		});
		const empty = { ...snapshot, pendingResolution: null };
		expect(completeDialogExit(empty, true)).toMatchObject({
			displayedResolution: null,
			pendingResolution: null,
			dialogOpen: false,
			emitReset: false,
		});
		expect(completeDialogExit(empty, false)).toMatchObject({
			displayedResolution: null,
			dialogOpen: false,
		});
	});

	it("attributes liquidation debt and available credits to the debtor", () => {
		expect(liquidationDescription("VANGUARD-1", "CASSINI-2", 4)).toBe(
			"VANGUARD-1 owes 4 CR to CASSINI-2. Choose an available recovery action below.",
		);
		const state = createGame(2, undefined, () => 0);
		const resolution = {
			kind: "liquidation",
			debtorId: 0,
			creditorId: null,
			space: 14,
			amount: 50,
			reason: "fee",
		} as const;
		const fixture = {
			...state,
			phase: "liquidation" as const,
			resolution,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		};
		expect(liquidationRecovery(fixture, resolution)).toMatchObject({
			assets: [],
			canPay: false,
			canUseThruster: false,
			canBankrupt: true,
			copy: "No liquid assets remain and the debt is unaffordable. Declare bankruptcy to release your remaining sectors.",
		});
		expect(liquidationBalanceLabel("VANGUARD-1", "CASSINI-2", 2)).toBe(
			"2 CR AVAILABLE · VANGUARD-1 · CREDITOR CASSINI-2",
		);
	});

	it("distinguishes purchase passes from unaffordable auction entry", () => {
		const playerName = (id: number) => `PLAYER-${id + 1}`;
		const creditorName = () => "MISSION CONTROL";
		const base = {
			kind: "auction",
			originPlayerId: 0,
			space: 2,
			bidders: [1, 2],
			droppedPlayerIds: [],
			currentBidderId: 1,
			highBidderId: null,
			currentBid: 0,
			increment: 10,
		} as const;
		expect(
			resolutionDescription({ ...base, reason: "passed" }, playerName, creditorName),
		).toContain("passed on Venus");
		const unaffordable = resolutionDescription(
			{ ...base, reason: "unaffordable" },
			playerName,
			creditorName,
		);
		expect(unaffordable).toContain("could not afford Venus");
		expect(unaffordable).not.toContain("passed on");
		expect(
			economyMessage({ type: "purchase-passed", playerId: 0, space: 2 }, playerName),
		).toContain("Orbital Auction started");
	});

	it("uses the modeled victory reason for debrief copy", () => {
		const playerName = (id: number) => `PLAYER-${id + 1}`;
		const creditorName = () => "MISSION CONTROL";
		expect(
			resolutionDescription(
				{ kind: "victory", winnerId: 0, reason: "turn-limit" },
				playerName,
				creditorName,
			),
		).toContain("Turn Limit");
		expect(
			resolutionDescription(
				{ kind: "victory", winnerId: 0, reason: "elimination" },
				playerName,
				creditorName,
			),
		).toContain("last active");
		expect(victoryCrestLabel("turn-limit")).toBe("TURN LIMIT · FINAL STANDINGS");
		expect(victoryCrestLabel("elimination")).toBe("LAST COMMANDER STANDING");
	});
});
