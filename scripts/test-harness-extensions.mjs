#!/usr/bin/env node
/**
 * Behavioral smoke tests for the harness extensions in pi-config/extensions/.
 *
 * Each extension is loaded with a mock ExtensionAPI and driven through its
 * events (session_start, tool_result, ...) against a temporary workspace with
 * a harness-policy.json. Tests assert the observable contract: what gets
 * appended to tool results, what commands run, what gets logged, and that a
 * missing/invalid policy disables mechanisms instead of guessing.
 *
 * The extensions must stay runtime-package-free (type-only imports from the
 * Pi package) so this test runs with plain Node — no container, no Pi
 * install. Run: node scripts/test-harness-extensions.mjs
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, mkdirSync, utimesSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EXTENSIONS_DIR = new URL("../pi-config/extensions/", import.meta.url).pathname;
const { diffOutputLines, globToRegExp, toRelativePosix } = await import(
	`${EXTENSIONS_DIR}lib/verification.ts`
);

let passed = 0;
let failed = 0;

async function test(name, fn) {
	try {
		await fn();
		passed += 1;
		console.log(`ok   - ${name}`);
	} catch (err) {
		failed += 1;
		console.error(`FAIL - ${name}`);
		console.error(err);
	}
}

async function withWorkspace(fn) {
	const dir = mkdtempSync(join(tmpdir(), "xspace-ext-test-"));
	try {
		return await fn(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function writePolicy(dir, policy) {
	writeFileSync(join(dir, "harness-policy.json"), `${JSON.stringify(policy, null, 2)}\n`);
}

/**
 * Mock ExtensionAPI. `execImpl(command, args, options)` returns the fake
 * process result; by default every command succeeds with empty output.
 */
function createMockPi(execImpl) {
	const handlers = new Map();
	const execCalls = [];
	const pi = {
		on(event, handler) {
			if (!handlers.has(event)) handlers.set(event, []);
			handlers.get(event).push(handler);
		},
		async exec(command, args, options) {
			execCalls.push({ command, args, options });
			if (execImpl) return execImpl(command, args, options);
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		},
		registerTool() {},
		registerCommand() {},
		registerShortcut() {},
		registerFlag() {},
		sendMessage() {},
		sendUserMessage() {},
		appendEntry() {},
	};
	return { pi, handlers, execCalls };
}

function makeContext(dir) {
	return { cwd: dir, signal: new AbortController().signal };
}

async function fire(handlers, event, payload, ctx) {
	let result;
	for (const handler of handlers.get(event) ?? []) {
		const returned = await handler(payload, ctx);
		if (returned !== undefined) result = returned;
	}
	return result;
}

function editResult(path) {
	return {
		type: "tool_result",
		toolName: "edit",
		toolCallId: `call-${Math.random().toString(36).slice(2)}`,
		input: { path, edits: [{ oldText: "a", newText: "b" }] },
		content: [{ type: "text", text: `Edited ${path}.` }],
		isError: false,
	};
}

/** Scripted exec: one output per call; the last output repeats afterwards. */
function scriptedExec(outputs) {
	let index = 0;
	return (_command, _args) => {
		const output = outputs[Math.min(index, outputs.length - 1)];
		index += 1;
		return {
			stdout: output.text ?? "",
			stderr: "",
			code: output.exitCode ?? 0,
			killed: output.killed === true,
			truncated: false,
		};
	};
}

const policyBase = {
	verification: {
		command: "npm run check",
		timeoutSeconds: 5,
		watch: ["src/**"],
		maxNewErrors: 20,
		debounceMs: 5,
		logPath: ".harness/verification.log",
	},
};

// ---------------------------------------------------------------------------
// Library unit tests (pure functions)
// ---------------------------------------------------------------------------

await test("diffOutputLines reports only lines absent from the baseline", () => {
	const diff = diffOutputLines(
		["alpha:1:1 error A", "beta:2:2 error B"],
		["alpha:1:1 error A", "beta:2:2 error B", "gamma:3:3 error C"],
	);
	assert.deepEqual(diff.added, ["gamma:3:3 error C"]);
	assert.deepEqual(diff.removed, []);
});

await test("diffOutputLines is a multiset diff (repeats and resolutions)", () => {
	const grew = diffOutputLines(["x"], ["x", "x", "y"]);
	assert.deepEqual(grew.added, ["x", "y"]);
	assert.deepEqual(grew.removed, []);
	const shrank = diffOutputLines(["x", "x", "y"], ["x"]);
	assert.deepEqual(shrank.added, []);
	assert.deepEqual(shrank.removed, ["x", "y"]);
});

await test("globToRegExp honors **, * segment boundaries, and {a,b} alternation", () => {
	assert.equal(globToRegExp("src/**").test("src/lib/engine/game.ts"), true);
	assert.equal(globToRegExp("src/**").test("src"), false);
	assert.equal(globToRegExp("src/*.ts").test("src/app.ts"), true);
	assert.equal(globToRegExp("src/*.ts").test("src/lib/app.ts"), false);
	assert.equal(globToRegExp("src/lib/{engine,stores}/*.ts").test("src/lib/stores/game.ts"), true);
	assert.equal(globToRegExp("src/lib/{engine,stores}/*.ts").test("src/lib/audio/sfx.ts"), false);
	assert.equal(globToRegExp("**/*.test.ts").test("src/lib/engine/game.test.ts"), true);
});

