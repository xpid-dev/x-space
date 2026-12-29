import { describe, expect, it } from "vitest";
import type { CardEffect, MoveEvent } from "$lib/engine/types";
import {
	buildTween,
	type Episode,
	getRecordedEpisode,
	planEpisode,
	reverseRingPath,
	ringPath,
	STEP_MS,
	WARP_JUMP_MS,
} from "./choreography";

/**
 * The planner is pure: position delta + surviving events in, an episode out.
 * These pin the dice/card/warp/trap/grant combinations — including the
 * card-space-landing case where the dice-phase events were replaced.
 */

const moved = (playerId: string, from: number, to: number): MoveEvent => ({
	type: "moved",
	playerId,
	from,
	to,
});
const warped = (playerId: string, from: number, to: number): MoveEvent => ({
	type: "warped",
	playerId,
	from,
	to,
});
const grant = (playerId: string, amount = 200): MoveEvent => ({
	type: "earth-grant",
	playerId,
	amount,
});
const trapped = (playerId: string): MoveEvent => ({ type: "trapped", playerId });
const rolled = (playerId: string): MoveEvent => ({
	type: "rolled",
	playerId,
	dice: [2, 2],
});
const cardDrawn = (playerId: string, cardId = "anomaly-test"): MoveEvent => ({
	type: "card-drawn",
	playerId,
	deck: "anomaly",
	cardId,
});
const cardEffect = (playerId: string, effect: CardEffect, cardId = "anomaly-test"): MoveEvent => ({
	type: "card-effect",
	playerId,
	cardId,
	effect,
});

describe("ringPath / reverseRingPath", () => {
	it("walks forward clockwise, wrapping at Earth", () => {
		expect(ringPath(0, 3)).toEqual([1, 2, 3]);
		expect(ringPath(26, 2)).toEqual([27, 0, 1, 2]);
		expect(ringPath(5, 5)).toEqual([]);
	});

	it("walks backward counter-clockwise, wrapping at Earth", () => {
		expect(reverseRingPath(4, 1)).toEqual([3, 2, 1]);
		expect(reverseRingPath(2, 27)).toEqual([1, 0, 27]);
		expect(reverseRingPath(7, 7)).toEqual([]);
	});
});

describe("planEpisode — dice-only moves", () => {
	it("steps a plain forward move with no cues", () => {
		const ep = planEpisode("p1", 0, 5, [rolled("p1"), moved("p1", 0, 5)]);
		expect(ep?.moves).toEqual([{ kind: "step", from: 0, to: 5, path: [1, 2, 3, 4, 5] }]);
		expect(ep?.cues).toEqual([]);
	});

	it("raises the grant badge when a forward move wraps past Earth", () => {
		// Dice landed on a card space after wrapping: the earth-grant event was
		// replaced by the card transition, so geometry must recover the badge.
		const ep = planEpisode("p1", 26, 4, [rolled("p1"), moved("p1", 26, 4)]);
		expect(ep?.moves[0]?.kind).toBe("step");
		expect(ep?.cues).toEqual([{ kind: "grant-badge", amount: 200, at: 0 }]);
	});

	it("uses the surviving grant amount when the event is intact", () => {
		const ep = planEpisode("p1", 26, 4, [rolled("p1"), moved("p1", 26, 4), grant("p1", 200)]);
		expect(ep?.cues).toEqual([{ kind: "grant-badge", amount: 200, at: 0 }]);
	});

	it("does not badge a backward-free move that stays short of Earth", () => {
		const ep = planEpisode("p1", 20, 24, [rolled("p1"), moved("p1", 20, 24)]);
		expect(ep?.cues).toEqual([]);
	});
});

describe("planEpisode — corners", () => {
	it("chains dice step + wormhole warp with a streak cue", () => {
		const ep = planEpisode("p1", 3, 21, [rolled("p1"), moved("p1", 3, 7), warped("p1", 7, 21)]);
		expect(ep?.moves).toEqual([
			{ kind: "step", from: 3, to: 7, path: [4, 5, 6, 7] },
			{ kind: "warp", from: 7, to: 21, path: [] },
		]);
		expect(ep?.cues).toEqual([{ kind: "warp-streak", from: 7, to: 21 }]);
	});

	it("badges the Beta wormhole's Earth pass-through", () => {
		const ep = planEpisode("p1", 19, 7, [moved("p1", 19, 21), warped("p1", 21, 7), grant("p1")]);
		expect(ep?.moves.map((m) => m.kind)).toEqual(["step", "warp"]);
		expect(ep?.cues).toEqual([
			{ kind: "warp-streak", from: 21, to: 7 },
			{ kind: "grant-badge", amount: 200, at: 0 },
		]);
	});

	it("raises the vortex cue on a Black Hole trap", () => {
		const ep = planEpisode("p1", 12, 14, [rolled("p1"), moved("p1", 12, 14), trapped("p1")]);
		expect(ep?.moves).toEqual([{ kind: "step", from: 12, to: 14, path: [13, 14] }]);
		expect(ep?.cues).toEqual([{ kind: "vortex", at: 14 }]);
	});
});

