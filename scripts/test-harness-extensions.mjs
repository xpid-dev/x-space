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
import { mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from "node:fs";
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);