await test("toRelativePosix normalizes tool paths against the workspace", () => {
	const cwd = "/workspace";
	assert.equal(toRelativePosix("src/lib/game.ts", cwd), "src/lib/game.ts");
	assert.equal(toRelativePosix("/workspace/src/lib/game.ts", cwd), "src/lib/game.ts");
	assert.equal(toRelativePosix("../outside.ts", cwd), "/outside.ts");
});

// ---------------------------------------------------------------------------
// verification-loop extension
// ---------------------------------------------------------------------------

await test("verification-loop stays disabled without a policy file", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers, execCalls } = createMockPi();
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const result = await fire(handlers, "tool_result", editResult("src/lib/game.ts"), ctx);
		assert.equal(result, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("verification-loop warms a baseline and reports only new lines", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, policyBase);
		// Output lines are content-diffed, so the scenario keeps a stable
		// baseline line and adds/removes one error line (no fluctuating
		// summary line) to isolate the diff semantics.
		const outputs = [
			{ text: "check: clean\n" }, // warm-up baseline
			{ text: "check: clean\nsrc/lib/game.ts:10:5 error TS2345: bad type\n", exitCode: 1 },
			{ text: "check: clean\nsrc/lib/game.ts:10:5 error TS2345: bad type\n", exitCode: 1 },
			{ text: "check: clean\n" },
		];
		const { pi, handlers, execCalls } = createMockPi(scriptedExec(outputs));
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		// Let the background warm-up run finish.
		await new Promise((resolve) => setTimeout(resolve, 40));
		assert.equal(execCalls.length, 1, "warm-up ran the configured check command");
		assert.deepEqual(execCalls[0].args, ["-lc", "npm run check"]);

		// Edit introduces one new error line -> exactly that line is appended.
		const first = await fire(handlers, "tool_result", editResult("src/lib/game.ts"), ctx);
		const firstText = first.content.map((part) => part.text).join("\n");
		assert.match(firstText, /1 new output line\(s\)/);
		assert.match(firstText, /src\/lib\/game\.ts:10:5 error TS2345: bad type/);
		assert.doesNotMatch(firstText, /check: clean/);

		// Same state again -> nothing new.
		const second = await fire(handlers, "tool_result", editResult("src/lib/game.ts"), ctx);
		const secondText = second.content.map((part) => part.text).join("\n");
		assert.match(secondText, /no new output lines/);

		// Error fixed -> resolved count reported, no new lines.
		const third = await fire(handlers, "tool_result", editResult("src/lib/game.ts"), ctx);
		const thirdText = third.content.map((part) => part.text).join("\n");
		assert.match(thirdText, /no new output lines/);
		assert.match(thirdText, /1 line\(s\) resolved/);

		assert.ok(existsSync(join(dir, ".harness", "verification.log")), "full output logged");
		const log = readFileSync(join(dir, ".harness", "verification.log"), "utf8");
		assert.match(log, /^# npm run check @/m, "log carries the run header");
		assert.match(log, /check: clean/, "log holds the latest run output");
	});
});

await test("verification-loop skips edits outside the watch globs", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, policyBase);
		const { pi, handlers, execCalls } = createMockPi();
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		const outside = await fire(handlers, "tool_result", editResult("README.md"), ctx);
		assert.equal(outside, undefined);
		assert.equal(execCalls.length, 0);
		const inside = await fire(handlers, "tool_result", editResult("src/lib/game.ts"), ctx);
		assert.ok(inside, "watched edit gets a verdict");
		assert.equal(execCalls.length, 1);
	});
});

await test("verification-loop coalesces a burst of edits into one check run", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			...policyBase,
			verification: { ...policyBase.verification, debounceMs: 30 },
		});
		const { pi, handlers, execCalls } = createMockPi(scriptedExec([
			{ text: "clean\n" },
			{ text: "src/a.ts:1:1 Error: x\n", exitCode: 1 },
		]));
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		// Warm the baseline so the burst itself produces a diff verdict.
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		await new Promise((resolve) => setTimeout(resolve, 40));
		const afterWarmup = execCalls.length;
		const [a, b] = await Promise.all([
			fire(handlers, "tool_result", editResult("src/a.ts"), ctx),
			fire(handlers, "tool_result", editResult("src/b.ts"), ctx),
		]);
		assert.equal(execCalls.length, afterWarmup + 1, "one check run for the whole burst");
		const verdictOf = (result) => result.content[result.content.length - 1].text;
		assert.equal(verdictOf(a), verdictOf(b), "siblings in the burst share one verdict");
		assert.match(verdictOf(a), /1 new output line\(s\)/);
	});
});