describe("planEpisode — card episodes (dice events replaced)", () => {
	it("chains dice step + teleport + warp for Unstable Rift", () => {
		// p1 rolls 23 → 25 (card space), draws "move to 7", warps 7 → 21.
		const ep = planEpisode("p1", 23, 21, [
			cardDrawn("p1"),
			cardEffect("p1", { kind: "move", to: 7 }),
			moved("p1", 25, 7),
			warped("p1", 7, 21),
		]);
		expect(ep?.moves).toEqual([
			{ kind: "step", from: 23, to: 25, path: [24, 25] },
			{ kind: "teleport", from: 25, to: 7, path: [] },
			{ kind: "warp", from: 7, to: 21, path: [] },
		]);
		expect(ep?.cues).toEqual([{ kind: "warp-streak", from: 7, to: 21 }]);
	});

	it("badges an advance card that wraps past Earth", () => {
		// p1 at 22 rolls to 25, draws "advance 8": 25 → 5 wrapping Earth.
		const ep = planEpisode("p1", 22, 5, [
			cardDrawn("p1"),
			cardEffect("p1", { kind: "advance", steps: 8 }),
			moved("p1", 25, 5),
			grant("p1"),
		]);
		expect(ep?.moves).toEqual([
			{ kind: "step", from: 22, to: 25, path: [23, 24, 25] },
			{ kind: "step", from: 25, to: 5, path: [26, 27, 0, 1, 2, 3, 4, 5] },
		]);
		expect(ep?.cues.filter((c) => c.kind === "grant-badge")).toHaveLength(1);
	});

	it("steps backward for a retreat card without badging", () => {
		const ep = planEpisode("p1", 2, 1, [
			cardDrawn("p1"),
			cardEffect("p1", { kind: "back", steps: 3 }),
			moved("p1", 4, 1),
		]);
		expect(ep?.moves).toEqual([
			{ kind: "step", from: 2, to: 4, path: [3, 4] },
			{ kind: "step", from: 4, to: 1, path: [3, 2, 1] },
		]);
		expect(ep?.cues).toEqual([]);
	});

	it("badges a dice wrap when a non-moving card replaced the grant event", () => {
		// p1 at 26 rolls to 4 (wrapped, +200 paid), draws a grant card (no move):
		// the surviving events carry no `moved` and no `earth-grant`.
		const ep = planEpisode("p1", 26, 4, [
			cardDrawn("p1"),
			cardEffect("p1", { kind: "grant", amount: 50 }),
		]);
		expect(ep?.moves).toEqual([{ kind: "step", from: 26, to: 4, path: [27, 0, 1, 2, 3, 4] }]);
		expect(ep?.cues).toEqual([{ kind: "grant-badge", amount: 200, at: 0 }]);
	});

	it("badges the dice wrap even when a moving card follows", () => {
		// p1 at 26 rolls to 4 (wrapped, grant lost), draws "move to 27".
		const ep = planEpisode("p1", 26, 27, [
			cardDrawn("p1"),
			cardEffect("p1", { kind: "move", to: 27 }),
			moved("p1", 4, 27),
		]);
		expect(ep?.moves.map((m) => m.kind)).toEqual(["step", "teleport"]);
		expect(ep?.cues).toEqual([{ kind: "grant-badge", amount: 200, at: 0 }]);
	});
});

describe("planEpisode — edge cases", () => {
	it("plans a teleport when no engine move happened (test seam)", () => {
		const ep = planEpisode("p1", 0, 14, []);
		expect(ep?.moves).toEqual([{ kind: "teleport", from: 0, to: 14, path: [] }]);
	});

	it("returns null when the position did not change", () => {
		expect(planEpisode("p1", 5, 5, [rolled("p1")])).toBeNull();
	});

	it("records the latest episode for the test seam", () => {
		const ep = planEpisode("p2", 0, 2, [moved("p2", 0, 2)]);
		expect(getRecordedEpisode()).toBe(ep);
	});
});

describe("buildTween", () => {
	const centerOf = (space: number) => ({ left: space * 4, top: space * 3 });

	it("paces a dice step at one keyframe per tile", () => {
		const ep = planEpisode("p1", 0, 4, [moved("p1", 0, 4)]);
		expect(ep).not.toBeNull();
		const tween = buildTween(ep as Episode, centerOf, 4);
		expect(tween.durationMs).toBe(4 * STEP_MS);
		expect(tween.keyframes).toHaveLength(5); // origin + 4 tiles
		expect(tween.keyframes[0]?.offset).toBe(0);
		expect(tween.keyframes[4]?.offset).toBe(1);
		expect(tween.keyframes[4]?.left).toBe(16); // centerOf(4)
	});

	it("adds the warp jump duration and an opacity dip", () => {
		const ep = planEpisode("p1", 3, 21, [moved("p1", 3, 7), warped("p1", 7, 21)]);
		expect(ep).not.toBeNull();
		const tween = buildTween(ep as Episode, centerOf, 21);
		expect(tween.durationMs).toBe(4 * STEP_MS + WARP_JUMP_MS);
		const minOpacity = Math.min(...tween.keyframes.map((k) => k.opacity));
		expect(minOpacity).toBe(0);
		expect(tween.keyframes[tween.keyframes.length - 1]?.left).toBe(centerOf(21).left);
	});

	it("forces the timeline to end on the settled position", () => {
		const handBuilt: Episode = {
			seq: 999,
			playerId: "p1",
			moves: [{ kind: "step", from: 0, to: 3, path: [1, 2, 3] }],
			cues: [],
		};
		const tween = buildTween(handBuilt, centerOf, 5);
		expect(tween.keyframes[tween.keyframes.length - 1]?.left).toBe(centerOf(5).left);
	});
});
