import { describe, expect, it } from "vitest";
import { type SfxContext, type SfxName, SfxPlayer, type SfxToneOptions } from "./sfx";

class FakeContext implements SfxContext {
	state = "running";
	readonly tones: SfxToneOptions[] = [];
	volume = 1;
	resumeCalls = 0;
	stopAllCalls = 0;
	closeCalls = 0;

	resume(): Promise<void> {
		this.resumeCalls += 1;
		this.state = "running";
		return Promise.resolve();
	}

	createTone(options: SfxToneOptions): void {
		this.tones.push(options);
	}

	setMasterVolume(value: number): void {
		this.volume = value;
	}

	stopAll(): void {
		this.stopAllCalls += 1;
	}

	close(): Promise<void> {
		this.closeCalls += 1;
		this.state = "closed";
		return Promise.resolve();
	}
}

describe("synthesized sound effects", () => {
	it.each<SfxName>([
		"dice",
		"step",
		"warp",
		"rumble",
		"credits",
		"outpost",
		"auction-bid",
		"auction-win",
		"trade-accept",
		"trade-decline",
	])("schedules the %s cue without assets", (name) => {
		const context = new FakeContext();
		const player = new SfxPlayer(() => context);
		player.play(name);
		expect(context.tones.length).toBeGreaterThan(0);
	});

	it("does not create audio while muted and does not replay on unmute", () => {
		const context = new FakeContext();
		let factories = 0;
		const player = new SfxPlayer(() => {
			factories += 1;
			return context;
		});
		player.setMuted(true);
		player.play("dice");
		expect(factories).toBe(0);
		player.setMuted(false);
		expect(context.tones).toHaveLength(0);
		player.play("step");
		expect(context.tones.length).toBeGreaterThan(0);
	});

	it("silences an existing context immediately and resumes suspended contexts", () => {
		const context = new FakeContext();
		context.state = "suspended";
		const player = new SfxPlayer(() => context);
		player.unlock();
		expect(context.resumeCalls).toBe(1);
		player.play("credits");
		const count = context.tones.length;
		player.setMuted(true);
		player.play("credits");
		expect(context.stopAllCalls).toBe(1);
		expect(context.volume).toBe(0);
		expect(context.tones).toHaveLength(count);
		player.setMuted(false);
		expect(context.volume).toBe(1);
		expect(context.tones).toHaveLength(count);
	});

	it("closes an active context once during idempotent disposal", async () => {
		const context = new FakeContext();
		const player = new SfxPlayer(() => context);
		player.play("dice");
		await player.dispose();
		await player.dispose();
		expect(context.closeCalls).toBe(1);
		expect(context.stopAllCalls).toBe(1);
	});

	it("closes a context when resume rejects", async () => {
		const context = new FakeContext();
		context.state = "suspended";
		context.resume = () => Promise.reject(new Error("resume blocked"));
		const player = new SfxPlayer(() => context);
		player.unlock();
		await Promise.resolve();
		await Promise.resolve();
		expect(context.closeCalls).toBe(1);
	});

	it("closes a context when resume throws synchronously", () => {
		const context = new FakeContext();
		context.state = "suspended";
		context.resume = () => {
			throw new Error("resume blocked");
		};
		const player = new SfxPlayer(() => context);
		expect(() => player.unlock()).not.toThrow();
		expect(context.closeCalls).toBe(1);
	});

	it("fails silently when Web Audio is unavailable", () => {
		const player = new SfxPlayer(() => null);
		expect(() => player.play("warp")).not.toThrow();
		expect(() => player.dispose()).not.toThrow();
	});
});