await test("verification-loop reports timeouts without blocking the agent", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, policyBase);
		const { pi, handlers } = createMockPi(() => ({
			stdout: "",
			stderr: "",
			code: 143,
			killed: true,
			truncated: false,
		}));
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		const result = await fire(handlers, "tool_result", editResult("src/lib/game.ts"), ctx);
		const text = result.content.map((part) => part.text).join("\n");
		assert.match(text, /timed out after 5s/);
	});
});

await test("verification-loop caps appended new lines at maxNewErrors", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			...policyBase,
			verification: { ...policyBase.verification, maxNewErrors: 2 },
		});
		const many = Array.from({ length: 6 }, (_, i) => `src/x.ts:${i}:1 Error: e${i}`).join("\n");
		const { pi, handlers } = createMockPi(scriptedExec([
			{ text: "clean\n" },
			{ text: `${many}\n`, exitCode: 1 },
		]));
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		await new Promise((resolve) => setTimeout(resolve, 40));
		const result = await fire(handlers, "tool_result", editResult("src/x.ts"), ctx);
		const text = result.content.map((part) => part.text).join("\n");
		assert.match(text, /6 new output line\(s\)/);
		assert.match(text, /4 more line\(s\) in \.harness\/verification\.log/);
		assert.doesNotMatch(text, /Error: e5/);
	});
});

// ---------------------------------------------------------------------------
// completion-guard extension
// ---------------------------------------------------------------------------

const completionPolicy = {
	completion: {
		gates: ["npm run verify"],
		timeoutSeconds: 5,
		requireCleanTree: true,
		evidence: ["EVIDENCE.png"],
		maxContinuations: 2,
		logPath: ".harness/completion-gates.log",
		flagPath: ".harness/completion-flagged.json",
	},
};

function settleEvent(outcome = "completed") {
	return { type: "agent_before_settle", outcome, entries: [], continue: false };
}

/**
 * Mock exec for completion-guard: dispatches the gate command (bash -lc) and
 * `git status --porcelain` independently so a test can set each result.
 */
function completionExec({ gate = { exitCode: 0, text: "" }, git = { code: 0, stdout: "" } } = {}) {
	return (command, args) => {
		if (command === "git") {
			return { stdout: git.stdout, stderr: "", code: git.code, killed: false, truncated: false };
		}
		return {
			stdout: gate.text,
			stderr: "",
			code: gate.exitCode,
			killed: gate.killed === true,
			truncated: false,
		};
	};
}

async function loadCompletionGuard() {
	const { default: completionGuard } = await import(`${EXTENSIONS_DIR}completion-guard.ts`);
	return completionGuard;
}

await test("completion-guard stays disabled without a policy file", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers, execCalls } = createMockPi();
		const completionGuard = await loadCompletionGuard();
		completionGuard(pi);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), makeContext(dir));
		assert.equal(result, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("completion-guard allows settle when gates pass, tree clean, evidence present", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, completionPolicy);
		writeFileSync(join(dir, "EVIDENCE.png"), "x");
		const { pi, handlers } = createMockPi(completionExec({ git: { code: 0, stdout: "" } }));
		const completionGuard = await loadCompletionGuard();
		completionGuard(pi);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), makeContext(dir));
		assert.equal(result, undefined, "clean settle is not intercepted");
	});
});

await test("completion-guard blocks a red gate and requests a bounded continuation", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, completionPolicy);
		writeFileSync(join(dir, "EVIDENCE.png"), "x");
		const { pi, handlers } = createMockPi(
			completionExec({ gate: { exitCode: 1, text: "verify: FAILED at e2e\n3 specs failed" }, git: { code: 0, stdout: "" } }),
		);
		const completionGuard = await loadCompletionGuard();
		completionGuard(pi);
		const ctx = makeContext(dir);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(result, "red gate is intercepted");
		assert.equal(result.continue, true, "continuation requested");
		const note = result.entries[result.entries.length - 1];
		assert.equal(note.type, "custom_message");
		assert.equal(note.customType, "completion-guard");
		assert.match(note.content, /npm run verify/);
		assert.match(note.content, /FAILED at e2e/);
		assert.match(note.content, /Continuation 1 of 2/);
	});
});

await test("completion-guard flags a dirty working tree", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, completionPolicy);
		writeFileSync(join(dir, "EVIDENCE.png"), "x");
		const { pi, handlers } = createMockPi(
			completionExec({ gate: { exitCode: 0, text: "" }, git: { code: 0, stdout: " M src/lib/game.ts\n?? src/lib/new.ts" } }),
		);
		const completionGuard = await loadCompletionGuard();
		completionGuard(pi);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), makeContext(dir));
		assert.ok(result);
		const note = result.entries[result.entries.length - 1];
		assert.match(note.content, /working tree is dirty \(2 path\(s\)\)/);
		assert.match(note.content, /commit the milestone work/);
	});
});

