import { beforeEach, describe, expect, it } from "vitest";
import {
	acquireRafLoop,
	getGraphicsDiagnostics,
	recordBackdropFrame,
	recordGraphicsEffect,
	resetGraphicsDiagnostics,
	setActiveEffects,
	setBackdropMounted,
	setBackdropPaused,
} from "./diagnostics";

beforeEach(() => {
	resetGraphicsDiagnostics();
});

describe("graphics diagnostics registry", () => {
	it("tracks active RAF loops and releases them idempotently", () => {
		const releaseA = acquireRafLoop();
		const releaseB = acquireRafLoop();
		expect(getGraphicsDiagnostics().activeRafLoops).toBe(2);
		releaseA();
		releaseA();
		expect(getGraphicsDiagnostics().activeRafLoops).toBe(1);
		releaseB();
		expect(getGraphicsDiagnostics().activeRafLoops).toBe(0);
	});

	it("tracks backdrop mount, pause, and frame counters", () => {
		setBackdropMounted(true);
		setBackdropPaused(true);
		recordBackdropFrame();
		recordBackdropFrame();
		let snapshot = getGraphicsDiagnostics();
		expect(snapshot.backdropMounted).toBe(true);
		expect(snapshot.backdropPaused).toBe(true);
		expect(snapshot.backdropFrames).toBe(2);
		setBackdropMounted(false);
		snapshot = getGraphicsDiagnostics();
		expect(snapshot.backdropMounted).toBe(false);
		expect(snapshot.backdropPaused).toBe(false);
		expect(snapshot.backdropFrames).toBe(0);
	});

	it("tracks active effects and the most recent effect kind", () => {
		setActiveEffects(3);
		recordGraphicsEffect("warp");
		recordGraphicsEffect("earth-flyby");
		const snapshot = getGraphicsDiagnostics();
		expect(snapshot.activeEffects).toBe(3);
		expect(snapshot.lastEffect).toBe("earth-flyby");
		expect(snapshot.totalEffects).toBe(2);
		setActiveEffects(-4);
		expect(getGraphicsDiagnostics().activeEffects).toBe(0);
	});
});