await test("completion-guard stops and flags after the continuation budget is exhausted", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, completionPolicy);
		// Evidence intentionally absent so every settle is red.
		const { pi, handlers } = createMockPi(
			completionExec({ gate: { exitCode: 1, text: "boom" }, git: { code: 0, stdout: "" } }),
		);
		const completionGuard = await loadCompletionGuard();
		completionGuard(pi);
		const ctx = makeContext(dir);

		const first = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(first.continue, true);
		const second = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(second.continue, true);

		const third = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.notEqual(third.continue, true, "no continuation past the budget");
		const note = third.entries[third.entries.length - 1];
		assert.match(note.content, /stopping with unresolved completion violations/);

		const flagPath = join(dir, ".harness", "completion-flagged.json");
		assert.ok(existsSync(flagPath), "flag file written for the operator");
		const flag = JSON.parse(readFileSync(flagPath, "utf8"));
		assert.equal(flag.continuationsUsed, 2);
		assert.equal(flag.maxContinuations, 2);
		assert.ok(Array.isArray(flag.violations) && flag.violations.length > 0);
	});
});

await test("completion-guard skips errored or aborted runs", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, completionPolicy);
		const { pi, handlers, execCalls } = createMockPi(completionExec({ gate: { exitCode: 1, text: "boom" } }));
		const completionGuard = await loadCompletionGuard();
		completionGuard(pi);
		const ctx = makeContext(dir);
		assert.equal(await fire(handlers, "agent_before_settle", settleEvent("error"), ctx), undefined);
		assert.equal(await fire(handlers, "agent_before_settle", settleEvent("aborted"), ctx), undefined);
		assert.equal(execCalls.length, 0, "no gate time spent on hard exits");
	});
});

// ---------------------------------------------------------------------------
// test-determinism extension
// ---------------------------------------------------------------------------

const testsPolicy = {
	tests: {
		include: ["tests/**", "src/**/*.test.ts"],
		forbidden: [{ pattern: "waitForTimeout\\s*\\(", message: "timing-based wait" }],
		syncPrimitive: "the test seam",
		command: "python3 check-test-determinism.py .",
		timeoutSeconds: 5,
		maxViolations: 20,
		debounceMs: 5,
		logPath: ".harness/test-determinism.log",
	},
};

await test("test-determinism stays disabled without a policy file", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers, execCalls } = createMockPi();
		const { default: testDeterminism } = await import(`${EXTENSIONS_DIR}test-determinism.ts`);
		testDeterminism(pi);
		const result = await fire(handlers, "tool_result", editResult("tests/e2e/game.spec.ts"), makeContext(dir));
		assert.equal(result, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("test-determinism reports a newly introduced violation after a test edit", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, testsPolicy);
		const { pi, handlers } = createMockPi(scriptedExec([
			{ text: "" }, // warm-up baseline: clean suite
			{ text: "tests/e2e/game.spec.ts:12: timing-based wait; use the test seam instead\n", exitCode: 1 },
		]));
		const { default: testDeterminism } = await import(`${EXTENSIONS_DIR}test-determinism.ts`);
		testDeterminism(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		await new Promise((resolve) => setTimeout(resolve, 40));
		const result = await fire(handlers, "tool_result", editResult("tests/e2e/game.spec.ts"), ctx);
		const text = result.content.map((part) => part.text).join("\n");
		assert.match(text, /1 new violation\(s\)/);
		assert.match(text, /timing-based wait/);
		assert.match(text, /use the test seam instead/);
		assert.match(text, /timing-based waits do not count/);
	});
});

await test("test-determinism skips edits outside the test include globs", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, testsPolicy);
		const { pi, handlers, execCalls } = createMockPi();
		const { default: testDeterminism } = await import(`${EXTENSIONS_DIR}test-determinism.ts`);
		testDeterminism(pi);
		const ctx = makeContext(dir);
		const outside = await fire(handlers, "tool_result", editResult("src/lib/engine/game.ts"), ctx);
		assert.equal(outside, undefined);
		assert.equal(execCalls.length, 0);
		const inside = await fire(handlers, "tool_result", editResult("tests/e2e/game.spec.ts"), ctx);
		assert.ok(inside, "a test-file edit triggers the determinism check");
		assert.equal(execCalls.length, 1);
	});
});

// ---------------------------------------------------------------------------
// state-handoff extension
// ---------------------------------------------------------------------------

const handoffPolicy = {
	handoff: {
		path: ".harness/handoff.md",
		maxChars: 8000,
		maxContinuations: 2,
		flagPath: ".harness/handoff-flagged.json",
	},
};

function beforeAgentStartEvent() {
	return { type: "before_agent_start", messageType: "user", prompt: "Execute Milestone 1 now." };
}

await test("state-handoff stays disabled without a handoff policy", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		const inject = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(inject, undefined);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined);
	});
});

await test("state-handoff injects the artifact on the first run only", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, ".harness", "handoff.md"), "## State\nMilestone 1 done; engine loop works.");
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const first = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.ok(first, "artifact is injected on entry");
		assert.equal(first.message.customType, "harness-handoff");
		assert.equal(first.message.display, true);
		assert.match(first.message.content, /Milestone 1 done; engine loop works/);
		assert.match(first.message.content, /Update it/);
		const second = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(second, undefined, "no re-injection on later runs");
	});
});

await test("state-handoff does not inject when the artifact is missing", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const inject = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(inject, undefined);
	});
});

await test("state-handoff blocks settle on a missing artifact, then flags after the budget", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);

		const first = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(first, "missing artifact is intercepted");
		assert.equal(first.continue, true);
		const note = first.entries[first.entries.length - 1];
		assert.equal(note.customType, "state-handoff");
		assert.match(note.content, /handoff artifact is missing: \.harness\/handoff\.md/);
		assert.match(note.content, /Write the handoff artifact, then finish\./);
		assert.match(note.content, /Continuation 1 of 2/);

		await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		const third = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(third.continue, false, "budget exhausted stops requesting continuations");
		assert.match(third.entries[third.entries.length - 1].content, /flagged in \.harness\/handoff-flagged\.json/);
		assert.ok(existsSync(join(dir, ".harness", "handoff-flagged.json")), "operator flag written");
	});
});

await test("state-handoff blocks settle on a stale artifact", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		mkdirSync(join(dir, ".harness"), { recursive: true });
		const artifact = join(dir, ".harness", "handoff.md");
		writeFileSync(artifact, "old state from a previous session");
		// Backdate the artifact so it predates the session.
		const past = new Date(Date.now() - 60_000);
		utimesSync(artifact, past, past);
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(result);
		assert.match(result.entries[result.entries.length - 1].content, /handoff artifact is stale/);
	});
});

await test("state-handoff blocks settle on an empty artifact", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, ".harness", "handoff.md"), "   \n");
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(result);
		assert.match(result.entries[result.entries.length - 1].content, /handoff artifact is empty/);
	});
});

await test("state-handoff allows settle when the artifact was written this session", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, ".harness", "handoff.md"), "fresh state written during this session");
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(result, undefined, "fresh artifact settles cleanly");
	});
});

await test("state-handoff skips errored or aborted runs", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, handoffPolicy);
		const { pi, handlers } = createMockPi();
		const { default: stateHandoff } = await import(`${EXTENSIONS_DIR}state-handoff.ts`);
		stateHandoff(pi);
		const ctx = makeContext(dir);
		for (const outcome of ["aborted", "error"]) {
			const result = await fire(handlers, "agent_before_settle", settleEvent(outcome), ctx);
			assert.equal(result, undefined);
		}
	});
});

// ---------------------------------------------------------------------------
// garden-report extension
// ---------------------------------------------------------------------------

const gardenPolicy = {
	garden: {
		include: ["src/**"],
		markers: ["TODO", "FIXME"],
		churn: true,
		metrics: [],
		timeoutSeconds: 5,
		maxContinuations: 2,
		logPath: ".harness/garden.json",
		metricsLogDir: ".harness/garden",
		flagPath: ".harness/garden-flagged.json",
	},
};

/**
 * Mock exec for garden-report: dispatches git subcommands and metric commands
 * (which arrive as `bash -lc <command>`).
 */
function gardenExec({
	git = {},
	metrics = {},
} = {}) {
	const defaults = {
		revParse: { code: 0, stdout: "abc1234\n" },
		numstat: { code: 0, stdout: "10\t2\tsrc/lib/game.ts\n3\t0\tsrc/lib/new.ts\n" },
		status: { code: 0, stdout: "?? src/lib/tmp.ts\n" },
		lsFiles: { code: 0, stdout: "src/lib/game.ts\nREADME.md\n" },
	};
	return (command, args) => {
		if (command === "git") {
			const sub = args[0];
			if (sub === "rev-parse") return git.revParse ?? defaults.revParse;
			if (sub === "diff") return git.numstat ?? defaults.numstat;
			if (sub === "status") return git.status ?? defaults.status;
			if (sub === "ls-files") return git.lsFiles ?? defaults.lsFiles;
			return { code: 1, stdout: "", stderr: "" };
		}
		// bash -lc <metric command>
		const script = args[1] ?? "";
		for (const [name, result] of Object.entries(metrics)) {
			if (script.includes(name)) {
				return {
					stdout: result.text ?? "",
					stderr: "",
					code: result.exitCode ?? 0,
					killed: result.killed === true,
					truncated: false,
				};
			}
		}
		return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
	};
}

async function loadGardenReport() {
	const { default: gardenReport } = await import(`${EXTENSIONS_DIR}garden-report.ts`);
	return gardenReport;
}

function readGardenReport(dir) {
	return JSON.parse(readFileSync(join(dir, ".harness", "garden.json"), "utf8"));
}

await test("garden-report stays disabled without a garden policy", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers, execCalls } = createMockPi();
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined);
		assert.equal(execCalls.length, 0, "no commands run without a policy");
	});
});

await test("garden-report records churn, markers, and writes the report", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, gardenPolicy);
		mkdirSync(join(dir, "src", "lib"), { recursive: true });
		writeFileSync(join(dir, "src", "lib", "game.ts"), "// TODO: fix this\n// TODOS are not markers\n");
		const { pi, handlers } = createMockPi(
			gardenExec({ lsFiles: { code: 0, stdout: "src/lib/game.ts\nREADME.md\n" } }),
		);
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined, "signal-only garden does not block");
		const report = readGardenReport(dir);
		assert.equal(report.churn.filesChanged, 2);
		assert.equal(report.churn.linesAdded, 13);
		assert.equal(report.churn.linesRemoved, 2);
		assert.deepEqual(report.churn.untracked, ["src/lib/tmp.ts"]);
		assert.deepEqual(report.churn.topFiles[0], { path: "src/lib/game.ts", added: 10, removed: 2 });
		assert.equal(report.markers.filesScanned, 1, "README.md is outside the include globs");
		assert.equal(report.markers.byPattern.TODO, 1, "word-boundary match: TODOS is not TODO");
		assert.equal(report.markers.byPattern.FIXME, 0);
		assert.equal(report.markers.total, 1);
	});
});

await test("garden-report treats a failing blocking metric as a completion violation", async () => {
	await withWorkspace(async (dir) => {
		const policy = JSON.parse(JSON.stringify(gardenPolicy));
		policy.garden.metrics = [{ name: "unused-exports", command: "check-unused", mode: "blocking" }];
		writePolicy(dir, policy);
		const { pi, handlers } = createMockPi(
			gardenExec({
				metrics: { "check-unused": { exitCode: 1, text: "src/lib/old.ts: unused export foo" } },
			}),
		);
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(result, "blocking metric failure is intercepted");
		assert.equal(result.continue, true);
		const note = result.entries[result.entries.length - 1];
		assert.equal(note.customType, "garden-report");
		assert.match(note.content, /garden metric `unused-exports` failed \(blocking mode, exit 1\)/);
		assert.match(note.content, /unused export foo/);
		const report = readGardenReport(dir);
		assert.equal(report.metrics.length, 1);
		assert.equal(report.metrics[0].exitCode, 1);
		assert.ok(existsSync(join(dir, ".harness", "garden", "unused-exports.log")), "full metric output logged");
	});
});

await test("garden-report signal metrics never block, even when failing", async () => {
	await withWorkspace(async (dir) => {
		const policy = JSON.parse(JSON.stringify(gardenPolicy));
		policy.garden.metrics = [{ name: "dead-code", command: "check-dead", mode: "signal" }];
		writePolicy(dir, policy);
		const { pi, handlers } = createMockPi(
			gardenExec({ metrics: { "check-dead": { exitCode: 1, text: "3 dead files" } } }),
		);
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined, "signal metrics do not block");
		const report = readGardenReport(dir);
		assert.equal(report.metrics[0].exitCode, 1, "the failing signal is still recorded");
		assert.equal(report.metrics[0].mode, "signal");
	});
});

await test("garden-report flags after the blocking budget is exhausted", async () => {
	await withWorkspace(async (dir) => {
		const policy = JSON.parse(JSON.stringify(gardenPolicy));
		policy.garden.metrics = [{ name: "unused-exports", command: "check-unused", mode: "blocking" }];
		writePolicy(dir, policy);
		const { pi, handlers } = createMockPi(
			gardenExec({ metrics: { "check-unused": { exitCode: 1, text: "unused" } } }),
		);
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		const third = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(third.continue, false);
		assert.ok(existsSync(join(dir, ".harness", "garden-flagged.json")), "operator flag written");
	});
});

await test("garden-report falls back to an fs scan when git is absent", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, gardenPolicy);
		mkdirSync(join(dir, "src", "lib"), { recursive: true });
		writeFileSync(join(dir, "src", "lib", "game.ts"), "// FIXME: broken\n");
		const noGit = (command, _args) => {
			if (command === "git") return { code: 128, stdout: "", stderr: "not a git repo" };
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		};
		const { pi, handlers } = createMockPi(noGit);
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined);
		const report = readGardenReport(dir);
		assert.equal(report.churn, null, "no git means no churn report");
		assert.equal(report.markers.byPattern.FIXME, 1, "markers come from the fs scan");
	});
});

await test("garden-report skips errored or aborted runs", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, gardenPolicy);
		const { pi, handlers } = createMockPi();
		const gardenReport = await loadGardenReport();
		gardenReport(pi);
		const ctx = makeContext(dir);
		for (const outcome of ["aborted", "error"]) {
			const result = await fire(handlers, "agent_before_settle", settleEvent(outcome), ctx);
			assert.equal(result, undefined);
		}
	});
});

// ---------------------------------------------------------------------------
// defect-registry extension
// ---------------------------------------------------------------------------

const defectsPolicy = {
	defects: {
		registry: "defects.json",
		timeoutSeconds: 5,
		maxInjectEntries: 10,
		maxContinuations: 2,
		flagPath: ".harness/defects-flagged.json",
	},
};

/** Mock exec for defect-registry: dispatches registry checks (bash -lc). */
function defectsExec(results = {}) {
	return (_command, args) => {
		const script = args[1] ?? "";
		for (const [needle, result] of Object.entries(results)) {
			if (script.includes(needle)) {
				return {
					stdout: result.text ?? "",
					stderr: "",
					code: result.exitCode ?? 0,
					killed: false,
					truncated: false,
				};
			}
		}
		return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
	};
}

async function loadDefectRegistry() {
	const { default: defectRegistry } = await import(`${EXTENSIONS_DIR}defect-registry.ts`);
	return defectRegistry;
}

await test("defect-registry stays disabled without a defects policy", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers, execCalls } = createMockPi();
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		const inject = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(inject, undefined);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("defect-registry is inert without a registry file", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		const { pi, handlers, execCalls } = createMockPi();
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const inject = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(inject, undefined, "no registry file means nothing to inject");
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined);
		assert.equal(execCalls.length, 0, "no checks run without a registry");
	});
});

await test("defect-registry disables itself on a malformed registry", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(join(dir, "defects.json"), '[{"summary": "no id or check"}]');
		const { pi, handlers, execCalls } = createMockPi();
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const inject = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(inject, undefined, "a malformed registry must not half-enforce");
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("defect-registry injects entries on the first run only, with the encode instruction", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([
				{ id: "timing-race", summary: "wall-clock waits in specs", check: "check-timing", found: "v1" },
				{ id: "stale-save-key", check: "check-save-key" },
			]),
		);
		const { pi, handlers } = createMockPi();
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const first = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.ok(first, "registry is injected on entry");
		assert.equal(first.message.customType, "harness-defects");
		assert.match(first.message.content, /2 defect\(s\) are encoded/);
		assert.match(first.message.content, /timing-race — wall-clock waits in specs/);
		assert.match(first.message.content, /permanent check: `check-timing`/);
		assert.match(first.message.content, /stale-save-key/);
		assert.match(first.message.content, /add an entry to defects\.json/);
		const second = await fire(handlers, "before_agent_start", beforeAgentStartEvent(), ctx);
		assert.equal(second, undefined, "no re-injection on later runs");
	});
});

await test("defect-registry blocks settle when a defect check is red", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([{ id: "timing-race", check: "check-timing" }]),
		);
		const { pi, handlers } = createMockPi(
			defectsExec({ "check-timing": { exitCode: 1, text: "tests/e2e/race.spec.ts:9: timing-based wait" } }),
		);
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(result, "red defect check is intercepted");
		assert.equal(result.continue, true);
		const note = result.entries[result.entries.length - 1];
		assert.equal(note.customType, "defect-registry");
		assert.match(note.content, /defect check `timing-race` is red \(exit 1\)/);
		assert.match(note.content, /tests\/e2e\/race\.spec\.ts:9: timing-based wait/);
		assert.match(note.content, /Continuation 1 of 2/);
	});
});

await test("defect-registry allows settle when every defect check is green", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([{ id: "timing-race", check: "check-timing" }]),
		);
		const { pi, handlers } = createMockPi(defectsExec({ "check-timing": { exitCode: 0 } }));
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const settle = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(settle, undefined, "green checks settle cleanly");
	});
});

await test("defect-registry runs every entry, not just the first red one", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([
				{ id: "one", check: "check-one" },
				{ id: "two", check: "check-two" },
			]),
		);
		const ran = [];
		const exec = (_command, args) => {
			const script = args[1] ?? "";
			ran.push(script);
			return { stdout: "", stderr: "", code: script.includes("check-two") ? 1 : 0, killed: false, truncated: false };
		};
		const { pi, handlers } = createMockPi(exec);
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		const result = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.ok(result);
		assert.match(result.entries[result.entries.length - 1].content, /defect check `two` is red/);
		assert.ok(ran.includes("check-one"), "the green check still ran");
		assert.ok(ran.includes("check-two"), "both entries ran");
	});
});

await test("defect-registry flags after the continuation budget is exhausted", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([{ id: "timing-race", check: "check-timing" }]),
		);
		const { pi, handlers } = createMockPi(defectsExec({ "check-timing": { exitCode: 1 } }));
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", { type: "session_start", reason: "startup" }, ctx);
		await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		const third = await fire(handlers, "agent_before_settle", settleEvent(), ctx);
		assert.equal(third.continue, false);
		assert.ok(existsSync(join(dir, ".harness", "defects-flagged.json")), "operator flag written");
	});
});

await test("defect-registry skips errored or aborted runs", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, defectsPolicy);
		writeFileSync(join(dir, "defects.json"), JSON.stringify([{ id: "x", check: "check-x" }]));
		const { pi, handlers, execCalls } = createMockPi();
		const defectRegistry = await loadDefectRegistry();
		defectRegistry(pi);
		const ctx = makeContext(dir);
		for (const outcome of ["aborted", "error"]) {
			const result = await fire(handlers, "agent_before_settle", settleEvent(outcome), ctx);
			assert.equal(result, undefined);
		}
		assert.equal(execCalls.length, 0, "no check time on hard exits");
	});
});

// ---------------------------------------------------------------------------
// boundary-guard extension
// ---------------------------------------------------------------------------

const boundaryPolicy = {
	boundary: {
		sourceGlobs: ["src/**"],
		checkCommand: "npm run check",
		bypassPatterns: ["(?:^|&&|\\|\\||[;&|]\\s*)\\s*(?:npx\\s+)?tsc\\b"],
		maxFlags: 5,
		logPath: ".harness/boundary.log",
	},
};

function bashResult(command) {
	return {
		type: "tool_result",
		toolName: "bash",
		toolCallId: `call-${Math.random().toString(36).slice(2)}`,
		input: { command },
		content: [{ type: "text", text: `ran: ${command}` }],
		isError: false,
	};
}

function resultText(result) {
	return result.content.map((part) => part.text).join("\n");
}

async function loadBoundaryGuard() {
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	return boundaryGuard;
}

await test("boundary-guard stays disabled without a boundary policy", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		const boundaryGuard = await loadBoundaryGuard();
		boundaryGuard(pi);
		const result = await fire(handlers, "tool_result", bashResult("echo x > src/lib/a.ts"), makeContext(dir));
		assert.equal(result, undefined);
	});
});

await test("boundary-guard flags a shell write into the source tree", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, boundaryPolicy);
		const { pi, handlers } = createMockPi();
		const boundaryGuard = await loadBoundaryGuard();
		boundaryGuard(pi);
		const result = await fire(handlers, "tool_result", bashResult("echo hi > src/lib/a.ts"), makeContext(dir));
		assert.ok(result, "the write is flagged");
		const text = resultText(result);
		assert.match(text, /writes into the protected source tree/);
		assert.match(text, /src\/lib\/a\.ts/);
		assert.match(text, /edit\/write tools/);
		assert.ok(existsSync(join(dir, ".harness", "boundary.log")), "the flag is logged");
		const log = readFileSync(join(dir, ".harness", "boundary.log"), "utf8");
		assert.match(log, /echo hi > src\/lib\/a\.ts/);
	});
});

await test("boundary-guard does not flag reads or writes outside the source tree", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, boundaryPolicy);
		const { pi, handlers } = createMockPi();
		const boundaryGuard = await loadBoundaryGuard();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		const read = await fire(handlers, "tool_result", bashResult("grep -rn TODO src/lib/game.ts"), ctx);
		assert.equal(read, undefined, "reads are not writes");
		const outside = await fire(handlers, "tool_result", bashResult("echo hi > /tmp/notes.txt"), ctx);
		assert.equal(outside, undefined, "writes outside the globs are not flagged");
		const tmpWrite = await fire(handlers, "tool_result", bashResult("echo hi > scratch/notes.txt"), ctx);
		assert.equal(tmpWrite, undefined, "writes outside src/** are not flagged");
	});
});

await test("boundary-guard flags raw toolchain runs and exempts the configured check", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, boundaryPolicy);
		const { pi, handlers } = createMockPi();
		const boundaryGuard = await loadBoundaryGuard();
		boundaryGuard(pi);
		const ctx = makeContext(dir);

		const bare = await fire(handlers, "tool_result", bashResult("tsc --noEmit"), ctx);
		assert.ok(bare, "a bare tsc run is flagged");
		assert.match(resultText(bare), /raw toolchain run detected/);
		assert.match(resultText(bare), /npm run check/);

		const npxRun = await fire(handlers, "tool_result", bashResult("cd src && npx tsc -p ."), ctx);
		assert.ok(npxRun, "npx tsc after a separator is flagged");

		const blessed = await fire(handlers, "tool_result", bashResult("npm run check"), ctx);
		assert.equal(blessed, undefined, "the configured check is not a bypass");
	});
});

await test("boundary-guard flags both bypass classes on one command", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, boundaryPolicy);
		const { pi, handlers } = createMockPi();
		const boundaryGuard = await loadBoundaryGuard();
		boundaryGuard(pi);
		const result = await fire(
			handlers,
			"tool_result",
			bashResult("tsc --noEmit && echo patched > src/lib/a.ts"),
			makeContext(dir),
		);
		assert.ok(result);
		const text = resultText(result);
		assert.match(text, /raw toolchain run/);
		assert.match(text, /writes into the protected source tree/);
	});
});

await test("boundary-guard ignores non-bash tools and keeps working with an invalid bypass pattern", async () => {
	await withWorkspace(async (dir) => {
		const policy = JSON.parse(JSON.stringify(boundaryPolicy));
		policy.boundary.bypassPatterns = ["[invalid("];
		writePolicy(dir, policy);
		const { pi, handlers } = createMockPi();
		const boundaryGuard = await loadBoundaryGuard();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		const edit = await fire(handlers, "tool_result", editResult("src/lib/a.ts"), ctx);
		assert.equal(edit, undefined, "edit/write are the sanctioned path");
		const write = await fire(handlers, "tool_result", bashResult("echo x > src/lib/a.ts"), ctx);
		assert.ok(write, "write detection survives an invalid bypass pattern");
	});
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);