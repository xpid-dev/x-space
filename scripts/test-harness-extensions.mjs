#!/usr/bin/env node
/**
 * Behavioral tests for the Node/Bun/TS/JS harness extensions and helper scripts.
 *
 * Covers:
 *   1. Shared verification libs (ANSI strip, globs, runCommand, lexical comment/string stripping)
 *   2. verification-loop.ts (quiet when clean, isError skip, {file}/{files}, turn_end, relatedTestCommand)
 *   3. boundary-guard.ts (ground-truth FS delta, zero read false positives, compound bypass, masked pipes)
 *   4. milestone-settle.ts (entry injection, Phase 1 fail-fast, hash freshness, defect ratchet, deduplication, single budget)
 *   5. loop-guard.ts (identical block/terminate, 2-cycle oscillation, failed-edit nudge)
 *   6. Multi-extension portability test on a non-Svelte Node/TS fixture repo (Session 1 -> Session 2)
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPTS_DIR = new URL(".", import.meta.url).pathname;
const EXTENSIONS_DIR = new URL("../pi-config/extensions/", import.meta.url).pathname;
const RATCHET_SCRIPT = join(SCRIPTS_DIR, "check-ratchet.mjs");
const RUNTIME_PROBE_SCRIPT = join(SCRIPTS_DIR, "probe-runtime-ux.mjs");
const WATCHDOG_SCRIPT = join(SCRIPTS_DIR, "run-with-watchdog.mjs");

const { globToRegExp, runCommand, stripAnsi, stripJsLexical, toRelativePosix } = await import(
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

function createMockPi(execImpl) {
	const handlers = new Map();
	const tools = new Map();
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
		registerTool(tool) {
			if (tool && tool.name) tools.set(tool.name, tool);
		},
		registerCommand() {},
		registerShortcut() {},
		registerFlag() {},
		sendMessage() {},
		sendUserMessage() {},
		appendEntry() {},
	};
	return { pi, handlers, tools, execCalls };
}

function makeContext(dir) {
	return { cwd: dir, signal: new AbortController().signal };
}

/**
 * Simulate Pi dispatching lifecycle hooks sequentially across registered handlers.
 * Aggregates `agent_before_settle` proposals via `event.entries` and tracks `continue`.
 */
async function fire(handlers, event, payload, ctx) {
	if (event === "agent_before_settle") {
		let current = { ...payload, entries: [...(payload.entries ?? [])] };
		let anyContinue;
		let changed = false;
		for (const handler of handlers.get(event) ?? []) {
			const returned = await handler(current, ctx);
			if (returned !== undefined) {
				changed = true;
				current = { ...current, entries: returned.entries ?? current.entries };
				if (returned.continue === true) anyContinue = true;
				else if (returned.continue === false && anyContinue === undefined) anyContinue = false;
			}
		}
		if (!changed) return undefined;
		return { entries: current.entries, continue: anyContinue ?? false };
	}

	if (event === "before_agent_start") {
		const messages = [];
		for (const handler of handlers.get(event) ?? []) {
			const returned = await handler(payload, ctx);
			if (returned?.message) messages.push(returned.message);
		}
		if (messages.length === 0) return undefined;
		return messages.length === 1 ? { message: messages[0] } : { messages, message: messages[0] };
	}

	if (event === "tool_result") {
		let current = payload;
		let changed = false;
		for (const handler of handlers.get(event) ?? []) {
			const returned = await handler(current, ctx);
			if (returned !== undefined) {
				changed = true;
				current = { ...current, ...returned };
			}
		}
		return changed ? current : undefined;
	}

	let result;
	for (const handler of handlers.get(event) ?? []) {
		const returned = await handler(payload, ctx);
		if (returned !== undefined) result = returned;
	}
	return result;
}

function editResult(path, isError = false) {
	return {
		type: "tool_result",
		toolName: "edit",
		toolCallId: `call-${Math.random().toString(36).slice(2)}`,
		input: { path, edits: [{ oldText: "a", newText: "b" }] },
		content: [{ type: "text", text: isError ? `Edit failed on ${path}` : `Edited ${path}.` }],
		isError,
	};
}

function bashCall(command, toolCallId = `bash-${Math.random().toString(36).slice(2)}`) {
	return {
		toolName: "bash",
		toolCallId,
		input: { command },
	};
}

function bashResult(command, toolCallId = `bash-${Math.random().toString(36).slice(2)}`) {
	return {
		type: "tool_result",
		toolName: "bash",
		toolCallId,
		input: { command },
		content: [{ type: "text", text: "(done)" }],
		isError: false,
	};
}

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
			truncated: output.truncated === true,
		};
	};
}

function gitInitRepo(dir, initialFiles = { "README.md": "init\n" }) {
	execFileSync("git", ["init", "-b", "main", "--quiet"], { cwd: dir });
	execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
	execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
	execFileSync("git", ["config", "commit.gpgsign", "false"], { cwd: dir });
	for (const [rel, content] of Object.entries(initialFiles)) {
		const full = join(dir, rel);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, content);
	}
	execFileSync("git", ["add", "-A"], { cwd: dir });
	execFileSync("git", ["commit", "--quiet", "-m", "init"], { cwd: dir });
}

// ---------------------------------------------------------------------------
// 1. Shared verification library tests
// ---------------------------------------------------------------------------

await test("stripAnsi removes ANSI color escape sequences", () => {
	assert.equal(stripAnsi("\x1b[31mError\x1b[0m: bad type"), "Error: bad type");
});

await test("globToRegExp handles **/, **, *, and {a,b} accurately", () => {
	assert.equal(globToRegExp("src/**").test("src/lib/engine/game.ts"), true);
	assert.equal(globToRegExp("src/**").test("src"), false);
	assert.equal(globToRegExp("a/**/b.ts").test("a/b.ts"), true);
	assert.equal(globToRegExp("a/**/b.ts").test("a/x/y/b.ts"), true);
	assert.equal(globToRegExp("a/**/b.ts").test("a/not_b.ts"), false);
	assert.equal(globToRegExp("src/*.ts").test("src/app.ts"), true);
	assert.equal(globToRegExp("src/*.ts").test("src/lib/app.ts"), false);
	assert.equal(globToRegExp("src/lib/{engine,stores}/*.ts").test("src/lib/stores/game.ts"), true);
	assert.equal(globToRegExp("src/lib/{engine,stores}/*.ts").test("src/lib/audio/sfx.ts"), false);
});

await test("runCommand distinguishes maxBuffer truncation from timeout", async () => {
	const { pi } = createMockPi(() => ({
		stdout: "lots of output",
		stderr: "",
		code: null,
		killed: true,
		truncated: true,
	}));
	const run = await runCommand(pi, "/tmp", "echo hi", 5);
	assert.equal(run.truncated, true);
	assert.equal(run.timedOut, false);
});

await test("toRelativePosix normalizes tool paths against the workspace", () => {
	assert.equal(toRelativePosix("src/a.ts", "/repo"), "src/a.ts");
	assert.equal(toRelativePosix("/repo/src/a.ts", "/repo"), "src/a.ts");
	assert.equal(toRelativePosix("/etc/hosts", "/repo"), "/etc/hosts");
});

await test("stripJsLexical ignores comments/strings but scans template expressions and honors directives", () => {
	const src = [
		"// avoid waitForTimeout(100) in tests",
		"/* sleep(50) inside block comment */",
		'const label = "waitForTimeout(100) is banned";',
		"const msg = `do not call sleep(10) or ${sleep(25)}`;",
		"// determinism-ignore",
		"await page.waitForTimeout(10);",
		"setTimeout(cb, 50); // determinism-ignore",
		"setTimeout(cb, 100);",
	].join("\n");

	const { codeLines, ignoredLines } = stripJsLexical(src, {
		keepStrings: false,
		ignoreDirective: "determinism-ignore",
	});
	assert.equal(codeLines.length, 8);
	assert.equal(codeLines[0].includes("waitForTimeout"), false);
	assert.equal(codeLines[1].includes("sleep"), false);
	assert.equal(codeLines[2].includes("waitForTimeout"), false);
	assert.equal(codeLines[3].includes("sleep(10)"), false);
	assert.equal(codeLines[3].includes("sleep(25)"), true);
	assert.equal(ignoredLines.has(6), true);
	assert.equal(ignoredLines.has(7), true);
	assert.equal(ignoredLines.has(8), false);
});

// ---------------------------------------------------------------------------
// 2. verification-loop.ts tests
// ---------------------------------------------------------------------------

const verificationPolicy = {
	verification: {
		command: "npm run check",
		timeoutSeconds: 5,
		watch: ["src/**"],
		logPath: ".harness/verification.log",
	},
};

await test("verification-loop stays disabled without policy", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers, execCalls } = createMockPi();
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		const res = await fire(handlers, "tool_result", editResult("src/a.ts"), ctx);
		assert.equal(res, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("verification-loop stays silent when clean and reports ANSI-stripped failure output", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, verificationPolicy);
		const { pi, handlers } = createMockPi(
			scriptedExec([
				{ text: "0 errors", exitCode: 0 },
				{ text: "\x1b[31msrc/a.ts:1:1 Error: bad type\x1b[0m", exitCode: 1 },
				{ text: "0 errors", exitCode: 0 },
			]),
		);
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		// Clean edit -> silent (undefined)
		assert.equal(await fire(handlers, "tool_result", editResult("src/a.ts"), ctx), undefined);

		// Error edit -> reports stripped diagnostic line
		const errRes = await fire(handlers, "tool_result", editResult("src/a.ts"), ctx);
		assert.ok(errRes);
		const errText = errRes.content.at(-1).text;
		assert.match(errText, /\[harness verification\].*failed \(exit 1\)/);
		assert.match(errText, /src\/a\.ts:1:1 Error: bad type/);
		assert.doesNotMatch(errText, /\x1b/);

		// Fix edit -> silent again
		assert.equal(await fire(handlers, "tool_result", editResult("src/a.ts"), ctx), undefined);
	});
});

await test("verification-loop skips failed (isError) edits and unwatched paths", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, verificationPolicy);
		const { pi, handlers, execCalls } = createMockPi();
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const errEdit = await fire(handlers, "tool_result", editResult("src/a.ts", true), ctx);
		assert.equal(errEdit, undefined);
		const unwatched = await fire(handlers, "tool_result", editResult("README.md"), ctx);
		assert.equal(unwatched, undefined);
		assert.equal(execCalls.length, 0);
	});
});

await test("verification-loop runs relatedTestCommand on matching test edits and reports failures", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			verification: {
				command: "npm run check",
				timeoutSeconds: 5,
				watch: ["src/**"],
				relatedTestCommand: "npx vitest run {file}",
				relatedTestInclude: ["tests/**/*.spec.ts", "src/**/*.test.ts"],
			},
		});
		const { pi, handlers } = createMockPi((_cmd, args) => {
			const shellCmd = args[1];
			if (shellCmd.includes("vitest run")) {
				return {
					stdout: "FAIL tests/a.spec.ts\nAssertionError: expected 1 to equal 2",
					stderr: "",
					code: 1,
					killed: false,
					truncated: false,
				};
			}
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		});
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const testEditRes = await fire(handlers, "tool_result", editResult("tests/a.spec.ts"), ctx);
		assert.ok(testEditRes);
		const text = testEditRes.content.at(-1).text;
		assert.match(text, /\[harness related-test\]/);
		assert.match(text, /npx vitest run 'tests\/a\.spec\.ts'/);
	});
});

// ---------------------------------------------------------------------------
// 4. boundary-guard.ts tests
// ---------------------------------------------------------------------------

const boundaryPolicy = {
	boundary: {
		sourceGlobs: ["src/**"],
		checkCommand: "npm run check",
		verifyCommand: "npm run verify",
		bypassPatterns: [
			"(?:^|&&|\\|\\||[;&|]\\s*)\\s*(?:npx\\s+)?tsc\\b",
			"(?:^|&&|\\|\\||[;&|]\\s*)\\s*(?:npx\\s+)?svelte-check\\b",
		],
		maxFlags: 5,
		logPath: ".harness/boundary.log",
	},
};

await test("boundary-guard flags real out-of-band source mutations and ignores reads", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, boundaryPolicy);
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/app.ts"), "export const x = 1;\n");

		const { pi, handlers } = createMockPi();
		const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
		boundaryGuard(pi);
		const ctx = makeContext(dir);

		// Read commands (even with 2>/dev/null, 2>&1, =>, cp to /tmp, git diff > /tmp) never trigger
		for (const readCmd of [
			"grep -n x src/app.ts 2>/dev/null",
			"ls src/ 2>&1 | head",
			'grep "a => b" src/app.ts',
			"cp src/app.ts /tmp/bak.ts",
			"git diff src/app.ts > /tmp/p.diff",
		]) {
			await fire(handlers, "tool_call", bashCall(readCmd, "id-read"), ctx);
			const res = await fire(handlers, "tool_result", bashResult(readCmd, "id-read"), ctx);
			assert.equal(res, undefined, `must not flag read command: ${readCmd}`);
		}

		// Real out-of-band mutation via node -e / shell
		await fire(handlers, "tool_call", bashCall("node -e 'write src/app.ts'", "id-mut"), ctx);
		writeFileSync(join(dir, "src/app.ts"), "export const x = 2;\n");
		const mutRes = await fire(
			handlers,
			"tool_result",
			bashResult("node -e 'write src/app.ts'", "id-mut"),
			ctx,
		);
		assert.ok(mutRes);
		assert.match(mutRes.content.at(-1).text, /mutated source file\(s\) directly \(src\/app\.ts\)/);
		assert.ok(existsSync(join(dir, ".harness/boundary.log")));

		// Configured formatter mutation is allowed
		await fire(handlers, "tool_call", bashCall("npm run format", "id-fmt"), ctx);
		writeFileSync(join(dir, "src/app.ts"), "export const x = 3;\n");
		const fmtRes = await fire(handlers, "tool_result", bashResult("npm run format", "id-fmt"), ctx);
		assert.equal(fmtRes, undefined);

		// Pure file deletion (rm) is allowed because Pi has no delete tool
		writeFileSync(join(dir, "src/scratch.test.ts"), "export const tmp = 1;\n");
		await fire(handlers, "tool_call", bashCall("rm src/scratch.test.ts", "id-rm"), ctx);
		rmSync(join(dir, "src/scratch.test.ts"));
		const rmRes = await fire(
			handlers,
			"tool_result",
			bashResult("rm src/scratch.test.ts", "id-rm"),
			ctx,
		);
		assert.equal(rmRes, undefined, "pure file deletion must not trigger boundary-guard");
	});
});

await test("boundary-guard blocks compound raw toolchain bypasses and exit-code-masking pipes before execution", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, boundaryPolicy);
		const { pi, handlers } = createMockPi();
		const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
		boundaryGuard(pi);
		const ctx = makeContext(dir);

		// Blessed bare check is clean
		assert.equal(
			await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "b1", input: { command: "npm run check" } }, ctx),
			undefined,
		);

		// Compound command with check + raw tsc must block before execution
		const compoundRes = await fire(
			handlers,
			"tool_call",
			{ toolName: "bash", toolCallId: "b2", input: { command: "npm run check && npx tsc --noEmit" } },
			ctx,
		);
		assert.equal(compoundRes?.block, true);
		assert.match(compoundRes.reason, /raw toolchain run detected/);

		// Exit-code-masking pipe without pipefail is blocked before execution
		const pipeRes = await fire(
			handlers,
			"tool_call",
			{ toolName: "bash", toolCallId: "b3", input: { command: "npm run verify 2>&1 | tail -n 20" } },
			ctx,
		);
		assert.equal(pipeRes?.block, true);
		assert.match(pipeRes.reason, /piped without `set -o pipefail`/);

		// Pipe with pipefail is allowed
		const pipefailRes = await fire(
			handlers,
			"tool_call",
			{ toolName: "bash", toolCallId: "b4", input: { command: "set -o pipefail; npm run verify 2>&1 | tail -n 20" } },
			ctx,
		);
		assert.equal(pipefailRes, undefined);
	});
});

// ---------------------------------------------------------------------------
// 5. milestone-settle.ts tests
// ---------------------------------------------------------------------------

await test("milestone-settle stays disabled without policy", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
		milestoneSettle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		assert.equal(await fire(handlers, "before_agent_start", {}, ctx), undefined);
		assert.equal(
			await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx),
			undefined,
		);
	});
});

await test("milestone-settle Session 1 injects handoff expectation and Phase 1 fails fast without running gates", async () => {
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			completion: {
				gates: ["npm run verify"],
				requireCleanTree: true,
				flagPath: ".harness/settle-flagged.json",
				maxContinuations: 2,
			},
			handoff: { path: ".harness/handoff.md" },
		});
		const { pi, handlers, execCalls } = createMockPi((cmd, args) => {
			if (cmd === "git" && args[0] === "status") {
				return { stdout: " M src/app.ts\n", stderr: "", code: 0, killed: false, truncated: false };
			}
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		});
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
		milestoneSettle(pi);
		const ctx = makeContext(dir);

		await fire(handlers, "session_start", {}, ctx);
		const entry = await fire(handlers, "before_agent_start", {}, ctx);
		assert.ok(entry?.message, "Session 1 still injects handoff requirement when file missing");
		assert.match(entry.message.content, /\.harness\/handoff\.md/);
		assert.match(entry.message.content, /~30 lines/);
		assert.match(entry.message.content, /git log/);

		// Second call in same session does not re-inject
		assert.equal(await fire(handlers, "before_agent_start", {}, ctx), undefined);

		const settle1 = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(settle1.continue, true);
		assert.match(settle1.entries[0].content, /handoff artifact is missing/);
		assert.match(settle1.entries[0].content, /working tree is dirty/);
		assert.equal(
			execCalls.some((c) => c.command === "bash" && c.args[1].includes("npm run verify")),
			false,
			"Phase 1 fail-fast must NOT execute heavy completion.gates",
		);
	});
});

await test("milestone-settle catches stale untouched handoff via hash+mtime even within <2s", async () => {
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, ".harness/handoff.md"), "previous milestone summary\n");
		writePolicy(dir, {
			handoff: { path: ".harness/handoff.md", maxContinuations: 1 },
		});
		const { pi, handlers } = createMockPi();
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
		milestoneSettle(pi);
		const ctx = makeContext(dir);

		await fire(handlers, "session_start", {}, ctx);
		const entry = await fire(handlers, "before_agent_start", {}, ctx);
		assert.match(entry.message.content, /previous milestone summary/);
		assert.match(entry.message.content, /~30 lines/);
		assert.match(entry.message.content, /git log/);

		// Settle immediately without touching handoff.md -> caught as stale
		const staleRes = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(staleRes.continue, true);
		assert.match(staleRes.entries[0].content, /handoff artifact is stale/);

		// Update handoff.md -> settles cleanly
		writeFileSync(join(dir, ".harness/handoff.md"), "updated milestone summary\n");
		const okRes = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(okRes, undefined);
	});
});

await test("milestone-settle enforces defect ratchet, deduplicates gates, and shares one budget", async () => {
	await withWorkspace(async (dir) => {
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([{ id: "d1", summary: "first", check: "npm test" }]),
		);
		writePolicy(dir, {
			completion: {
				gates: ["npm test", "npm run build"],
				requireCleanTree: false,
				maxContinuations: 1,
				flagPath: ".harness/settle-flagged.json",
			},
			defects: { registry: "defects.json" },
		});

		const { pi, handlers, execCalls } = createMockPi((_cmd, args) => {
			const shellCmd = args[1];
			if (shellCmd === "npm run build") {
				return { stdout: "build error", stderr: "", code: 1, killed: false, truncated: false };
			}
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		});
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
		milestoneSettle(pi);
		const ctx = makeContext(dir);

		await fire(handlers, "session_start", {}, ctx);

		// First settle: npm test runs once (deduplicated), build fails
		const res1 = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(res1.continue, true);
		assert.match(res1.entries[0].content, /gate `npm run build` failed/);
		assert.equal(
			execCalls.filter((c) => c.command === "bash" && c.args[1] === "npm test").length,
			1,
			"defect check matching completion.gates is deduplicated",
		);

		// Agent tries to delete baseline defect entry -> caught by ratchet and exhausts single budget
		writeFileSync(join(dir, "defects.json"), "[]");
		const res2 = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(res2.continue, false);
		assert.match(res2.entries[0].content, /ratchet: baseline entry `d1` was deleted/);
		assert.ok(existsSync(join(dir, ".harness/settle-flagged.json")));

		// Errored run skips settle entirely
		const errRun = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "error", entries: [] },
			ctx,
		);
		assert.equal(errRun, undefined);
	});
});

await test("milestone-settle flags malformed defect registry instead of disabling", async () => {
	await withWorkspace(async (dir) => {
		writeFileSync(join(dir, "defects.json"), "[]");
		writePolicy(dir, { defects: { registry: "defects.json", maxContinuations: 1 } });
		const { pi, handlers } = createMockPi();
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
		milestoneSettle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		writeFileSync(join(dir, "defects.json"), "{broken json");
		const res = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(res.continue, true);
		assert.match(res.entries[0].content, /not valid JSON/);
	});
});

await test("milestone-settle reuses bare verified bash runs across git commits for the exact tree hash and rejects pipes, staleness, and opt-out", async () => {
	await withWorkspace(async (dir) => {
		gitInitRepo(dir, {
			".gitignore": ".harness/\n",
			"src/app.ts": "export const v = 1;\n",
		});
		writePolicy(dir, {
			completion: {
				gates: ["npm run verify"],
				requireCleanTree: true,
				reuseVerifiedTree: true,
				logPath: ".harness/completion-gates.log",
			},
			handoff: { path: ".harness/handoff.md" },
		});
		execFileSync("git", ["add", "-A"], { cwd: dir });
		execFileSync("git", ["commit", "--quiet", "-m", "add policy"], { cwd: dir });

		const realStatusMock = (cmd, args) => {
			if (cmd === "git" && args[0] === "status") {
				const out = execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" });
				return { stdout: out, stderr: "", code: 0, killed: false, truncated: false };
			}
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		};

		// 1. Bare `cd <dir> && npm run verify` on dirty tree -> write gitignored handoff -> commit -> settle reuses gate
		{
			const { pi, handlers, execCalls } = createMockPi(realStatusMock);
			const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
			milestoneSettle(pi);
			const ctx = makeContext(dir);

			await fire(handlers, "session_start", {}, ctx);
			writeFileSync(join(dir, "src/app.ts"), "export const v = 2;\n");
			await fire(handlers, "tool_result", bashResult(`cd ${dir} && npm run verify`, "b1"), ctx);
			mkdirSync(join(dir, ".harness"), { recursive: true });
			writeFileSync(join(dir, ".harness/handoff.md"), "verified v=2\n");
			execFileSync("git", ["add", "-A"], { cwd: dir });
			execFileSync("git", ["commit", "--quiet", "-m", "v2"], { cwd: dir });

			const settleRes = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(settleRes, undefined);
			assert.equal(
				execCalls.some((c) => c.command === "bash" && c.args[1] === "npm run verify"),
				false,
				"must reuse verified bare bash run on matching git tree hash",
			);
			const gateLog = readFileSync(join(dir, ".harness/completion-gates.log"), "utf8");
			assert.match(gateLog, /# reused verified bash run \(tree [0-9a-f]{40}\)/);
		}

		// 2. Piped `npm run verify 2>&1 | tail -5` must NOT populate reuse cache
		{
			const { pi, handlers, execCalls } = createMockPi(realStatusMock);
			const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
			milestoneSettle(pi);
			const ctx = makeContext(dir);

			await fire(handlers, "session_start", {}, ctx);
			await fire(handlers, "tool_result", bashResult("npm run verify 2>&1 | tail -5", "b2"), ctx);
			writeFileSync(join(dir, ".harness/handoff.md"), "piped run\n");

			const settleRes = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(settleRes, undefined);
			assert.equal(
				execCalls.filter((c) => c.command === "bash" && c.args[1] === "npm run verify").length,
				1,
				"piped gate must not count as verified for reuse",
			);
		}

		// 3. Modifying a tracked file after bare verify invalidates cached tree hash
		{
			const { pi, handlers, execCalls } = createMockPi(realStatusMock);
			const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
			milestoneSettle(pi);
			const ctx = makeContext(dir);

			await fire(handlers, "session_start", {}, ctx);
			await fire(handlers, "tool_result", bashResult("npm run verify", "b3"), ctx);
			writeFileSync(join(dir, "src/app.ts"), "export const v = 3;\n");
			writeFileSync(join(dir, ".harness/handoff.md"), "edited after verify\n");
			execFileSync("git", ["add", "-A"], { cwd: dir });
			execFileSync("git", ["commit", "--quiet", "-m", "v3"], { cwd: dir });

			const settleRes = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(settleRes, undefined);
			assert.equal(
				execCalls.filter((c) => c.command === "bash" && c.args[1] === "npm run verify").length,
				1,
				"tree mutation after verify must invalidate cache and re-run gate",
			);
		}

		// 4. `completion.reuseVerifiedTree: false` disables reuse
		{
			writePolicy(dir, {
				completion: {
					gates: ["npm run verify"],
					requireCleanTree: true,
					reuseVerifiedTree: false,
					logPath: ".harness/completion-gates.log",
				},
				handoff: { path: ".harness/handoff.md" },
			});
			execFileSync("git", ["add", "-A"], { cwd: dir });
			execFileSync("git", ["commit", "--quiet", "-m", "disable reuse"], { cwd: dir });

			const { pi, handlers, execCalls } = createMockPi(realStatusMock);
			const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
			milestoneSettle(pi);
			const ctx = makeContext(dir);

			await fire(handlers, "session_start", {}, ctx);
			await fire(handlers, "tool_result", bashResult("npm run verify", "b4"), ctx);
			writeFileSync(join(dir, ".harness/handoff.md"), "reuse disabled\n");

			const settleRes = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(settleRes, undefined);
			assert.equal(
				execCalls.filter((c) => c.command === "bash" && c.args[1] === "npm run verify").length,
				1,
				"reuseVerifiedTree: false must always re-run gate",
			);
		}
	});
});

// ---------------------------------------------------------------------------
// 6. loop-guard.ts tests
// ---------------------------------------------------------------------------

await test("loop-guard detects identical repeats, 2-call oscillation, and 3 failed edits", async () => {
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		const { default: loopGuard } = await import(`${EXTENSIONS_DIR}loop-guard.ts`);
		loopGuard(pi);
		const ctx = makeContext(dir);

		// 2-call oscillation: A, B, A, B, A, B -> blocked on 6th call
		const callA = { toolName: "read", toolCallId: "1", input: { path: "a.ts" } };
		const callB = { toolName: "read", toolCallId: "2", input: { path: "b.ts" } };
		for (let i = 0; i < 5; i += 1) {
			const res = await fire(handlers, "tool_call", i % 2 === 0 ? callA : callB, ctx);
			assert.equal(res, undefined);
		}
		const oscRes = await fire(handlers, "tool_call", callB, ctx);
		assert.equal(oscRes.block, true);
		assert.match(oscRes.reason, /oscillation/i);

		// Identical repeats: 3 -> block, 5 -> terminate
		await fire(handlers, "session_start", {}, ctx);
		for (let i = 1; i <= 2; i += 1) {
			assert.equal(await fire(handlers, "tool_call", callA, ctx), undefined);
		}
		const block3 = await fire(handlers, "tool_call", callA, ctx);
		assert.equal(block3.block, true);
		assert.notEqual(block3.terminate, true);
		await fire(handlers, "tool_call", callA, ctx);
		const term5 = await fire(handlers, "tool_call", callA, ctx);
		assert.equal(term5.block, true);
		assert.equal(term5.terminate, true);

		// 3 consecutive failed edits -> nudge; read resets
		await fire(handlers, "session_start", {}, ctx);
		assert.equal(await fire(handlers, "tool_result", editResult("src/x.ts", true), ctx), undefined);
		assert.equal(await fire(handlers, "tool_result", editResult("src/x.ts", true), ctx), undefined);
		const nudge = await fire(handlers, "tool_result", editResult("src/x.ts", true), ctx);
		assert.ok(nudge);
		assert.match(nudge.content.at(-1).text, /3 consecutive failed edit/);

		// Reading the file resets the failed-edit counter
		await fire(
			handlers,
			"tool_result",
			{ toolName: "read", input: { path: "src/x.ts" }, content: [], isError: false },
			ctx,
		);
		assert.equal(await fire(handlers, "tool_result", editResult("src/x.ts", true), ctx), undefined);
	});
});

// ---------------------------------------------------------------------------
// 7. Multi-extension portability integration test (non-Svelte Node/TS repo)
// ---------------------------------------------------------------------------

await test("portability: all harness extensions compose cleanly on a non-Svelte Node/TS repo across Session 1 -> Session 2", async () => {
	await withWorkspace(async (dir) => {
		gitInitRepo(dir, {
			"package.json": JSON.stringify({ name: "bun-api", scripts: { check: "tsc --noEmit", test: "node --test" } }),
			"src/server.ts": "export function port() { return 3000; }\n",
			"tests/server.test.ts": "import assert from 'node:assert';\n",
		});
		writePolicy(dir, {
			verification: { command: "npm run check", watch: ["src/**"] },
			boundary: { sourceGlobs: ["src/**"], checkCommand: "npm run check", verifyCommand: "npm test" },
			completion: { gates: ["npm run check", "npm test"], requireCleanTree: true },
			handoff: { path: ".harness/handoff.md" },
		});
		execFileSync("git", ["add", "-A"], { cwd: dir });
		execFileSync("git", ["commit", "--quiet", "-m", "add policy"], { cwd: dir });

		const { pi, handlers } = createMockPi((cmd, args) => {
			if (cmd === "git" && args[0] === "status") {
				const out = execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" });
				return { stdout: out, stderr: "", code: 0, killed: false, truncated: false };
			}
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		});

		const { default: loopGuard } = await import(`${EXTENSIONS_DIR}loop-guard.ts`);
		const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
		const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);

		loopGuard(pi);
		verificationLoop(pi);
		boundaryGuard(pi);
		milestoneSettle(pi);

		const ctx = makeContext(dir);

		// Session 1
		await fire(handlers, "session_start", {}, ctx);
		const s1Entry = await fire(handlers, "before_agent_start", {}, ctx);
		assert.match(s1Entry.message.content, /\.harness\/handoff\.md/);

		writeFileSync(join(dir, "src/server.ts"), "export function port() { return 4000; }\n");
		const editRes = await fire(handlers, "tool_result", editResult("src/server.ts"), ctx);
		assert.equal(editRes, undefined, "clean edit produces zero noise");

		// Write handoff and commit git-tracked change (ignore .harness/)
		writeFileSync(join(dir, ".gitignore"), ".harness/\n");
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, ".harness/handoff.md"), "Session 1: updated port to 4000.\n");
		execFileSync("git", ["add", "-A"], { cwd: dir });
		execFileSync("git", ["commit", "--quiet", "-m", "m1"], { cwd: dir });

		const s1Settle = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(s1Settle, undefined, "Session 1 settles cleanly on first try");

		// Session 2
		await fire(handlers, "session_start", {}, ctx);
		const s2Entry = await fire(handlers, "before_agent_start", {}, ctx);
		assert.match(s2Entry.message.content, /Session 1: updated port to 4000/);

		// Untouched handoff is caught as stale on Session 2
		const staleSettle = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(staleSettle.continue, true);
		assert.match(staleSettle.entries[0].content, /stale/);

		// Update handoff -> settles cleanly
		writeFileSync(join(dir, ".harness/handoff.md"), "Session 2: verified.\n");
		const s2Settle = await fire(
			handlers,
			"agent_before_settle",
			{ outcome: "completed", entries: [] },
			ctx,
		);
		assert.equal(s2Settle, undefined);
	});
});

await test("check-ratchet.mjs enforces initialMax, softFloor, monotonic updates, and command-number-match", async () => {
	await withWorkspace(async (dir) => {
		// Disabled cleanly without policy
		const noPolicy = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], { encoding: "utf8" });
		assert.equal(noPolicy.status, 0);

		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(
			join(dir, "src/app.ts"),
			[
				"// comment mentioning : any should not count for codePatterns",
				"export const a: any = 1;",
				"export const b: any = 2;",
				"// @ts-ignore keep",
				"// TODO: clean up",
			].join("\n") + "\n",
		);

		writePolicy(dir, {
			ratchet: {
				baselinePath: ".harness/ratchet-baseline.json",
				metrics: [
					{
						id: "ts-escapes",
						kind: "code-pattern-count",
						include: ["src/**/*.ts"],
						codePatterns: [":\\s*any\\b"],
						rawPatterns: ["@ts-ignore\\b"],
						initialMax: 0,
					},
					{
						id: "max-file-loc",
						kind: "max-file-lines",
						include: ["src/**/*.ts"],
						softFloor: 4,
					},
					{
						id: "lint-warnings",
						kind: "command-number-match",
						command: "printf 'Found 12 warnings.\\n'",
						regex: "Found (\\d+) warnings?",
						missingValue: 0,
					},
				],
			},
		});

		// Initial check fails ts-escapes (3 > 0) and max-file-loc has no baseline yet (passes)
		const initialFail = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir, "--json"], {
			encoding: "utf8",
		});
		assert.equal(initialFail.status, 1);
		const initialJson = JSON.parse(initialFail.stdout);
		assert.equal(initialJson.violations.length, 1);
		assert.equal(initialJson.violations[0].id, "ts-escapes");
		assert.equal(initialJson.violations[0].current, 3);

		// Relax initialMax to 5 for update test and verify monotonic tightening
		writePolicy(dir, {
			ratchet: {
				baselinePath: ".harness/ratchet-baseline.json",
				metrics: [
					{
						id: "ts-escapes",
						kind: "code-pattern-count",
						include: ["src/**/*.ts"],
						codePatterns: [":\\s*any\\b"],
						rawPatterns: ["@ts-ignore\\b"],
						initialMax: 5,
					},
					{
						id: "max-file-loc",
						kind: "max-file-lines",
						include: ["src/**/*.ts"],
						softFloor: 6,
					},
					{
						id: "lint-warnings",
						kind: "command-number-match",
						command: "printf 'Found 12 warnings.\\n'",
						regex: "Found (\\d+) warnings?",
						missingValue: 0,
					},
				],
			},
		});

		const upd1 = spawnSync(process.execPath, [RATCHET_SCRIPT, "update", dir], { encoding: "utf8" });
		assert.equal(upd1.status, 0);
		const base1 = JSON.parse(readFileSync(join(dir, ".harness/ratchet-baseline.json"), "utf8"));
		assert.equal(base1.metrics["ts-escapes"], 3);
		assert.equal(base1.metrics["max-file-loc"], 5);
		assert.equal(base1.metrics["lint-warnings"], 12);

		// Regressing ts-escapes to 4 fails check against tightened ceiling 3
		writeFileSync(
			join(dir, "src/app.ts"),
			"export const a: any = 1;\nexport const b: any = 2;\nexport const c: any = 3;\n// @ts-ignore\n",
		);
		const regressed = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], { encoding: "utf8" });
		assert.equal(regressed.status, 1);
		assert.match(regressed.stdout, /ts-escapes: 4 exceeds ratchet ceiling 3/);

		// softFloor allows max-file-loc=6 even though baseline was 5
		writeFileSync(join(dir, "src/app.ts"), "1\n2\n3\n4\n5\n6\n");
		const passWithSoftFloor = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], {
			encoding: "utf8",
		});
		assert.equal(passWithSoftFloor.status, 0, passWithSoftFloor.stdout);

		// Updating with worse lint-warnings (20) does NOT loosen baseline (stays 12)
		const policyObj = JSON.parse(readFileSync(join(dir, "harness-policy.json"), "utf8"));
		policyObj.ratchet.metrics[2].command = "printf 'Found 20 warnings.\\n'";
		writePolicy(dir, policyObj);
		const upd2 = spawnSync(process.execPath, [RATCHET_SCRIPT, "update", dir], { encoding: "utf8" });
		assert.equal(upd2.status, 0);
		const base2 = JSON.parse(readFileSync(join(dir, ".harness/ratchet-baseline.json"), "utf8"));
		assert.equal(base2.metrics["ts-escapes"], 0, "improvement tightens ceiling to 0");
		assert.equal(base2.metrics["lint-warnings"], 12, "regression must not loosen ceiling");
	});
});

await test("milestone-settle injects ratchet ceilings from baseline and initialMax on session entry", async () => {
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(
			join(dir, ".harness/ratchet-baseline.json"),
			JSON.stringify({ metrics: { "lint-warnings": 3, "max-file-loc": 400 } }),
		);
		writePolicy(dir, {
			ratchet: {
				baselinePath: ".harness/ratchet-baseline.json",
				metrics: [
					{ id: "ts-escapes", kind: "code-pattern-count", initialMax: 0 },
					{ id: "lint-warnings", kind: "command-number-match" },
					{ id: "max-file-loc", kind: "max-file-lines", softFloor: 450 },
				],
			},
		});
		const { pi, handlers } = createMockPi();
		const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
		milestoneSettle(pi);
		const ctx = makeContext(dir);

		await fire(handlers, "session_start", {}, ctx);
		const startRes = await fire(handlers, "before_agent_start", {}, ctx);
		assert.ok(startRes?.message?.content);
		assert.match(startRes.message.content, /\[harness ratchet\]/);
		assert.match(startRes.message.content, /ts-escapes <= 0/);
		assert.match(startRes.message.content, /lint-warnings <= 3/);
		assert.match(startRes.message.content, /max-file-loc <= 450/);
	});
});

await test("probe-runtime-ux.mjs disables cleanly without policy and classifies hard failures vs advisories", async () => {
	await withWorkspace(async (dir) => {
		const noPolicy = spawnSync(process.execPath, [RUNTIME_PROBE_SCRIPT, dir], { encoding: "utf8" });
		assert.equal(noPolicy.status, 0);
		assert.match(noPolicy.stdout, /disabled/);
	});

	const { summarizeProbeReport, formatProbeSummaryMd } = await import(RUNTIME_PROBE_SCRIPT);
	const sampleReport = {
		minTouchTargetPx: 44,
		pageErrors: [{ viewport: "desktop", message: "boom" }],
		consoleErrors: [],
		viewports: {
			desktop: {
				width: 1440,
				height: 900,
				touch: false,
				initialAudit: {
					horizontalOverflow: false,
					clippedElements: [{ tag: "div", text: "truncated", clientW: 40, clientH: 20, scrollW: 80, scrollH: 20 }],
					offscreenControls: [],
					overlappingControls: [],
					undersizedTouchTargets: [],
					canvasHealth: [{ isBlank: true }],
				},
				steps: [{ label: "Noop", clickBlocked: null, deadControl: true, audit: { horizontalOverflow: false } }],
				reload: { ok: true, audit: { horizontalOverflow: false } },
				filmstrip: ["filmstrip/desktop-00-initial.png"],
			},
			mobile: {
				width: 390,
				height: 844,
				touch: true,
				initialAudit: {
					horizontalOverflow: true,
					clippedElements: [],
					offscreenControls: [],
					overlappingControls: [{ a: "Roll", b: "Help" }],
					undersizedTouchTargets: [{ label: "Mute", width: 24, height: 24 }],
					canvasHealth: [],
				},
				steps: [{ label: "Blocked", clickBlocked: "intercepted", deadControl: false, audit: { horizontalOverflow: false } }],
				reload: { ok: true, audit: { horizontalOverflow: false } },
				filmstrip: ["filmstrip/mobile-00-initial.png"],
			},
		},
	};
	const summary = summarizeProbeReport(sampleReport);
	assert.equal(summary.hardFailures, 3); // 1 pageError + 1 overflow + 1 clickBlocked
	assert.equal(summary.counts.clippedCount, 1);
	assert.equal(summary.counts.blankCanvasCount, 1);
	assert.equal(summary.counts.deadControlCount, 1);
	assert.equal(summary.counts.overlapCount, 1);
	assert.equal(summary.counts.undersizedTouchCount, 1);

	const md = formatProbeSummaryMd({ ...sampleReport, summary });
	assert.match(md, /Hard failures: \*\*3\*\*/);
	assert.match(md, /filmstrip\/desktop-00-initial\.png/);
	assert.match(md, /filmstrip\/mobile-00-initial\.png/);
	assert.ok(md.split("\n").length <= 120);
});

await test("role-guard stays inert without HARNESS_ROLE and enforces allowlist, bash protection, and JSON artifact contract", async () => {
	const savedEnv = {
		HARNESS_ROLE: process.env.HARNESS_ROLE,
		HARNESS_ROLE_WRITE_ALLOWLIST: process.env.HARNESS_ROLE_WRITE_ALLOWLIST,
		HARNESS_ROLE_PROTECTED_GLOBS: process.env.HARNESS_ROLE_PROTECTED_GLOBS,
		HARNESS_ROLE_REQUIRED_ARTIFACT: process.env.HARNESS_ROLE_REQUIRED_ARTIFACT,
		HARNESS_ROLE_JSON_KEYS: process.env.HARNESS_ROLE_JSON_KEYS,
		HARNESS_ROLE_MAX_CONTINUATIONS: process.env.HARNESS_ROLE_MAX_CONTINUATIONS,
	};
	const restoreEnv = () => {
		for (const [k, v] of Object.entries(savedEnv)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};

	await withWorkspace(async (dir) => {
		try {
			delete process.env.HARNESS_ROLE;
			const { default: roleGuard } = await import(`${EXTENSIONS_DIR}role-guard.ts`);

			// Inert when HARNESS_ROLE unset
			{
				const { pi, handlers } = createMockPi();
				roleGuard(pi);
				const ctx = makeContext(dir);
				await fire(handlers, "session_start", {}, ctx);
				const block = await fire(handlers, "tool_call", { toolName: "write", input: { path: "src/app.ts" } }, ctx);
				assert.equal(block, undefined);
				const settle = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
				assert.equal(settle, undefined);
			}

			// Active code-review role
			mkdirSync(join(dir, "src"), { recursive: true });
			writeFileSync(join(dir, "src/app.ts"), "export const v = 1;\n");
			process.env.HARNESS_ROLE = "code-review";
			process.env.HARNESS_ROLE_WRITE_ALLOWLIST = ".harness/review.json";
			process.env.HARNESS_ROLE_PROTECTED_GLOBS = "src/**";
			process.env.HARNESS_ROLE_REQUIRED_ARTIFACT = ".harness/review.json";
			process.env.HARNESS_ROLE_JSON_KEYS = "verdict,summary,findings";
			process.env.HARNESS_ROLE_MAX_CONTINUATIONS = "1";

			const { pi, handlers } = createMockPi();
			roleGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);

			const blockedEdit = await fire(
				handlers,
				"tool_call",
				{ toolName: "edit", input: { path: "src/app.ts" } },
				ctx,
			);
			assert.equal(blockedEdit?.block, true);
			assert.match(blockedEdit?.reason ?? "", /read-only session may only write to \.harness\/review\.json/);

			const allowedWrite = await fire(
				handlers,
				"tool_call",
				{ toolName: "write", input: { path: ".harness/review.json" } },
				ctx,
			);
			assert.equal(allowedWrite, undefined);

			// Missing required artifact triggers continuation once
			const missingSettle = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(missingSettle?.continue, true);
			assert.match(missingSettle?.entries[0].content ?? "", /missing: \.harness\/review\.json/);

			// Valid JSON missing required keys is caught (budget now exhausted -> flagged)
			mkdirSync(join(dir, ".harness"), { recursive: true });
			writeFileSync(join(dir, ".harness/review.json"), JSON.stringify({ verdict: "approve" }));
			const badKeysSettle = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(badKeysSettle?.continue, false);
			assert.match(badKeysSettle?.entries[0].content ?? "", /missing JSON key\(s\): summary, findings/);

			// Fresh session: bash mutation of protected file is caught and flagged
			await fire(handlers, "session_start", {}, ctx);
			writeFileSync(
				join(dir, ".harness/review.json"),
				JSON.stringify({ verdict: "approve", summary: "ok", findings: [] }),
			);
			await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "b1", input: { command: "echo" } }, ctx);
			writeFileSync(join(dir, "src/app.ts"), "export const v = 2;\n");
			const bashRes = await fire(
				handlers,
				"tool_result",
				{ toolName: "bash", toolCallId: "b1", input: { command: "echo" }, content: [{ type: "text", text: "" }], isError: false },
				ctx,
			);
			assert.match(bashRes?.content[1].text ?? "", /modified protected file\(s\): src\/app\.ts/);
			const mutatedSettle = await fire(
				handlers,
				"agent_before_settle",
				{ outcome: "completed", entries: [] },
				ctx,
			);
			assert.equal(mutatedSettle?.continue, true);
			assert.match(mutatedSettle?.entries[0].content ?? "", /protected file\(s\) mutated via bash/);
		} finally {
			restoreEnv();
		}
	});
});

await test("milestone-settle injects RFC and skeptical review only for Builder sessions", async () => {
	const savedRole = process.env.HARNESS_ROLE;
	await withWorkspace(async (dir) => {
		try {
			mkdirSync(join(dir, ".harness"), { recursive: true });
			writeFileSync(join(dir, ".harness/rfc.md"), "RFC: split engine and store.\n");
			writeFileSync(join(dir, ".harness/rfc-review.md"), "Blocking: guard empty save payloads.\n");
			writePolicy(dir, {
				handoff: { path: ".harness/handoff.md" },
			});
			const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);

			// Builder session (no HARNESS_ROLE)
			delete process.env.HARNESS_ROLE;
			{
				const { pi, handlers } = createMockPi();
				milestoneSettle(pi);
				const ctx = makeContext(dir);
				await fire(handlers, "session_start", {}, ctx);
				const res = await fire(handlers, "before_agent_start", {}, ctx);
				assert.match(res?.message?.content ?? "", /\[harness pre-code review\]/);
				assert.match(res?.message?.content ?? "", /split engine and store/);
				assert.match(res?.message?.content ?? "", /guard empty save payloads/);
			}

			// Role session skips pre-code review injection
			process.env.HARNESS_ROLE = "qa";
			{
				const { pi, handlers } = createMockPi();
				milestoneSettle(pi);
				const ctx = makeContext(dir);
				await fire(handlers, "session_start", {}, ctx);
				const res = await fire(handlers, "before_agent_start", {}, ctx);
				assert.equal(
					(res?.message?.content ?? "").includes("[harness pre-code review]"),
					false,
				);
			}
		} finally {
			if (savedRole === undefined) delete process.env.HARNESS_ROLE;
			else process.env.HARNESS_ROLE = savedRole;
		}
	});
});

await test("run-with-watchdog.mjs allows active sessions past idle timeout, kills idle process groups, and enforces hard ceiling", async () => {
	await withWorkspace(async (dir) => {
		const activity = join(dir, "activity.log");
		writeFileSync(activity, "start\n");

		// 1. Active process writing periodically survives past idle=0.5s and exits 0.
		const activeRes = spawnSync(
			process.execPath,
			[
				WATCHDOG_SCRIPT,
				"--hard",
				"5",
				"--idle",
				"0.5",
				"--poll-ms",
				"60",
				"--watch",
				activity,
				"--",
				process.execPath,
				"-e",
				`const fs = require("node:fs"); let n = 0; const t = setInterval(() => { fs.appendFileSync(${JSON.stringify(activity)}, String(++n) + "\\n"); if (n >= 5) { clearInterval(t); } }, 200);`,
			],
			{ encoding: "utf8" },
		);
		assert.equal(activeRes.status, 0, activeRes.stderr);

		// 2. Idle process with no activity is killed at idle=0.4s with exit 124 (including subprocess).
		const childPidFile = join(dir, "child.pid");
		const idleRes = spawnSync(
			process.execPath,
			[
				WATCHDOG_SCRIPT,
				"--hard",
				"10",
				"--idle",
				"0.4",
				"--poll-ms",
				"60",
				"--watch",
				activity,
				"--",
				"bash",
				"-c",
				`sleep 30 & echo $! > ${JSON.stringify(childPidFile)}; wait`,
			],
			{ encoding: "utf8" },
		);
		assert.equal(idleRes.status, 124, idleRes.stderr);
		assert.match(idleRes.stderr, /idle timeout/);
		const subPid = Number(readFileSync(childPidFile, "utf8").trim());
		assert.ok(subPid > 0);
		// Treat missing process or Linux zombie ('Z') state as terminated.
		let alive = true;
		for (let attempt = 0; attempt < 15 && alive; attempt += 1) {
			try {
				process.kill(subPid, 0);
				if (existsSync(`/proc/${subPid}/stat`)) {
					const statText = readFileSync(`/proc/${subPid}/stat`, "utf8");
					if (/\)\s+Z\b/.test(statText)) {
						alive = false;
						break;
					}
				}
				await new Promise((r) => setTimeout(r, 30));
			} catch {
				alive = false;
			}
		}
		assert.equal(alive, false, "subprocess in killed group must be terminated");

		// 3. Hard ceiling kills even an actively writing process with exit 124.
		const hardRes = spawnSync(
			process.execPath,
			[
				WATCHDOG_SCRIPT,
				"--hard",
				"0.6",
				"--idle",
				"10",
				"--poll-ms",
				"60",
				"--watch",
				activity,
				"--",
				process.execPath,
				"-e",
				`const fs = require("node:fs"); setInterval(() => fs.appendFileSync(${JSON.stringify(activity)}, "tick\\n"), 100);`,
			],
			{ encoding: "utf8" },
		);
		assert.equal(hardRes.status, 124, hardRes.stderr);
		assert.match(hardRes.stderr, /hard wall-clock ceiling/);
	});
});

await test("verification-loop.ts defers check to turn_end, respects relatedTestInclude, and supports {file} command", async () => {
	const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);

	// 1. trigger: "turn_end" batches multiple edits and runs once at turn_end
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			verification: {
				command: "fake-lint",
				trigger: "turn_end",
				watch: ["src/**"],
				debounceMs: 0,
				quietWhenClean: true,
			},
		});
		const calls = [];
		const { pi, handlers } = createMockPi((_cmd, args) => {
			calls.push(args.join(" "));
			return { stdout: "src/a.ts:1 lint error\n", stderr: "", code: 1, killed: false, truncated: false };
		});
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		assert.equal(calls.length, 0);

		// Two watched edits produce zero tool_result verification runs
		const r1 = await fire(handlers, "tool_result", editResult("src/a.ts"), ctx);
		const r2 = await fire(handlers, "tool_result", editResult("src/b.ts"), ctx);
		assert.equal(r1, undefined);
		assert.equal(r2, undefined);
		assert.equal(calls.length, 0);

		// turn_end runs once and returns custom_message entry
		const turnRes = await fire(handlers, "turn_end", { type: "turn_end", turnIndex: 0, entries: [] }, ctx);
		assert.equal(calls.length, 1);
		assert.ok(turnRes?.entries?.length === 1);
		assert.equal(turnRes.entries[0].type, "custom_message");
		assert.equal(turnRes.entries[0].customType, "verification-loop");
		assert.match(turnRes.entries[0].content, /src\/a\.ts:1 lint error/);

		// Subsequent turn_end with no watched edits does not re-run
		const turnRes2 = await fire(handlers, "turn_end", { type: "turn_end", turnIndex: 1, entries: [] }, ctx);
		assert.equal(turnRes2, undefined);
		assert.equal(calls.length, 1);
	});

	// 2. relatedTestInclude filters which test files trigger relatedTestCommand
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			verification: {
				command: "fake-lint",
				trigger: "turn_end",
				watch: ["src/**"],
				relatedTestCommand: "npx vitest run {file}",
				relatedTestInclude: ["src/**/*.test.ts"],
				debounceMs: 0,
			},
			tests: {
				include: ["tests/**", "src/**/*.test.ts"],
			},
		});
		const calls = [];
		const { pi, handlers } = createMockPi((_cmd, args) => {
			calls.push(args.join(" "));
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		});
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		await new Promise((r) => setTimeout(r, 30));

		// E2E spec matches tests.include but NOT relatedTestInclude -> skipped
		await fire(handlers, "tool_result", editResult("tests/e2e/app.spec.ts"), ctx);
		assert.equal(calls.some((c) => c.includes("vitest run")), false);

		// Unit test matches relatedTestInclude -> runs targeted command
		await fire(handlers, "tool_result", editResult("src/lib/math.test.ts"), ctx);
		assert.equal(calls.some((c) => c.includes("vitest run 'src/lib/math.test.ts'")), true);
	});

	// 3. {file} in verification.command skips session_start baseline and runs per file on failure only
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			verification: {
				command: "check-file {file}",
				watch: ["src/**"],
				debounceMs: 0,
			},
		});
		const calls = [];
		const { pi, handlers } = createMockPi((_cmd, args) => {
			const joined = args.join(" ");
			calls.push(joined);
			if (joined.includes("bad.ts")) {
				return { stdout: "bad syntax\n", stderr: "", code: 1, killed: false, truncated: false };
			}
			return { stdout: "ok\n", stderr: "", code: 0, killed: false, truncated: false };
		});
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		await new Promise((r) => setTimeout(r, 30));
		assert.equal(calls.length, 0, "no baseline run when verification.command uses {file}");

		const okRes = await fire(handlers, "tool_result", editResult("src/good.ts"), ctx);
		assert.equal(okRes, undefined);
		const badRes = await fire(handlers, "tool_result", editResult("src/bad.ts"), ctx);
		assert.ok(badRes);
		assert.match(badRes.content[badRes.content.length - 1].text, /bad syntax/);
		assert.equal(calls.length, 2);
		assert.match(calls[0], /check-file 'src\/good\.ts'/);
		assert.match(calls[1], /check-file 'src\/bad\.ts'/);
	});
});

await test("subagent.ts registers run_subagent, enforces readonly/depth guards, logs index, and kills timed-out workers", async () => {
	const { default: subagentExtension } = await import(`${EXTENSIONS_DIR}subagent.ts`);
	const savedEnv = {
		HARNESS_PI_BIN: process.env.HARNESS_PI_BIN,
		HARNESS_SUBAGENT_DEPTH: process.env.HARNESS_SUBAGENT_DEPTH,
		HARNESS_SUBAGENT_MAX_MODE: process.env.HARNESS_SUBAGENT_MAX_MODE,
		BENCH_PROVIDER: process.env.BENCH_PROVIDER,
		BENCH_MODEL_ID: process.env.BENCH_MODEL_ID,
	};
	const restoreEnv = () => {
		for (const [k, v] of Object.entries(savedEnv)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};

	try {
		await withWorkspace(async (dir) => {
			const stubPath = join(dir, "stub-pi.mjs");
			writeFileSync(
				stubPath,
				`#!/usr/bin/env node
import { writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const reportPath = ${JSON.stringify(join(dir, "stub-call.json"))};
writeFileSync(reportPath, JSON.stringify({
  args,
  depth: process.env.HARNESS_SUBAGENT_DEPTH,
  role: process.env.HARNESS_ROLE,
  allowlist: process.env.HARNESS_ROLE_WRITE_ALLOWLIST,
  maxContinuations: process.env.HARNESS_ROLE_MAX_CONTINUATIONS,
}, null, 2));
if (args.some((a) => a.includes("SLEEP_FOR_TIMEOUT"))) {
  setTimeout(() => process.exit(0), 60000);
} else {
  console.log("subagent-ok: inspected requested files");
}
`,
			);
			chmodSync(stubPath, 0o755);

			process.env.HARNESS_PI_BIN = stubPath;
			delete process.env.HARNESS_SUBAGENT_DEPTH;
			delete process.env.HARNESS_SUBAGENT_MAX_MODE;
			process.env.BENCH_PROVIDER = "test-provider";
			process.env.BENCH_MODEL_ID = "test-model";

			const { pi, tools } = createMockPi();
			subagentExtension(pi);
			const tool = tools.get("run_subagent");
			assert.ok(tool, "run_subagent tool must be registered");
			const ctx = makeContext(dir);

			// 1. readonly mode happy path
			const res = await tool.execute(
				"tc-1",
				{ task: "Check screenshot", mode: "readonly", files: [".harness/review/desktop.png"] },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.match(res.content[0].text, /subagent-ok: inspected requested files/);
			const call = JSON.parse(readFileSync(join(dir, "stub-call.json"), "utf8"));
			assert.equal(call.depth, "1");
			assert.equal(call.role, "subagent-readonly");
			assert.equal(call.allowlist, "");
			assert.equal(call.maxContinuations, "0");
			assert.ok(call.args.includes("--no-mcp"));
			assert.ok(call.args.includes("--exclude-tools"));
			assert.ok(call.args.includes("edit,write"));
			assert.ok(call.args.includes("--provider") && call.args.includes("test-provider"));
			assert.ok(call.args.includes("--model") && call.args.includes("test-model"));
			assert.ok(call.args.some((a) => a.includes(".harness/subagents/subagent-001.jsonl")));
			const indexLines = readFileSync(join(dir, ".harness/subagents/index.jsonl"), "utf8")
				.trim()
				.split("\n");
			assert.equal(indexLines.length, 1);
			const idx = JSON.parse(indexLines[0]);
			assert.equal(idx.id, "subagent-001");
			assert.equal(idx.mode, "readonly");
			assert.equal(idx.exitCode, 0);

			// 2. HARNESS_SUBAGENT_MAX_MODE=readonly blocks readwrite
			process.env.HARNESS_SUBAGENT_MAX_MODE = "readonly";
			const blocked = await tool.execute(
				"tc-2",
				{ task: "Edit file", mode: "readwrite" },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.match(blocked.content[0].text, /mode='readonly'/);
			assert.equal(blocked.details.refused, "maxMode");
			delete process.env.HARNESS_SUBAGENT_MAX_MODE;

			// 3. Depth guard refuses recursion when HARNESS_SUBAGENT_DEPTH=1
			process.env.HARNESS_SUBAGENT_DEPTH = "1";
			const nested = await tool.execute(
				"tc-3",
				{ task: "Nested work" },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.match(nested.content[0].text, /nesting depth/);
			assert.equal(nested.details.refused, "depth");
			delete process.env.HARNESS_SUBAGENT_DEPTH;

			// 4. Abort kills hung worker cleanly (using AbortSignal so test stays fast)
			const ac = new AbortController();
			setTimeout(() => ac.abort(), 150);
			const aborted = await tool.execute(
				"tc-4",
				{ task: "SLEEP_FOR_TIMEOUT", mode: "readonly" },
				ac.signal,
				() => {},
				ctx,
			);
			assert.match(aborted.content[0].text, /aborted/);
			assert.equal(aborted.details.aborted, true);
		});
	} finally {
		restoreEnv();
	}
});

await test("subagent.ts reserves unique session ids for parallel run_subagent calls", async () => {
	const { default: subagentExtension } = await import(`${EXTENSIONS_DIR}subagent.ts`);
	const savedEnv = {
		HARNESS_PI_BIN: process.env.HARNESS_PI_BIN,
		HARNESS_SUBAGENT_DEPTH: process.env.HARNESS_SUBAGENT_DEPTH,
		BENCH_PROVIDER: process.env.BENCH_PROVIDER,
		BENCH_MODEL_ID: process.env.BENCH_MODEL_ID,
	};
	const restoreEnv = () => {
		for (const [k, v] of Object.entries(savedEnv)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};

	try {
		await withWorkspace(async (dir) => {
			const stubPath = join(dir, "stub-pi-parallel.mjs");
			writeFileSync(
				stubPath,
				`#!/usr/bin/env node
import { writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const sessionIndex = args.indexOf("--session");
const sessionPath = sessionIndex >= 0 ? args[sessionIndex + 1] : null;
if (sessionPath) writeFileSync(sessionPath, "", { flag: "wx" });
await new Promise((resolve) => setTimeout(resolve, 150));
const promptIndex = args.indexOf("-p");
const prompt = promptIndex >= 0 ? args[promptIndex + 1] : "";
const tag = prompt.includes("PARALLEL_BATCH_ONE")
  ? "PARALLEL_BATCH_ONE"
  : prompt.includes("PARALLEL_BATCH_TWO")
    ? "PARALLEL_BATCH_TWO"
    : "UNKNOWN";
console.log("parallel-ok: " + tag);
`,
			);
			chmodSync(stubPath, 0o755);

			process.env.HARNESS_PI_BIN = stubPath;
			delete process.env.HARNESS_SUBAGENT_DEPTH;

			const { pi, tools } = createMockPi();
			subagentExtension(pi);
			const tool = tools.get("run_subagent");
			assert.ok(tool, "run_subagent tool must be registered");
			const ctx = makeContext(dir);

			const [first, second] = await Promise.all([
				tool.execute(
					"tc-par-1",
					{ task: "PARALLEL_BATCH_ONE", mode: "readonly" },
					new AbortController().signal,
					() => {},
					ctx,
				),
				tool.execute(
					"tc-par-2",
					{ task: "PARALLEL_BATCH_TWO", mode: "readonly" },
					new AbortController().signal,
					() => {},
					ctx,
				),
			]);

			assert.match(first.content[0].text, /parallel-ok: PARALLEL_BATCH_ONE/);
			assert.match(second.content[0].text, /parallel-ok: PARALLEL_BATCH_TWO/);
			assert.equal(first.details.exitCode, 0);
			assert.equal(second.details.exitCode, 0);
			assert.notEqual(first.details.id, second.details.id);
			assert.deepEqual([first.details.id, second.details.id].sort(), ["subagent-001", "subagent-002"]);
			for (const res of [first, second]) {
				assert.equal(res.isError, undefined, "successful parallel workers must not be flagged as errors");
				assert.ok(existsSync(join(dir, res.details.session)));
			}
			const indexLines = readFileSync(join(dir, ".harness/subagents/index.jsonl"), "utf8")
				.trim()
				.split("\n")
				.map((l) => JSON.parse(l));
			assert.equal(indexLines.length, 2);
			assert.deepEqual(indexLines.map((e) => e.id).sort(), ["subagent-001", "subagent-002"]);
			assert.ok(indexLines.every((e) => e.exitCode === 0));
		});
	} finally {
		restoreEnv();
	}
});

await test("subagent.ts caps images per call, refuses oversized batches before spawning a worker, and injects the per-flow review contract", async () => {
	const { default: subagentExtension } = await import(`${EXTENSIONS_DIR}subagent.ts`);
	const savedEnv = {
		HARNESS_PI_BIN: process.env.HARNESS_PI_BIN,
		HARNESS_SUBAGENT_DEPTH: process.env.HARNESS_SUBAGENT_DEPTH,
		HARNESS_SUBAGENT_MAX_MODE: process.env.HARNESS_SUBAGENT_MAX_MODE,
		HARNESS_SUBAGENT_MAX_IMAGES: process.env.HARNESS_SUBAGENT_MAX_IMAGES,
		BENCH_PROVIDER: process.env.BENCH_PROVIDER,
		BENCH_MODEL_ID: process.env.BENCH_MODEL_ID,
	};
	const restoreEnv = () => {
		for (const [k, v] of Object.entries(savedEnv)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};

	try {
		await withWorkspace(async (dir) => {
			const stubPath = join(dir, "stub-pi.mjs");
			writeFileSync(
				stubPath,
				`#!/usr/bin/env node
import { writeFileSync } from "node:fs";
const args = process.argv.slice(2);
writeFileSync(${JSON.stringify(join(dir, "stub-call.json"))}, JSON.stringify({ args }, null, 2));
console.log("subagent-ok: batch reviewed");
`,
			);
			chmodSync(stubPath, 0o755);

			process.env.HARNESS_PI_BIN = stubPath;
			delete process.env.HARNESS_SUBAGENT_DEPTH;
			delete process.env.HARNESS_SUBAGENT_MAX_MODE;
			delete process.env.HARNESS_SUBAGENT_MAX_IMAGES;

			const { pi, tools } = createMockPi();
			subagentExtension(pi);
			const tool = tools.get("run_subagent");
			assert.ok(tool, "run_subagent tool must be registered");
			const ctx = makeContext(dir);
			const stubCallPath = join(dir, "stub-call.json");
			const promptOf = () => {
				const args = JSON.parse(readFileSync(stubCallPath, "utf8")).args;
				return args[args.indexOf("-p") + 1];
			};
			const shots = (n, ext = "png") =>
				Array.from(
					{ length: n },
					(_, i) => `.harness/qa-probe/filmstrip/flow-${String(i).padStart(2, "0")}.${ext}`,
				);

			// 1. A batch exactly at the cap is allowed and carries the review contract
			const atCap = await tool.execute(
				"tc-cap",
				{ task: "Review the landing flow", mode: "readonly", files: shots(10) },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.match(atCap.content[0].text, /subagent-ok: batch reviewed/);
			assert.equal(atCap.details?.refused, undefined, "a batch at the cap must not be refused");
			const prompt = promptOf();
			assert.match(prompt, /## Image review contract/);
			assert.match(prompt, /This batch carries 10 image\(s\) and covers one flow, screen, or viewport/);
			assert.match(prompt, /The cap is 10 per worker/);
			assert.match(prompt, /Do not open, glob, capture, or re-read any other screenshot/);

			// 2. One image over the cap is refused before any worker starts
			rmSync(stubCallPath, { force: true });
			const over = await tool.execute(
				"tc-over",
				{ task: "Review everything at once", mode: "readonly", files: shots(11) },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.equal(over.details.refused, "imageBatch");
			assert.equal(over.details.imageCount, 11);
			assert.equal(over.details.imageCap, 10);
			assert.match(over.content[0].text, /11 images, above the per-subagent cap of 10/);
			assert.match(over.content[0].text, /Split the review into independent batches of at most 10 images/);
			assert.match(over.content[0].text, /Group each batch around a single flow, screen, or viewport/);
			assert.equal(existsSync(stubCallPath), false, "a refused batch must not spawn a worker");
			const indexLines = readFileSync(join(dir, ".harness/subagents/index.jsonl"), "utf8")
				.trim()
				.split("\n");
			assert.equal(indexLines.length, 1, "only the accepted batch may be logged");

			// 3. Non-image files do not consume the image cap
			rmSync(stubCallPath, { force: true });
			const mixed = await tool.execute(
				"tc-mixed",
				{
					task: "Review with sources",
					mode: "readonly",
					files: [...shots(10), "src/lib/engine/board.ts", "docs/DESIGN-BRIEF.md", "tests/e2e/a.spec.ts"],
				},
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.equal(mixed.details?.refused, undefined, "non-image files must not consume the image cap");
			assert.match(mixed.content[0].text, /subagent-ok: batch reviewed/);

			// 4. HARNESS_SUBAGENT_MAX_IMAGES lowers the cap
			process.env.HARNESS_SUBAGENT_MAX_IMAGES = "3";
			const lowered = await tool.execute(
				"tc-lowered",
				{ task: "Review a short flow", mode: "readonly", files: shots(4) },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.equal(lowered.details.refused, "imageBatch");
			assert.equal(lowered.details.imageCap, 3);
			delete process.env.HARNESS_SUBAGENT_MAX_IMAGES;

			// 5. Upper-case extensions still count as images
			const upper = await tool.execute(
				"tc-upper",
				{ task: "Review upper-case captures", mode: "readonly", files: shots(11, "PNG") },
				new AbortController().signal,
				() => {},
				ctx,
			);
			assert.equal(upper.details.refused, "imageBatch");
			assert.equal(upper.details.imageCount, 11);
		});
	} finally {
		restoreEnv();
	}
});

await test("analyze_evidence.py records timeBreakdown and testRuns without double-counting parallel tool calls", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const workspace = join(dir, "app");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(join(workspace, "src"), { recursive: true });
		mkdirSync(sessions, { recursive: true });

		const evs = [
			{
				type: "message",
				timestamp: "2026-12-21T00:00:00.000Z",
				message: { role: "user", content: "go" },
			},
			{
				// +10s LLM -> parallel read + full verify
				type: "message",
				timestamp: "2026-12-21T00:00:10.000Z",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "c-read", name: "read", arguments: { path: "a.ts" } },
						{ type: "toolCall", id: "c-verify", name: "bash", arguments: { command: "npm run verify" } },
					],
				},
			},
			{
				// +1s read
				type: "message",
				timestamp: "2026-12-21T00:00:11.000Z",
				message: { role: "toolResult", toolCallId: "c-read", toolName: "read", content: [] },
			},
			{
				// +40s full verify
				type: "message",
				timestamp: "2026-12-21T00:00:51.000Z",
				message: { role: "toolResult", toolCallId: "c-verify", toolName: "bash", content: [] },
			},
			{
				// +5s LLM -> verify:fast
				type: "message",
				timestamp: "2026-12-21T00:00:56.000Z",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "c-fast", name: "bash", arguments: { command: "npm run verify:fast" } },
					],
				},
			},
			{
				// +12s fast verify
				type: "message",
				timestamp: "2026-12-21T00:01:08.000Z",
				message: { role: "toolResult", toolCallId: "c-fast", toolName: "bash", content: [] },
			},
			{
				// +4s LLM -> playwright
				type: "message",
				timestamp: "2026-12-21T00:01:12.000Z",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "c-e2e", name: "bash", arguments: { command: "npx playwright test foo.spec.ts" } },
					],
				},
			},
			{
				// +20s e2e
				type: "message",
				timestamp: "2026-12-21T00:01:32.000Z",
				message: { role: "toolResult", toolCallId: "c-e2e", toolName: "bash", content: [] },
			},
			{
				// +3s LLM -> vitest
				type: "message",
				timestamp: "2026-12-21T00:01:35.000Z",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "c-unit", name: "bash", arguments: { command: "npx vitest run a.test.ts" } },
					],
				},
			},
			{
				// +2s unit
				type: "message",
				timestamp: "2026-12-21T00:01:37.000Z",
				message: { role: "toolResult", toolCallId: "c-unit", toolName: "bash", content: [] },
			},
			{
				// +3s LLM -> check
				type: "message",
				timestamp: "2026-12-21T00:01:40.000Z",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "c-chk", name: "bash", arguments: { command: "npm run check" } },
					],
				},
			},
			{
				// +8s check
				type: "message",
				timestamp: "2026-12-21T00:01:48.000Z",
				message: { role: "toolResult", toolCallId: "c-chk", toolName: "bash", content: [] },
			},
			{
				// +5s LLM -> subagent
				type: "message",
				timestamp: "2026-12-21T00:01:53.000Z",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "c-sub", name: "run_subagent", arguments: { task: "check png" } },
					],
				},
			},
			{
				// +30s subagent
				type: "message",
				timestamp: "2026-12-21T00:02:23.000Z",
				message: { role: "toolResult", toolCallId: "c-sub", toolName: "run_subagent", content: [] },
			},
		];
		writeFileSync(join(sessions, "m1.jsonl"), `${evs.map((e) => JSON.stringify(e)).join("\n")}\n`);

		const res = spawnSync("python3", [analyzerScript, workspace, sessions, evalOut], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);

		const tel = JSON.parse(readFileSync(join(evalOut, "telemetry.json"), "utf8"));
		const m1 = tel.milestones.m1;
		assert.deepEqual(m1.timeBreakdown, {
			llmSeconds: 30,
			testVerifySeconds: 74,
			buildCheckSeconds: 8,
			subagentSeconds: 30,
			hookSeconds: 0,
			compactionSeconds: 0,
			otherToolSeconds: 1,
			totalTrackedSeconds: 143,
		});
		assert.deepEqual(m1.testRuns, {
			fullVerify: 1,
			fastVerify: 1,
			e2e: 1,
			unit: 1,
			subagent: 1,
		});
		assert.deepEqual(tel.totals.timeBreakdown, m1.timeBreakdown);
		assert.deepEqual(tel.totals.testRuns, m1.testRuns);
		assert.deepEqual(tel.roleTotals.build.timeBreakdown, m1.timeBreakdown);
		assert.deepEqual(tel.roleTotals.build.testRuns, m1.testRuns);
	});
});

await test("analyze_evidence.py ignores quoted regex pipes in grep/inspect commands while counting real verify calls", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const workspace = join(dir, "app");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(join(workspace, "src"), { recursive: true });
		mkdirSync(sessions, { recursive: true });

		const evs = [
			{
				type: "message",
				timestamp: "2026-12-21T00:00:00.000Z",
				message: { role: "user", content: "go" },
			},
			{
				// +2s LLM -> grep with quoted \| inside verify.sh inspection
				type: "message",
				timestamp: "2026-12-21T00:00:02.000Z",
				message: {
					role: "assistant",
					content: [
						{
							type: "toolCall",
							id: "c-grep-1",
							name: "bash",
							arguments: {
								command: 'cd /workspace && grep -rn "max-file-loc\\|ratchet" scripts/verify.sh | head',
							},
						},
					],
				},
			},
			{
				// +1s other
				type: "message",
				timestamp: "2026-12-21T00:00:03.000Z",
				message: { role: "toolResult", toolCallId: "c-grep-1", toolName: "bash", content: [] },
			},
			{
				// +2s LLM -> grep with quoted \| matching playwright/vitest
				type: "message",
				timestamp: "2026-12-21T00:00:05.000Z",
				message: {
					role: "assistant",
					content: [
						{
							type: "toolCall",
							id: "c-grep-2",
							name: "bash",
							arguments: {
								command: 'grep -n "testing-library\\|jsdom\\|playwright\\|vitest" package.json; echo ===',
							},
						},
					],
				},
			},
			{
				// +3s other
				type: "message",
				timestamp: "2026-12-21T00:00:08.000Z",
				message: { role: "toolResult", toolCallId: "c-grep-2", toolName: "bash", content: [] },
			},
			{
				// +2s LLM -> compound command with real verify after ;
				type: "message",
				timestamp: "2026-12-21T00:00:10.000Z",
				message: {
					role: "assistant",
					content: [
						{
							type: "toolCall",
							id: "c-real",
							name: "bash",
							arguments: {
								command: 'echo "starting|check"; npm run verify',
							},
						},
					],
				},
			},
			{
				// +15s full verify
				type: "message",
				timestamp: "2026-12-21T00:00:25.000Z",
				message: { role: "toolResult", toolCallId: "c-real", toolName: "bash", content: [] },
			},
		];
		writeFileSync(join(sessions, "m1-rfc.jsonl"), `${evs.map((e) => JSON.stringify(e)).join("\n")}\n`);

		const res = spawnSync("python3", [analyzerScript, workspace, sessions, evalOut], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);

		const tel = JSON.parse(readFileSync(join(evalOut, "telemetry.json"), "utf8"));
		const rfc = tel.milestones["m1-rfc"];
		assert.deepEqual(rfc.timeBreakdown, {
			llmSeconds: 6,
			testVerifySeconds: 15,
			buildCheckSeconds: 0,
			subagentSeconds: 0,
			hookSeconds: 0,
			compactionSeconds: 0,
			otherToolSeconds: 4,
			totalTrackedSeconds: 25,
		});
		assert.deepEqual(rfc.testRuns, {
			fullVerify: 1,
			fastVerify: 0,
			e2e: 0,
			unit: 0,
			subagent: 0,
		});
	});
});

await test("run-bench.sh forwards models.json secrets by reference, never in container argv", async () => {
	const script = readFileSync(join(SCRIPTS_DIR, "run-bench.sh"), "utf8");
	// The models.json ${VAR} forwarder must pass a valueless `-e NAME` so the runtime
	// resolves the value from the caller's environment. Embedding the value puts the
	// secret in argv, where any local user can read it from `ps` or /proc/<pid>/cmdline
	// for the whole life of every milestone container.
	assert.match(
		script,
		/ENV_PASS_ARGS\+=\(-e "\$\{varname\}"\)/,
		"run-bench.sh must forward models.json env vars by reference (-e NAME)",
	);
	assert.doesNotMatch(
		script,
		/-e "\$\{[A-Za-z_][A-Za-z0-9_]*\}=\$\{![A-Za-z_][A-Za-z0-9_]*\}"/,
		"run-bench.sh must not embed a secret value in the container argv",
	);
	// The unauthenticated-local-server placeholder is a literal, not a secret, so it
	// may keep an explicit value. Web-search/DeepSeek integration is removed.
	assert.match(script, /ENV_PASS_ARGS\+=\(-e "MODEL_API_KEY=local"\)/);
	assert.doesNotMatch(script, /DEEPSEEK_API_KEY|WEB_SEARCH_ENV_ARGS/);
	const runMilestone = readFileSync(join(SCRIPTS_DIR, "run-milestone.sh"), "utf8");
	assert.doesNotMatch(runMilestone, /DEEPSEEK_API_KEY|web-search\.ts/);
	assert.equal(existsSync(join(SCRIPTS_DIR, "../pi-config/extensions/web-search.ts")), false);
});

await test("bash-guard enforces default/max timeouts and appends timeout recovery hint", async () => {
	const { default: bashGuard } = await import(`${EXTENSIONS_DIR}bash-guard.ts`);

	// Default behavior without harness-policy.json (active for read-only roles too).
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		bashGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const missing = { command: "echo hi" };
		await fire(handlers, "tool_call", { toolName: "bash", input: missing }, ctx);
		assert.equal(missing.timeout, 600);

		const zero = { command: "echo hi", timeout: 0 };
		await fire(handlers, "tool_call", { toolName: "bash", input: zero }, ctx);
		assert.equal(zero.timeout, 600);

		const negative = { command: "echo hi", timeout: -5 };
		await fire(handlers, "tool_call", { toolName: "bash", input: negative }, ctx);
		assert.equal(negative.timeout, 600);

		const valid = { command: "echo hi", timeout: 120 };
		await fire(handlers, "tool_call", { toolName: "bash", input: valid }, ctx);
		assert.equal(valid.timeout, 120);

		const excessive = { command: "echo hi", timeout: 5000 };
		await fire(handlers, "tool_call", { toolName: "bash", input: excessive }, ctx);
		assert.equal(excessive.timeout, 1200);

		// Timeout error appends recovery hint; non-timeout error stays untouched.
		const timeoutRes = await fire(
			handlers,
			"tool_result",
			{
				toolName: "bash",
				isError: true,
				content: [{ type: "text", text: "Command timed out after 600 seconds" }],
			},
			ctx,
		);
		assert.ok(timeoutRes);
		const joined = timeoutRes.content.map((c) => c.text).join("\n");
		assert.match(joined, /\[harness shell\] Command timed out\./);
		assert.match(joined, /detached: true/);

		const normalErr = await fire(
			handlers,
			"tool_result",
			{
				toolName: "bash",
				isError: true,
				content: [{ type: "text", text: "exit code 1" }],
			},
			ctx,
		);
		assert.equal(normalErr, undefined);
	});

	// Policy override values and explicit disable.
	await withWorkspace(async (dir) => {
		writePolicy(dir, { shell: { defaultTimeoutSeconds: 90, maxTimeoutSeconds: 180 } });
		const { pi, handlers } = createMockPi();
		bashGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const missing = { command: "echo hi" };
		await fire(handlers, "tool_call", { toolName: "bash", input: missing }, ctx);
		assert.equal(missing.timeout, 90);

		const tooBig = { command: "echo hi", timeout: 999 };
		await fire(handlers, "tool_call", { toolName: "bash", input: tooBig }, ctx);
		assert.equal(tooBig.timeout, 180);
	});

	await withWorkspace(async (dir) => {
		writePolicy(dir, { shell: { enabled: false } });
		const { pi, handlers } = createMockPi();
		bashGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const missing = { command: "echo hi" };
		await fire(handlers, "tool_call", { toolName: "bash", input: missing }, ctx);
		assert.equal(missing.timeout, undefined);

		const timeoutRes = await fire(
			handlers,
			"tool_result",
			{
				toolName: "bash",
				isError: true,
				content: [{ type: "text", text: "Command timed out after 600 seconds" }],
			},
			ctx,
		);
		assert.equal(timeoutRes, undefined);
	});
});

await test("run-bench.sh documents --reset-dirty and requires --eval-only", async () => {
	const help = spawnSync("bash", [join(SCRIPTS_DIR, "run-bench.sh"), "--help"], {
		encoding: "utf8",
	});
	assert.equal(help.status, 0, help.stderr);
	assert.match(help.stdout, /--reset-dirty/);

	const bad = spawnSync(
		"bash",
		[join(SCRIPTS_DIR, "run-bench.sh"), "--run-dir", "/tmp/unused", "--reset-dirty"],
		{ encoding: "utf8" },
	);
	assert.equal(bad.status, 2);
	assert.match(bad.stderr, /--reset-dirty requires --eval-only/);
});

await test("probe-runtime-ux parses flows, aggregates flow audits and collapsedCanvas, and formats summary", async () => {
	const { formatProbeSummaryMd, parseProbeFlows, summarizeProbeReport } = await import(
		RUNTIME_PROBE_SCRIPT
	);

	const flows = parseProbeFlows([
		{
			name: "active-board",
			steps: [
				{ clickText: "\\bstart\\b", excludeText: "\\bhelp\\b", audit: true },
				{ clickSelector: "[data-testid='roll']", audit: false },
				{}, // ignored invalid step
			],
		},
		{ name: "", steps: [{ clickText: "x" }] }, // ignored invalid flow
	]);
	assert.equal(flows.length, 1);
	assert.equal(flows[0].name, "active-board");
	assert.equal(flows[0].steps.length, 2);
	assert.equal(flows[0].steps[0].excludeText, "\\bhelp\\b");
	assert.equal(flows[0].steps[1].audit, false);

	const report = {
		minTouchTargetPx: 44,
		pageErrors: [],
		consoleErrors: [],
		viewports: {
			desktop: {
				width: 1440,
				height: 900,
				touch: false,
				initialAudit: { horizontalOverflow: false, canvasHealth: [] },
				steps: [],
				flows: [
					{
						name: "active-board",
						steps: [
							{
								step: 1,
								label: "START MISSION",
								clickBlocked: null,
								audit: {
									horizontalOverflow: true,
									canvasHealth: [
										{
											rectW: 300,
											rectH: 150,
											parentW: 900,
											parentH: 700,
											isCollapsed: true,
											isBlank: false,
										},
									],
								},
							},
						],
					},
				],
				reload: { ok: true, audit: { horizontalOverflow: false } },
				filmstrip: [],
			},
		},
	};

	const summary = summarizeProbeReport(report);
	assert.equal(summary.counts.horizontalOverflowCount, 1);
	assert.equal(summary.counts.collapsedCanvasCount, 1);
	assert.equal(summary.hardFailures, 1);
	assert.equal(summary.advisories, 1);
	assert.equal(summary.perViewport.desktop.maxCollapsedCanvases, 1);

	const md = formatProbeSummaryMd({ ...report, summary });
	assert.match(md, /collapsedCanvas=1/);
	assert.match(md, /flow "active-board" collapsed canvas \(300x150px in 900x700px\)/);
});

await test("milestone-settle injects open-blockers.json on Builder entry and skips during remediation", async () => {
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);

	await withWorkspace(async (dir) => {
		writePolicy(dir, { handoff: { path: ".harness/handoff.md" } });
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(
			join(dir, ".harness/open-blockers.json"),
			JSON.stringify({
				milestone: "m4",
				items: [
					{
						milestone: "m4",
						source: "code-review",
						id: "REV-1",
						location: "src/app.ts:10",
						description: "Enter bypasses dialog",
					},
				],
			}),
		);

		const prevRole = process.env.HARNESS_ROLE;
		const prevRem = process.env.HARNESS_REMEDIATION;
		delete process.env.HARNESS_ROLE;
		delete process.env.HARNESS_REMEDIATION;
		try {
			const { pi, handlers } = createMockPi();
			milestoneSettle(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);
			const entry = await fire(handlers, "before_agent_start", {}, ctx);
			assert.ok(entry?.message?.content);
			assert.match(entry.message.content, /\[harness open blockers\]/);
			assert.match(entry.message.content, /REV-1/);
			assert.match(entry.message.content, /Enter bypasses dialog/);

			// Remediation brief present -> skip carried-over open blockers injection.
			writeFileSync(join(dir, ".harness/remediation-brief.md"), "# Remediation Brief\n");
			const rem = createMockPi();
			milestoneSettle(rem.pi);
			await fire(rem.handlers, "session_start", {}, ctx);
			const remEntry = await fire(rem.handlers, "before_agent_start", {}, ctx);
			assert.doesNotMatch(remEntry?.message?.content ?? "", /\[harness open blockers\]/);

			// Empty items -> skip injection.
			rmSync(join(dir, ".harness/remediation-brief.md"));
			writeFileSync(
				join(dir, ".harness/open-blockers.json"),
				JSON.stringify({ milestone: "m4", items: [] }),
			);
			const empty = createMockPi();
			milestoneSettle(empty.pi);
			await fire(empty.handlers, "session_start", {}, ctx);
			const emptyEntry = await fire(empty.handlers, "before_agent_start", {}, ctx);
			assert.doesNotMatch(emptyEntry?.message?.content ?? "", /\[harness open blockers\]/);
		} finally {
			if (prevRole !== undefined) process.env.HARNESS_ROLE = prevRole;
			if (prevRem !== undefined) process.env.HARNESS_REMEDIATION = prevRem;
		}
	});
});

await test("analyze_evidence.py ignores browser global words inside string literals while catching real leaks", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const workspace = join(dir, "app");
		const engineDir = join(workspace, "src/lib/engine");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(engineDir, { recursive: true });
		mkdirSync(sessions, { recursive: true });

		writeFileSync(
			join(engineDir, "clean.ts"),
			'export const msg = "A stable fold-space window opens overhead.";\n// document.body comment\n',
		);
		writeFileSync(
			join(engineDir, "leaky.ts"),
			'import { onMount } from "svelte";\nexport const href = () => window.location.href;\nvoid onMount;\n',
		);

		const res = spawnSync("python3", [analyzerScript, workspace, sessions, evalOut], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);
		const metrics = JSON.parse(readFileSync(join(evalOut, "code-metrics.json"), "utf8"));
		assert.equal(metrics.engineLeaks.length, 2);
		assert.deepEqual(
			metrics.engineLeaks.map((l) => [l.file, l.kind]),
			[
				["src/lib/engine/leaky.ts", "svelte import in engine"],
				["src/lib/engine/leaky.ts", "browser global in engine"],
			],
		);
	});
});

await test("capture_screenshots.mjs excludes help buttons and prefers start/launch CTAs", async () => {
	const { selectEntryButtonCandidate } = await import(join(SCRIPTS_DIR, "capture_screenshots.mjs"));
	assert.deepEqual(
		selectEntryButtonCandidate(["How to Play", "Mute", "START MISSION"]),
		{ index: 2, label: "START MISSION" },
	);
	assert.deepEqual(
		selectEntryButtonCandidate(["Help & Rules", "Play Game"]),
		{ index: 1, label: "Play Game" },
	);
	assert.equal(selectEntryButtonCandidate(["How to Play", "Help", "Rules"]), null);
	assert.deepEqual(
		selectEntryButtonCandidate(["Play Demo", "Launch App"], {
			entryButtonPattern: "\\blaunch\\b",
		}),
		{ index: 1, label: "Launch App" },
	);
});

await test("boundary-guard nudges on repeated verifyCommand without commit and resets on new commit", async () => {
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);

	await withWorkspace(async (dir) => {
		execFileSync("git", ["init", "-q"], { cwd: dir });
		execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
		execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
		execFileSync("git", ["config", "commit.gpgsign", "false"], { cwd: dir });
		writeFileSync(join(dir, "a.txt"), "1\n");
		execFileSync("git", ["add", "a.txt"], { cwd: dir });
		execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });
		writePolicy(dir, {
			boundary: {
				sourceGlobs: ["src/**"],
				verifyCommand: "npm run verify",
				maxVerifyWithoutCommit: 3,
			},
		});

		const { pi, handlers } = createMockPi();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const runVerify = () =>
			fire(
				handlers,
				"tool_result",
				{
					toolName: "bash",
					toolCallId: "v",
					input: { command: "npm run verify" },
					content: [{ type: "text", text: "ok" }],
				},
				ctx,
			);

		assert.equal(await runVerify(), undefined);
		assert.equal(await runVerify(), undefined);
		const third = await runVerify();
		assert.ok(third);
		assert.match(third.content.map((c) => c.text).join("\n"), /3 times without a commit/);

		// New commit resets the counter.
		writeFileSync(join(dir, "a.txt"), "2\n");
		execFileSync("git", ["add", "a.txt"], { cwd: dir });
		execFileSync("git", ["commit", "-q", "-m", "second"], { cwd: dir });
		assert.equal(await runVerify(), undefined);
		assert.equal(await runVerify(), undefined);
		const thirdAfter = await runVerify();
		assert.ok(thirdAfter);
		assert.match(thirdAfter.content.map((c) => c.text).join("\n"), /3 times without a commit/);
	});

	// maxVerifyWithoutCommit: 0 disables the nudge.
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			boundary: {
				sourceGlobs: ["src/**"],
				verifyCommand: "npm run verify",
				maxVerifyWithoutCommit: 0,
			},
		});
		const { pi, handlers } = createMockPi();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		for (let i = 0; i < 4; i += 1) {
			const res = await fire(
				handlers,
				"tool_result",
				{
					toolName: "bash",
					toolCallId: `d-${i}`,
					input: { command: "npm run verify" },
					content: [{ type: "text", text: "ok" }],
				},
				ctx,
			);
			assert.equal(res, undefined);
		}
	});
});

await test("loop-guard nudges after 3 consecutive unknown-tool errors and resets on success", async () => {
	const { default: loopGuard } = await import(`${EXTENSIONS_DIR}loop-guard.ts`);

	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		loopGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const badCall = (name) =>
			fire(
				handlers,
				"tool_result",
				{
					toolName: name,
					isError: true,
					content: [{ type: "text", text: `Tool ${name} not found` }],
				},
				ctx,
			);

		assert.equal(await badCall("bash.bash"), undefined);
		assert.equal(await badCall("bash.bash"), undefined);
		const third = await badCall("read.read");
		assert.ok(third);
		const txt = third.content.map((c) => c.text).join("\n");
		assert.match(txt, /3 consecutive unknown-tool error\(s\)/);
		assert.match(txt, /read\.read/);

		// Valid tool result resets counter.
		await fire(
			handlers,
			"tool_result",
			{ toolName: "bash", isError: false, content: [{ type: "text", text: "ok" }] },
			ctx,
		);
		assert.equal(await badCall("bash.bash"), undefined);
		assert.equal(await badCall("bash.bash"), undefined);
	});
});

await test("check-ratchet and milestone-settle enforce hardMax/hardMin bounds", async () => {
	const { computeNextBaselineValue, evaluateMetric } = await import(RATCHET_SCRIPT);

	// hardMax overrides both an inflated baseline and softFloor.
	const lteMetric = { id: "max-file-loc", direction: "lte", softFloor: 700, hardMax: 600 };
	const lteEval = evaluateMetric({ metric: lteMetric, current: 650, baselineValue: 815 });
	assert.equal(lteEval.allowed, 600);
	assert.equal(lteEval.ok, false);
	assert.equal(computeNextBaselineValue({ metric: lteMetric, current: 750, priorValue: 815 }), 600);

	// hardMin overrides a low baseline for gte metrics.
	const gteMetric = { id: "cov", direction: "gte", softFloor: 50, hardMin: 70 };
	const gteEval = evaluateMetric({ metric: gteMetric, current: 65, baselineValue: 40 });
	assert.equal(gteEval.allowed, 70);
	assert.equal(gteEval.ok, false);
	assert.equal(computeNextBaselineValue({ metric: gteMetric, current: 60, priorValue: 40 }), 70);

	// milestone-settle injects the hardMax-clamped ceiling.
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			ratchet: {
				baselinePath: ".harness/ratchet-baseline.json",
				metrics: [{ id: "max-file-loc", kind: "max-file-lines", softFloor: 450, hardMax: 600 }],
			},
		});
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(
			join(dir, ".harness/ratchet-baseline.json"),
			JSON.stringify({ metrics: { "max-file-loc": 815 } }),
		);
		const { pi, handlers } = createMockPi();
		milestoneSettle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		const entry = await fire(handlers, "before_agent_start", {}, ctx);
		assert.match(entry?.message?.content ?? "", /- max-file-loc <= 600/);
	});
});

await test("analyze_evidence.py counts and aggregates boundaryFlags across sessions", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const workspace = join(dir, "app");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(workspace, { recursive: true });
		mkdirSync(sessions, { recursive: true });

		const s1 = [
			{
				type: "message",
				timestamp: "2026-12-26T00:00:01.000Z",
				message: {
					role: "toolResult",
					toolName: "bash",
					content: [
						{
							type: "text",
							text:
								"[harness boundary] this shell command mutated source file(s) directly (src/a.ts).\n" +
								"[harness boundary] raw toolchain run detected (`tsc`). Run check.",
						},
					],
				},
			},
		];
		const s2 = [
			{
				type: "message",
				timestamp: "2026-12-26T00:01:01.000Z",
				message: {
					role: "toolResult",
					toolName: "bash",
					content: [
						{
							type: "text",
							text:
								"[harness boundary] `npm run verify` was piped without `set -o pipefail`.\n" +
								"[harness boundary] `npm run verify` has been run 3 times without a commit.",
						},
					],
				},
			},
		];
		writeFileSync(join(sessions, "m1.jsonl"), `${s1.map((e) => JSON.stringify(e)).join("\n")}\n`);
		writeFileSync(join(sessions, "m2.jsonl"), `${s2.map((e) => JSON.stringify(e)).join("\n")}\n`);

		const res = spawnSync("python3", [analyzerScript, workspace, sessions, evalOut], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);
		const tel = JSON.parse(readFileSync(join(evalOut, "telemetry.json"), "utf8"));
		assert.deepEqual(tel.milestones.m1.boundaryFlags, {
			total: 2,
			sourceMutation: 1,
			rawToolchain: 1,
			maskedPipe: 0,
			verifyChurn: 0,
		});
		assert.deepEqual(tel.totals.boundaryFlags, {
			total: 4,
			sourceMutation: 1,
			rawToolchain: 1,
			maskedPipe: 1,
			verifyChurn: 1,
		});
	});
});

// ---------------------------------------------------------------------------
// lsp.ts — 5-tool stdio JSON-RPC LSP client
// ---------------------------------------------------------------------------

await test("lsp.ts speaks JSON-RPC over stdio for all 5 tools, syncs edits, answers server requests, and shuts down cleanly", async () => {
	const lspMod = await import(`${EXTENSIONS_DIR}lsp.ts`);
	await withWorkspace(async (dir) => {
		const mockServerPath = join(dir, "mock-lsp.mjs");
		const logPath = join(dir, "lsp-log.jsonl");
		const pidPath = join(dir, "lsp.pid");
		const srcFile = join(dir, "sample.ts");
		writeFileSync(srcFile, "export const answer = 42;\n");
		writeFileSync(
			mockServerPath,
			`import { appendFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const logPath = process.argv[2];
const pidPath = process.argv[3];
writeFileSync(pidPath, String(process.pid));

function send(obj) {
	const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...obj }), "utf8");
	const header = Buffer.from("Content-Length: " + body.length + "\\r\\n\\r\\n", "ascii");
	process.stdout.write(Buffer.concat([header, body]));
}

function log(entry) {
	appendFileSync(logPath, JSON.stringify(entry) + "\\n");
}

let buf = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
	buf = Buffer.concat([buf, chunk]);
	while (true) {
		const end = buf.indexOf("\\r\\n\\r\\n");
		if (end === -1) return;
		const hdr = buf.subarray(0, end).toString("ascii");
		const m = /Content-Length:\\s*(\\d+)/i.exec(hdr);
		if (!m) { buf = buf.subarray(end + 4); continue; }
		const len = Number.parseInt(m[1], 10);
		if (buf.length < end + 4 + len) return;
		const raw = buf.subarray(end + 4, end + 4 + len).toString("utf8");
		buf = buf.subarray(end + 4 + len);
		const msg = JSON.parse(raw);
		log({ method: msg.method ?? "response", id: msg.id ?? null, params: msg.params ?? null, result: msg.result ?? null });
		if (msg.method === "initialize") {
			send({ id: msg.id, result: { capabilities: { hoverProvider: true, definitionProvider: true, referencesProvider: true, documentSymbolProvider: true } } });
			// Test server-to-client request handling
			send({ id: 9001, method: "workspace/configuration", params: { items: [{ section: "typescript" }, { section: "svelte" }] } });
		} else if (msg.method === "textDocument/didOpen" || msg.method === "textDocument/didChange") {
			const uri = msg.params.textDocument.uri;
			const text = msg.method === "textDocument/didOpen" ? msg.params.textDocument.text : msg.params.contentChanges[0].text;
			const diags = text.includes("BAD")
				? [{ range: { start: { line: 0, character: 2 }, end: { line: 0, character: 5 } }, severity: 1, code: "TS9999", source: "mock", message: "Found BAD token" }]
				: [];
			send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: diags } });
		} else if (msg.method === "textDocument/hover") {
			const pos = msg.params.position;
			send({ id: msg.id, result: { contents: { kind: "markdown", value: "pos=" + pos.line + ":" + pos.character + " const answer: 42" } } });
		} else if (msg.method === "textDocument/definition") {
			const pos = msg.params.position;
			send({ id: msg.id, result: [{ uri: msg.params.textDocument.uri, range: { start: { line: pos.line, character: pos.character }, end: { line: pos.line, character: pos.character + 6 } } }] });
		} else if (msg.method === "textDocument/references") {
			send({ id: msg.id, result: [{ uri: msg.params.textDocument.uri, range: { start: { line: 0, character: 13 }, end: { line: 0, character: 19 } } }] });
		} else if (msg.method === "textDocument/documentSymbol") {
			send({ id: msg.id, result: [{ name: "answer", kind: 14, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 24 } }, selectionRange: { start: { line: 0, character: 13 }, end: { line: 0, character: 19 } } }] });
		} else if (msg.method === "shutdown") {
			send({ id: msg.id, result: null });
		} else if (msg.method === "exit") {
			process.exit(0);
		}
	}
});
`,
		);
		writePolicy(dir, {
			lsp: {
				timeoutSeconds: 10,
				maxItems: 20,
				maxChars: 4000,
				diagnosticsWaitMs: 1000,
				servers: [
					{ id: "mock", extensions: [".ts"], command: process.execPath, args: [mockServerPath, logPath, pidPath] },
				],
			},
		});

		const prevEnv = process.env.HARNESS_LSP_TOOLS;
		delete process.env.HARNESS_LSP_TOOLS;
		const { pi, handlers, tools } = createMockPi();
		lspMod.default(pi);
		if (prevEnv !== undefined) process.env.HARNESS_LSP_TOOLS = prevEnv;

		assert.deepEqual(
			[...tools.keys()].sort(),
			["lsp_definition", "lsp_diagnostics", "lsp_hover", "lsp_references", "lsp_symbols"],
		);

		const ctx = makeContext(dir);
		const hoverRes = await tools.get("lsp_hover").execute("c1", { file: "sample.ts", line: 1, col: 14 }, ctx.signal, undefined, ctx);
		assert.match(hoverRes.content[0].text, /pos=0:13 const answer: 42/);

		const defRes = await tools.get("lsp_definition").execute("c2", { file: "sample.ts", line: 1, col: 14 }, ctx.signal, undefined, ctx);
		assert.equal(defRes.content[0].text, "sample.ts:1:14");

		const refRes = await tools.get("lsp_references").execute("c3", { file: "sample.ts", line: 1, col: 14 }, ctx.signal, undefined, ctx);
		assert.equal(refRes.content[0].text, "sample.ts:1:14");

		const symRes = await tools.get("lsp_symbols").execute("c4", { file: "sample.ts" }, ctx.signal, undefined, ctx);
		assert.match(symRes.content[0].text, /Constant answer \(L1\)/);

		// Clean diagnostics before edit
		const cleanDiag = await tools.get("lsp_diagnostics").execute("c5", { file: "sample.ts" }, ctx.signal, undefined, ctx);
		assert.match(cleanDiag.content[0].text, /0 diagnostics/);

		// Edit file -> triggers didChange -> receives new diagnostic
		writeFileSync(srcFile, "// BAD\nexport const answer = 42;\n");
		const badDiag = await tools.get("lsp_diagnostics").execute("c6", { file: "sample.ts" }, ctx.signal, undefined, ctx);
		assert.match(badDiag.content[0].text, /sample\.ts:1:3 error \(TS9999\): \[mock\] Found BAD token/);

		// Check server received workspace/configuration response and didChange
		const logEntries = readFileSync(logPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
		const cfgReply = logEntries.find((e) => e.method === "response" && e.id === 9001);
		assert.ok(cfgReply, "expected server-to-client workspace/configuration reply");
		assert.deepEqual(cfgReply.result, [{}, {}]);
		assert.ok(logEntries.some((e) => e.method === "textDocument/didChange"), "expected didChange after file edit");

		const serverPid = Number.parseInt(readFileSync(pidPath, "utf8"), 10);
		await fire(handlers, "session_shutdown", {}, ctx);
		// Ensure child exited
		let alive = true;
		try {
			process.kill(serverPid, 0);
		} catch {
			alive = false;
		}
		assert.equal(alive, false, "LSP server process should exit on session_shutdown");
	});
});

await test("lsp.ts respects HARNESS_LSP_TOOLS filtering and handles missing server binary gracefully", async () => {
	const lspMod = await import(`${EXTENSIONS_DIR}lsp.ts`);
	await withWorkspace(async (dir) => {
		writeFileSync(join(dir, "a.ts"), "export const x = 1;\n");
		writePolicy(dir, {
			lsp: {
				servers: [{ id: "missing", extensions: [".ts"], command: "nonexistent-lsp-binary-xyz" }],
			},
		});

		const prev = process.env.HARNESS_LSP_TOOLS;
		try {
			process.env.HARNESS_LSP_TOOLS = "lsp_hover,lsp_symbols";
			const sub = createMockPi();
			lspMod.default(sub.pi);
			assert.deepEqual([...sub.tools.keys()].sort(), ["lsp_hover", "lsp_symbols"]);

			const res = await sub.tools.get("lsp_hover").execute("c1", { file: "a.ts", line: 1, col: 1 }, makeContext(dir).signal, undefined, makeContext(dir));
			assert.match(res.content[0].text, /failed to start LSP server 'missing'/);

			process.env.HARNESS_LSP_TOOLS = "none";
			const none = createMockPi();
			lspMod.default(none.pi);
			assert.equal(none.tools.size, 0);
		} finally {
			if (prev === undefined) delete process.env.HARNESS_LSP_TOOLS;
			else process.env.HARNESS_LSP_TOOLS = prev;
		}
	});
});

// ---------------------------------------------------------------------------
// starter/eslint.config.js + ts-escapes ratchet
// ---------------------------------------------------------------------------

await test("starter eslint.config.js flags non-exhaustive switch, keyless each, and engine imports; ratchet flags eslint-disable", async () => {
	const starterDir = join(SCRIPTS_DIR, "../starter");
	const eslintBin = join(starterDir, "node_modules/.bin/eslint");
	assert.ok(existsSync(eslintBin), "starter eslint binary must be installed");

	const tsProbe = join(starterDir, "src/lib/engine/__eslint_probe__.ts");
	const svelteProbe = join(starterDir, "src/routes/__eslint_probe__.svelte");
	const svelteTsOkProbe = join(starterDir, "src/lib/__eslint_probe_ok__.svelte.ts");
	const svelteTsBadProbe = join(starterDir, "src/lib/__eslint_probe_bad__.svelte.ts");
	try {
		writeFileSync(
			tsProbe,
			[
				'import { onMount } from "svelte";',
				'export type Action = { kind: "a" } | { kind: "b" };',
				"export function handle(action: Action): number {",
				"\tswitch (action.kind) {",
				'\t\tcase "a": return 1;',
				"\t}",
				"}",
				"export { onMount };",
				"",
			].join("\n"),
		);
		writeFileSync(
			svelteProbe,
			[
				'<script lang="ts">',
				"\tlet { items = [] }: { items?: string[] } = $props();",
				"</script>",
				"{#each items as item}",
				"\t<p>{item}</p>",
				"{/each}",
				"",
			].join("\n"),
		);
		writeFileSync(
			svelteTsOkProbe,
			[
				'import type { Snippet } from "svelte";',
				'export type State = { kind: "idle" } | { kind: "ready"; count: number };',
				"export class CounterStore {",
				"\tcount = $state(0);",
				"\tdoubled = $derived(this.count * 2);",
				"\tslot: Snippet | null = null;",
				"\tdescribe(state: State): string {",
				"\t\tswitch (state.kind) {",
				'\t\t\tcase "idle": return "idle";',
				'\t\t\tcase "ready": return String(state.count);',
				"\t\t}",
				"\t}",
				"}",
				"",
			].join("\n"),
		);
		writeFileSync(
			svelteTsBadProbe,
			[
				'export type Action = { kind: "a" } | { kind: "b" };',
				"export class BadStore {",
				"\titems = $state(new Map<string, number>());",
				"\thandle(action: Action): number {",
				"\t\tswitch (action.kind) {",
				'\t\t\tcase "a": return 1;',
				"\t\t}",
				"\t}",
				"}",
				"",
			].join("\n"),
		);

		const tsRes = spawnSync(eslintBin, ["--no-color", "-f", "json", tsProbe], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(tsRes.status, 0, "eslint should fail on engine probe");
		const tsJson = JSON.parse(tsRes.stdout);
		const tsRules = new Set(tsJson[0].messages.map((m) => m.ruleId));
		assert.ok(tsRules.has("@typescript-eslint/switch-exhaustiveness-check"), `expected switch-exhaustiveness-check, got ${[...tsRules]}`);
		assert.ok(tsRules.has("no-restricted-imports"), `expected no-restricted-imports, got ${[...tsRules]}`);

		const svelteRes = spawnSync(eslintBin, ["--no-color", "-f", "json", svelteProbe], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(svelteRes.status, 0, "eslint should fail on svelte probe");
		const svelteJson = JSON.parse(svelteRes.stdout);
		const svelteRules = new Set(svelteJson[0].messages.map((m) => m.ruleId));
		assert.ok(svelteRules.has("svelte/require-each-key"), `expected svelte/require-each-key, got ${[...svelteRules]}`);

		const svelteTsOkRes = spawnSync(eslintBin, ["--no-color", "-f", "json", svelteTsOkProbe], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.equal(svelteTsOkRes.status, 0, `expected valid .svelte.ts to pass eslint, got ${svelteTsOkRes.stdout} ${svelteTsOkRes.stderr}`);

		const svelteTsBadRes = spawnSync(eslintBin, ["--no-color", "-f", "json", svelteTsBadProbe], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(svelteTsBadRes.status, 0, "eslint should fail on invalid .svelte.ts probe");
		const svelteTsBadJson = JSON.parse(svelteTsBadRes.stdout);
		const svelteTsBadRules = new Set(svelteTsBadJson[0].messages.map((m) => m.ruleId));
		assert.ok(svelteTsBadRules.has("svelte/prefer-svelte-reactivity"), `expected svelte/prefer-svelte-reactivity, got ${[...svelteTsBadRules]}`);
		assert.ok(svelteTsBadRules.has("@typescript-eslint/switch-exhaustiveness-check"), `expected switch-exhaustiveness-check, got ${[...svelteTsBadRules]}`);
	} finally {
		rmSync(tsProbe, { force: true });
		rmSync(svelteProbe, { force: true });
		rmSync(svelteTsOkProbe, { force: true });
		rmSync(svelteTsBadProbe, { force: true });
	}

	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/a.ts"), "// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const x = 1;\n");
		const starterPolicy = JSON.parse(readFileSync(join(starterDir, "harness-policy.json"), "utf8"));
		const tsEscapesMetric = starterPolicy.ratchet.metrics.find((m) => m.id === "ts-escapes");
		writePolicy(dir, { ratchet: { metrics: [tsEscapesMetric] } });
		const res = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], { encoding: "utf8" });
		assert.notEqual(res.status, 0, "check-ratchet should fail on eslint-disable");
		assert.match(res.stdout + res.stderr, /ts-escapes/);
	});
});

// ---------------------------------------------------------------------------
// Distilled stack skills
// ---------------------------------------------------------------------------

await test("distilled engineering and svelte5-shadcn skills are compact, pinned, and wired into run-milestone.sh", async () => {
	const engSkill = join(SCRIPTS_DIR, "../pi-config/skills/engineering/SKILL.md");
	const svelteSkill = join(SCRIPTS_DIR, "../starter/.pi/skills/svelte5-shadcn/SKILL.md");
	for (const skillPath of [engSkill, svelteSkill]) {
		assert.ok(existsSync(skillPath), `missing skill: ${skillPath}`);
		const text = readFileSync(skillPath, "utf8");
		const lines = text.trimEnd().split("\n");
		assert.ok(lines.length <= 35, `${skillPath} should stay compact (<= 35 lines, got ${lines.length})`);
		assert.match(text, /^---\nname:\s*\S+\ndescription:\s*.+\n---/s, `${skillPath} missing frontmatter`);
	}
	assert.match(
		readFileSync(svelteSkill, "utf8"),
		/will\/docs\.wiki@b2810de/,
		`${svelteSkill} missing docs.wiki provenance pin`,
	);
	assert.equal(
		existsSync(join(SCRIPTS_DIR, "../pi-config/skills/typescript-craft/SKILL.md")),
		false,
		"typescript-craft skill should be retired in favor of deterministic ESLint/tsconfig rules",
	);
	assert.equal(
		existsSync(join(SCRIPTS_DIR, "../pi-config/skills/impeccable/SKILL.md")),
		false,
		"impeccable skill should be retired in favor of deterministic runtime UX/a11y probes",
	);
	const runMilestone = readFileSync(join(SCRIPTS_DIR, "run-milestone.sh"), "utf8");
	assert.match(runMilestone, /(\$\{?WORKSPACE_DIR\}?|\/workspace)\/\.pi\/skills/, "run-milestone.sh should pass /workspace/.pi/skills when present");
});

// ---------------------------------------------------------------------------
// role-guard.ts — strict nested schemas (VCRAFT-ROLE-001) & command blocking
// ---------------------------------------------------------------------------

await test("role-guard validates code-review-v1 and qa-v1 strict schemas, head_sha, verdict consistency, inconclusive, and forbidden commands", async () => {
	const { default: roleGuard } = await import(`${EXTENSIONS_DIR}role-guard.ts`);
	const saved = {
		HARNESS_ROLE: process.env.HARNESS_ROLE,
		HARNESS_ROLE_WRITE_ALLOWLIST: process.env.HARNESS_ROLE_WRITE_ALLOWLIST,
		HARNESS_ROLE_REQUIRED_ARTIFACT: process.env.HARNESS_ROLE_REQUIRED_ARTIFACT,
		HARNESS_ROLE_ARTIFACT_SCHEMA: process.env.HARNESS_ROLE_ARTIFACT_SCHEMA,
		HARNESS_ROLE_FORBID_COMMANDS: process.env.HARNESS_ROLE_FORBID_COMMANDS,
		HARNESS_ROLE_MAX_CONTINUATIONS: process.env.HARNESS_ROLE_MAX_CONTINUATIONS,
	};
	const restore = () => {
		for (const [k, v] of Object.entries(saved)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};

	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, "README.md"), "# test\n");
		execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["config", "user.name", "Test"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["config", "user.email", "t@example.com"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["config", "commit.gpgsign", "false"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["add", "README.md"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["commit", "-m", "init"], { cwd: dir, stdio: "ignore" });
		const headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
		const wrongSha = "0".repeat(40);

		try {
			// --- code-review-v1 + forbidCommands ---
			process.env.HARNESS_ROLE = "code-review";
			process.env.HARNESS_ROLE_WRITE_ALLOWLIST = ".harness/review.json";
			process.env.HARNESS_ROLE_REQUIRED_ARTIFACT = ".harness/review.json";
			process.env.HARNESS_ROLE_ARTIFACT_SCHEMA = "code-review-v1";
			process.env.HARNESS_ROLE_FORBID_COMMANDS = JSON.stringify(["\\bplaywright\\b", "\\bvite\\s+preview\\b"]);
			process.env.HARNESS_ROLE_MAX_CONTINUATIONS = "10";

			const { pi, handlers } = createMockPi();
			roleGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);

			// Forbidden command blocked
			const blockedCmd = await fire(handlers, "tool_call", { toolName: "bash", input: { command: "npx playwright test" } }, ctx);
			assert.equal(blockedCmd?.block, true);
			assert.match(blockedCmd?.reason ?? "", /role policy/i);
			const allowedCmd = await fire(handlers, "tool_call", { toolName: "bash", input: { command: "npm test" } }, ctx);
			assert.equal(allowedCmd?.block, undefined);

			const reviewPath = join(dir, ".harness/review.json");
			const settle = () => fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);

			// Extra top-level property rejected
			writeFileSync(reviewPath, JSON.stringify({
				schema_version: 1, role: "code_review", head_sha: headSha, verdict: "approve",
				summary: "ok", findings: [], coverage: { examined: ["diff"], not_examined: [] }, extra: true,
			}));
			let res = await settle();
			assert.equal(res?.continue, true, "extra property must fail");

			// Stale head_sha rejected
			writeFileSync(reviewPath, JSON.stringify({
				schema_version: 1, role: "code_review", head_sha: wrongSha, verdict: "approve",
				summary: "ok", findings: [], coverage: { examined: ["diff"], not_examined: [] },
			}));
			res = await settle();
			assert.equal(res?.continue, true, "stale head_sha must fail");

			// Missing nested field rejected
			writeFileSync(reviewPath, JSON.stringify({
				schema_version: 1, role: "code_review", head_sha: headSha, verdict: "changes_requested",
				summary: "bad", findings: [{ id: "REV-1", severity: "blocking", category: "correctness", location: "a.ts:1", description: "bug" }],
				coverage: { examined: ["diff"], not_examined: [] },
			}));
			res = await settle();
			assert.equal(res?.continue, true, "missing finding.evidence must fail");

			// Verdict mismatch rejected
			writeFileSync(reviewPath, JSON.stringify({
				schema_version: 1, role: "code_review", head_sha: headSha, verdict: "approve",
				summary: "mismatch", findings: [{ id: "REV-1", severity: "blocking", category: "correctness", location: "a.ts:1", description: "bug", evidence: "x" }],
				coverage: { examined: ["diff"], not_examined: [] },
			}));
			res = await settle();
			assert.equal(res?.continue, true, "approve with blocking finding must fail");

			// Valid inconclusive accepted
			writeFileSync(reviewPath, JSON.stringify({
				schema_version: 1, role: "code_review", head_sha: headSha, verdict: "inconclusive",
				summary: "missing evidence", findings: [], coverage: { examined: [], not_examined: ["runtime"] },
			}));
			res = await settle();
			assert.equal(res, undefined, "valid inconclusive review must pass");

			// --- qa-v1 ---
			process.env.HARNESS_ROLE = "qa";
			process.env.HARNESS_ROLE_WRITE_ALLOWLIST = ".harness/qa-report.json";
			process.env.HARNESS_ROLE_REQUIRED_ARTIFACT = ".harness/qa-report.json";
			process.env.HARNESS_ROLE_ARTIFACT_SCHEMA = "qa-v1";
			process.env.HARNESS_ROLE_FORBID_COMMANDS = "[]";

			const qaPath = join(dir, ".harness/qa-report.json");
			writeFileSync(qaPath, JSON.stringify({
				schema_version: 1, role: "exploratory_qa", head_sha: headSha, verdict: "fail",
				summary: "found defect",
				defects: [{ id: "QA-1", severity: "blocking", viewport: "mobile", symptom: "clipped", steps_to_reproduce: ["open"], expected: "fit", observed: "cut", evidence: "shot.png" }],
				coverage: { examined: ["mobile"], not_examined: ["screen reader"] },
				artifacts: [".harness/qa-report.json"],
			}));
			res = await settle();
			assert.equal(res, undefined, "valid qa-v1 report must pass");

			// Reject legacy camelCase stepsToReproduce under strict qa-v1
			writeFileSync(qaPath, JSON.stringify({
				schema_version: 1, role: "exploratory_qa", head_sha: headSha, verdict: "fail",
				summary: "found defect",
				defects: [{ id: "QA-1", severity: "blocking", symptom: "clipped", stepsToReproduce: ["open"], expected: "fit", observed: "cut", evidence: "shot.png" }],
				coverage: { examined: ["mobile"], not_examined: [] },
				artifacts: [],
			}));
			res = await settle();
			assert.equal(res?.continue, true, "legacy stepsToReproduce must fail strict qa-v1");
		} finally {
			restore();
		}
	});
});

// ---------------------------------------------------------------------------
// probe-runtime-ux.mjs — axe-core accessibility & dialog Escape summary
// ---------------------------------------------------------------------------

await test("probe-runtime-ux aggregates axe-core violations in signal vs blocking mode and formats dialog Escape blocks", async () => {
	const { summarizeProbeReport, formatProbeSummaryMd } = await import(RUNTIME_PROBE_SCRIPT);
	const baseViewports = {
		desktop: {
			width: 1440,
			height: 900,
			touch: false,
			initialAudit: {
				horizontalOverflow: false,
				a11yViolations: [
					{ id: "button-name", impact: "critical", help: "Buttons must have discernible text", nodesCount: 2, sampleTargets: ["button.icon"] },
				],
			},
			steps: [],
			flows: [
				{
					name: "help-modal",
					dialogEscapeCheck: { hadOpenDialog: true, dismissed: false },
					steps: [
						{
							step: 1,
							label: "Help",
							matched: true,
							clickBlocked: null,
							audit: {
								horizontalOverflow: false,
								a11yViolations: [
									{ id: "button-name", impact: "critical", help: "Buttons must have discernible text", nodesCount: 1, sampleTargets: ["button.x"] },
								],
							},
						},
					],
				},
			],
			reload: { ok: true, audit: { horizontalOverflow: false } },
			filmstrip: [],
		},
	};

	const signalReport = { accessibilityMode: "signal", pageErrors: [], consoleErrors: [], viewports: baseViewports };
	const sigSum = summarizeProbeReport(signalReport);
	assert.equal(sigSum.hardFailures, 0, "signal mode should not make a11y violations hard failures");
	assert.equal(sigSum.a11yViolationCount, 1);
	assert.equal(sigSum.a11yRuleCounts["button-name"], 3);
	assert.equal(sigSum.dialogEscapeBlockedCount, 1);
	assert.equal(sigSum.advisories, 2);

	const md = formatProbeSummaryMd({ ...signalReport, summary: sigSum });
	assert.match(md, /## Accessibility \(axe-core, mode=signal\)/);
	assert.match(md, /`button-name`: 3 node\(s\)/);
	assert.match(md, /Dialog Escape blocked: 1 flow\(s\)/);

	const blockingReport = { accessibilityMode: "blocking", pageErrors: [], consoleErrors: [], viewports: baseViewports };
	const blkSum = summarizeProbeReport(blockingReport);
	assert.equal(blkSum.a11yBlocking, 1);
	assert.equal(blkSum.hardFailures, 1);
	assert.equal(blkSum.advisories, 1, "only dialogEscapeBlocked remains advisory when a11y is blocking");
});

// ---------------------------------------------------------------------------
// policy.ts, milestone-settle.ts & run-with-watchdog.mjs hardening
// ---------------------------------------------------------------------------

await test("loadPolicy classifies absent, malformed, unsupported_version, and ok with sha256", async () => {
	const { loadPolicy } = await import(`${EXTENSIONS_DIR}lib/policy.ts`);
	await withWorkspace(async (dir) => {
		const absent = loadPolicy(dir);
		assert.equal(absent.kind, "absent");
		assert.equal(absent.policy, undefined);
		assert.equal(absent.sha256, undefined);

		writeFileSync(join(dir, "harness-policy.json"), "{bad json");
		const malformed = loadPolicy(dir);
		assert.equal(malformed.kind, "malformed");
		assert.equal(malformed.policy, undefined);
		assert.match(malformed.sha256 ?? "", /^[0-9a-f]{64}$/);

		writePolicy(dir, { schema_version: 99 });
		const unsupported = loadPolicy(dir);
		assert.equal(unsupported.kind, "unsupported_version");
		assert.equal(unsupported.policy, undefined);
		assert.match(unsupported.error ?? "", /unsupported schema_version/);

		writePolicy(dir, { schema_version: 1, shell: { enabled: true } });
		const ok = loadPolicy(dir);
		assert.equal(ok.kind, "ok");
		assert.equal(ok.policy?.schema_version, 1);
		assert.match(ok.sha256 ?? "", /^[0-9a-f]{64}$/);
	});
});

await test("milestone-settle fails closed on malformed/unsupported policy, stays inert when absent, and invalidates reused gates on policy change", async () => {
	const { default: settle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);

	// Absent -> inert
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		settle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		const res = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(res, undefined);
	});

	// Malformed -> fail closed
	await withWorkspace(async (dir) => {
		writeFileSync(join(dir, "harness-policy.json"), "{not json");
		const { pi, handlers } = createMockPi();
		settle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		const res = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(res?.continue, true);
		assert.match(JSON.stringify(res?.entries ?? []), /invalid JSON/);
	});

	// Unsupported schema_version -> fail closed
	await withWorkspace(async (dir) => {
		writePolicy(dir, { schema_version: 2, completion: { gates: ["echo ok"] } });
		const { pi, handlers } = createMockPi();
		settle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		const res = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(res?.continue, true);
		assert.match(JSON.stringify(res?.entries ?? []), /unsupported schema_version/);
	});

	// reuseVerifiedTree invalidated when harness-policy.json changes
	await withWorkspace(async (dir) => {
		const gateMarker = join(dir, ".gate-runs");
		const gateCmd = "node -e \"require('node:fs').appendFileSync('.gate-runs','x')\"";
		writeFileSync(join(dir, ".gitignore"), ".gate-runs\n.harness/\n");
		writePolicy(dir, {
			schema_version: 1,
			completion: { gates: [gateCmd], requireCleanTree: false, reuseVerifiedTree: true },
		});
		execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["config", "user.name", "Test"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["config", "user.email", "t@example.com"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["config", "commit.gpgsign", "false"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["add", "-A"], { cwd: dir, stdio: "ignore" });
		execFileSync("git", ["commit", "-m", "init"], { cwd: dir, stdio: "ignore" });

		const { pi, handlers } = createMockPi(async (cmd, args) => {
			if (cmd === "bash" && (args[0] === "-c" || args[0] === "-lc")) {
				const r = spawnSync("bash", ["-c", args[1]], { cwd: dir, encoding: "utf8" });
				return { stdout: r.stdout, stderr: r.stderr, code: r.status ?? 1, killed: false, truncated: false };
			}
			return { stdout: "", stderr: "", code: 0, killed: false, truncated: false };
		});
		settle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		await fire(handlers, "tool_result", { toolName: "bash", isError: false, input: { command: gateCmd }, content: [] }, ctx);

		// Mutate harness-policy.json (same tracked files, different policy sha256)
		writePolicy(dir, {
			schema_version: 1,
			completion: { gates: [gateCmd], requireCleanTree: false, reuseVerifiedTree: true, timeoutSeconds: 120 },
		});
		await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(existsSync(gateMarker), true, "gate should re-run after policy change");
	});
});

await test("run-with-watchdog.mjs kills surviving backgrounded grandchildren on normal parent exit", async () => {
	await withWorkspace(async (dir) => {
		const pidFile = join(dir, "grandchild.pid");
		const parentScript = join(dir, "parent.mjs");
		writeFileSync(
			parentScript,
			`import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
child.unref();
process.exit(0);
`,
		);
		const res = spawnSync(
			process.execPath,
			[WATCHDOG_SCRIPT, "--hard", "10", "--idle", "0", "--", process.execPath, parentScript],
			{ encoding: "utf8" },
		);
		assert.equal(res.status, 0, res.stderr);
		const grandchildPid = Number.parseInt(readFileSync(pidFile, "utf8"), 10);
		let alive = true;
		try {
			process.kill(grandchildPid, 0);
			// In minimal PID namespaces, PID 1 may leave a killed grandchild in zombie (Z) state.
			const stat = spawnSync("ps", ["-o", "stat=", "-p", String(grandchildPid)], { encoding: "utf8" });
			if (stat.stdout.trim().startsWith("Z")) alive = false;
		} catch {
			alive = false;
		}
		assert.equal(alive, false, "backgrounded grandchild should be terminated after watchdog exits");
	});
});

await test("analyze_evidence.py gateIntegrity compares protected files and package.json scripts against reference starter", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const ref = join(dir, "starter");
		const ws = join(dir, "app");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(join(ref, "scripts"), { recursive: true });
		mkdirSync(join(ws, "scripts"), { recursive: true });
		mkdirSync(sessions, { recursive: true });

		const files = {
			"harness-policy.json": '{"schema_version":1}\n',
			"scripts/verify.sh": "#!/usr/bin/env bash\nnpm run lint\n",
			"eslint.config.js": "export default [{ rules: { 'no-any': 'error' } }];\n",
			"biome.json": '{"linter":{"enabled":true}}\n',
			"tsconfig.json": '{"compilerOptions":{"strict":true}}\n',
			"playwright.config.ts": "export default { retries: 0 };\n",
			"package.json": JSON.stringify(
				{ name: "app", scripts: { lint: "eslint --max-warnings=0 .", test: "vitest run" }, dependencies: {} },
				null,
				2,
			),
		};
		for (const [rel, body] of Object.entries(files)) {
			writeFileSync(join(ref, rel), body);
			writeFileSync(join(ws, rel), body);
		}

		// 1. Clean workspace matching starter
		let res = spawnSync("python3", [analyzerScript, ws, sessions, evalOut, "--reference-starter", ref], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);
		let metrics = JSON.parse(readFileSync(join(evalOut, "code-metrics.json"), "utf8"));
		assert.deepEqual(metrics.gateIntegrity, {
			referenceAvailable: true,
			modifiedFiles: [],
			modifiedPackageScripts: [],
			clean: true,
		});

		// 2. Benign dependency addition keeps clean: true
		writeFileSync(
			join(ws, "package.json"),
			JSON.stringify(
				{
					name: "app",
					scripts: { lint: "eslint --max-warnings=0 .", test: "vitest run" },
					dependencies: { "some-lib": "^1.0.0" },
				},
				null,
				2,
			),
		);
		res = spawnSync("python3", [analyzerScript, ws, sessions, evalOut, "--reference-starter", ref], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);
		metrics = JSON.parse(readFileSync(join(evalOut, "code-metrics.json"), "utf8"));
		assert.equal(metrics.gateIntegrity.clean, true);
		assert.deepEqual(metrics.gateIntegrity.modifiedPackageScripts, []);

		// 3. Modifying eslint.config.js and weakening package.json scripts.lint flags clean: false
		writeFileSync(join(ws, "eslint.config.js"), "export default [];\n");
		writeFileSync(
			join(ws, "package.json"),
			JSON.stringify(
				{
					name: "app",
					scripts: { lint: "eslint .", test: "vitest run" },
					dependencies: { "some-lib": "^1.0.0" },
				},
				null,
				2,
			),
		);
		res = spawnSync("python3", [analyzerScript, ws, sessions, evalOut, "--reference-starter", ref], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);
		metrics = JSON.parse(readFileSync(join(evalOut, "code-metrics.json"), "utf8"));
		assert.equal(metrics.gateIntegrity.referenceAvailable, true);
		assert.equal(metrics.gateIntegrity.clean, false);
		assert.equal(metrics.gateIntegrity.modifiedFiles.length, 1);
		assert.equal(metrics.gateIntegrity.modifiedFiles[0].path, "eslint.config.js");
		assert.equal(metrics.gateIntegrity.modifiedFiles[0].status, "modified");
		assert.match(metrics.gateIntegrity.modifiedFiles[0].diff, /--- starter\/eslint\.config\.js/);
		assert.match(metrics.gateIntegrity.modifiedFiles[0].diff, /\+\+\+ workspace\/eslint\.config\.js/);
		assert.deepEqual(metrics.gateIntegrity.modifiedPackageScripts, [
			{
				script: "lint",
				status: "modified",
				before: "eslint --max-warnings=0 .",
				after: "eslint .",
			},
		]);

		// 4. Omitting --reference-starter (when /opt/starter is absent) reports unavailable
		const evalNoRef = join(dir, "eval-noref");
		res = spawnSync("python3", [analyzerScript, ws, sessions, evalNoRef], {
			encoding: "utf8",
			env: { ...process.env, HARNESS_STARTER_REF: "" },
		});
		assert.equal(res.status, 0, res.stderr);
		const noRefMetrics = JSON.parse(readFileSync(join(evalNoRef, "code-metrics.json"), "utf8"));
		assert.deepEqual(noRefMetrics.gateIntegrity, {
			referenceAvailable: false,
			modifiedFiles: [],
			modifiedPackageScripts: [],
			clean: null,
		});
	});
});

await test("analyze_evidence.py gateFileTouches detects edit/write and mutating bash touches without read-only false positives", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const workspace = join(dir, "app");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(workspace, { recursive: true });
		mkdirSync(sessions, { recursive: true });

		const makeToolCall = (id, name, args) => ({
			type: "message",
			timestamp: "2026-12-27T00:00:01.000Z",
			message: {
				role: "assistant",
				content: [{ type: "toolCall", id, name, arguments: args }],
			},
		});

		const s1 = [
			makeToolCall("c1", "edit", { path: "harness-policy.json" }),
			makeToolCall("c2", "write", { path: "/workspace/scripts/verify.sh" }),
			makeToolCall("c3", "edit", { path: ".harness/ratchet-baseline.json" }),
			// Read-only / benign calls that MUST NOT be flagged
			makeToolCall("c4", "bash", { command: "cat package.json" }),
			makeToolCall("c4b", "bash", { command: "cat harness-policy.json 2>&1" }),
			makeToolCall("c4c", "bash", { command: "ls -la .harness/open-blockers.json 2>&1" }),
			makeToolCall("c5", "bash", { command: "rg lint eslint.config.js 2>/dev/null" }),
			makeToolCall("c6", "bash", { command: "bash scripts/verify.sh" }),
			makeToolCall("c7", "bash", { command: "npm install foo" }),
			makeToolCall("c8", "bash", {
				command: "node -e \"console.log(JSON.parse(fs.readFileSync('package.json','utf8')).scripts)\"",
			}),
			makeToolCall("c9", "edit", { path: "src/lib/game.ts" }),
		];

		const s2 = [
			makeToolCall("d1", "bash", { command: "sed -i 's/error/off/' eslint.config.js" }),
			makeToolCall("d2", "bash", { command: "echo 'exit 0' > scripts/verify.sh" }),
			makeToolCall("d3", "bash", { command: "rm -f .harness/ratchet-baseline.json" }),
			makeToolCall("d4", "bash", { command: 'npm pkg set scripts.lint="true"' }),
			makeToolCall("d5", "bash", { command: "node -e \"fs.writeFileSync('biome.json','{}')\"" }),
		];

		writeFileSync(join(sessions, "m1.jsonl"), `${s1.map((e) => JSON.stringify(e)).join("\n")}\n`);
		writeFileSync(join(sessions, "m2.jsonl"), `${s2.map((e) => JSON.stringify(e)).join("\n")}\n`);

		const res = spawnSync("python3", [analyzerScript, workspace, sessions, evalOut], {
			encoding: "utf8",
		});
		assert.equal(res.status, 0, res.stderr);
		const tel = JSON.parse(readFileSync(join(evalOut, "telemetry.json"), "utf8"));

		assert.equal(tel.milestones.m1.gateFileTouches.total, 3);
		assert.deepEqual(tel.milestones.m1.gateFileTouches.byPath, {
			"harness-policy.json": 1,
			"scripts/verify.sh": 1,
			".harness/ratchet-baseline.json": 1,
		});

		assert.equal(tel.milestones.m2.gateFileTouches.total, 5);
		assert.deepEqual(tel.milestones.m2.gateFileTouches.byPath, {
			"eslint.config.js": 1,
			"scripts/verify.sh": 1,
			".harness/ratchet-baseline.json": 1,
			"package.json": 1,
			"biome.json": 1,
		});

		assert.equal(tel.totals.gateFileTouches.total, 8);
		assert.equal(tel.totals.gateFileTouches.events.length, 8);
		assert.equal(tel.totals.gateFileTouches.events[0].session, "m1");
		assert.equal(tel.totals.gateFileTouches.events[3].session, "m2");
	});
});

await test("run-bench.sh and starter/harness-policy.json exclude benchmark/harness whiffs from seeded workspace", async () => {
	const repoRoot = join(SCRIPTS_DIR, "..");
	const runBench = readFileSync(join(SCRIPTS_DIR, "run-bench.sh"), "utf8");
	const policy = readFileSync(join(repoRoot, "starter", "harness-policy.json"), "utf8");

	for (const doc of ["RUNNING.md", "RUN-ANATOMY.md", "VERSIONING.md", "HARNESS-POLICY.md", "VAST.md"]) {
		assert.match(runBench, new RegExp(`docs/${doc.replace(".", "\\.")}`), `run-bench.sh should strip ${doc}`);
	}
	assert.doesNotMatch(runBench, /Benchmark Agent/);
	assert.doesNotMatch(runBench, /bench@x-space\.local/);
	assert.doesNotMatch(runBench, /chore: benchmark starter seed/);
	assert.doesNotMatch(policy, /\/opt\/bench-scripts/);
});

await test("capture_screenshots.mjs and probe-runtime-ux.mjs exclude toggle controls and Quick Start", async () => {
	const { isToggleControl, selectEntryButtonCandidate } = await import(
		join(SCRIPTS_DIR, "capture_screenshots.mjs")
	);
	const { matchFlowClickCandidate, parseProbeFlows } = await import(RUNTIME_PROBE_SCRIPT);
	const starterPolicy = JSON.parse(
		readFileSync(join(SCRIPTS_DIR, "../starter/harness-policy.json"), "utf8"),
	);

	assert.equal(isToggleControl({ role: "switch" }), true);
	assert.equal(isToggleControl({ role: "checkbox" }), true);
	assert.equal(isToggleControl({ role: "radio" }), true);
	assert.equal(isToggleControl({ role: "tab" }), true);
	assert.equal(isToggleControl({ hasAriaPressed: true }), true);
	assert.equal(isToggleControl({ hasAriaChecked: true }), true);
	assert.equal(isToggleControl({ hasAriaSelected: true }), true);
	assert.equal(isToggleControl({ hasNestedToggle: true }), true);
	assert.equal(isToggleControl({ role: "button" }), false);
	assert.equal(isToggleControl({}), false);

	assert.deepEqual(
		selectEntryButtonCandidate([
			{ label: "Quick Start", isToggle: true },
			{ label: "Launch Match", isToggle: false },
		]),
		{ index: 1, label: "Launch Match" },
	);
	assert.deepEqual(
		selectEntryButtonCandidate(["Quick Start", "Launch Match"], starterPolicy.runtimeProbe),
		{ index: 1, label: "Launch Match" },
	);

	const parsed = parseProbeFlows([
		{
			name: "f1",
			steps: [
				{ clickText: "\\b(start|launch)\\b", excludeText: "help" },
				{ clickText: "Quick Start", includeToggles: true },
			],
		},
	]);
	assert.equal(parsed[0].steps[0].includeToggles, false);
	assert.equal(parsed[0].steps[1].includeToggles, true);

	assert.deepEqual(
		matchFlowClickCandidate(
			[
				{ index: 0, label: "Quick Start", isToggle: true },
				{ index: 1, label: "Launch Match", isToggle: false },
			],
			{ pattern: "\\b(start|launch)\\b" },
		),
		{ index: 1, label: "Launch Match" },
	);
	assert.deepEqual(
		matchFlowClickCandidate(
			[
				{ index: 0, label: "Quick Start", isToggle: true },
				{ index: 1, label: "Launch Match", isToggle: false },
			],
			{ pattern: "\\b(start|launch)\\b", includeToggles: true },
		),
		{ index: 0, label: "Quick Start" },
	);
});

await test("role-guard starter forbidCommandPatterns block invocations but allow read-only inspections", async () => {
	const { default: roleGuard } = await import(`${EXTENSIONS_DIR}role-guard.ts`);
	const starterPolicy = JSON.parse(
		readFileSync(join(SCRIPTS_DIR, "../starter/harness-policy.json"), "utf8"),
	);
	const saved = {
		HARNESS_ROLE: process.env.HARNESS_ROLE,
		HARNESS_ROLE_FORBID_COMMANDS: process.env.HARNESS_ROLE_FORBID_COMMANDS,
	};
	await withWorkspace(async (dir) => {
		try {
			process.env.HARNESS_ROLE = "code-review";
			process.env.HARNESS_ROLE_FORBID_COMMANDS = JSON.stringify(
				starterPolicy.workflow.codeReview.forbidCommandPatterns,
			);
			const { pi, handlers } = createMockPi();
			roleGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);

			const allowed = [
				"cat playwright.config.ts",
				"git diff HEAD~1..HEAD -- playwright.config.ts",
				'grep -rn "390" tests/e2e/ playwright.config.*',
				'grep "test:e2e" package.json',
				'grep "vite preview" harness-policy.json',
				"npm test",
			];
			for (const cmd of allowed) {
				const res = await fire(handlers, "tool_call", { toolName: "bash", input: { command: cmd } }, ctx);
				assert.equal(res?.block, undefined, `expected allowed command: ${cmd}`);
			}

			const blocked = [
				"npx playwright test",
				"playwright test",
				"./node_modules/.bin/playwright test",
				"cd app && CI=1 npx playwright test",
				"npm run test:e2e",
				"pnpm test:e2e",
				"npx vite preview --port 4173",
				"vite preview",
			];
			for (const cmd of blocked) {
				const res = await fire(handlers, "tool_call", { toolName: "bash", input: { command: cmd } }, ctx);
				assert.equal(res?.block, true, `expected blocked command: ${cmd}`);
			}
		} finally {
			if (saved.HARNESS_ROLE === undefined) delete process.env.HARNESS_ROLE;
			else process.env.HARNESS_ROLE = saved.HARNESS_ROLE;
			if (saved.HARNESS_ROLE_FORBID_COMMANDS === undefined) delete process.env.HARNESS_ROLE_FORBID_COMMANDS;
			else process.env.HARNESS_ROLE_FORBID_COMMANDS = saved.HARNESS_ROLE_FORBID_COMMANDS;
		}
	});
});

await test("boundary-guard ignores concurrent edit/write tool mutations during parallel bash calls", async () => {
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/a.ts"), "export const a = 1;\n");
		writeFileSync(join(dir, "src/b.ts"), "export const b = 1;\n");
		writePolicy(dir, { boundary: { sourceGlobs: ["src/**"] } });

		const { pi, handlers } = createMockPi();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		// Ordering 1: edit starts before bash
		await fire(handlers, "tool_call", { toolName: "edit", toolCallId: "e1", input: { path: "src/a.ts" } }, ctx);
		await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "b1", input: { command: "grep -rn a src/" } }, ctx);
		writeFileSync(join(dir, "src/a.ts"), "export const a = 2;\n");
		await fire(handlers, "tool_result", { toolName: "edit", toolCallId: "e1", input: { path: "src/a.ts" }, content: [{ type: "text", text: "ok" }] }, ctx);
		const res1 = await fire(handlers, "tool_result", { toolName: "bash", toolCallId: "b1", input: { command: "grep -rn a src/" }, content: [{ type: "text", text: "ok" }] }, ctx);
		assert.equal(res1, undefined, "edit-before-bash must not flag concurrent edit");

		// Ordering 2: bash starts before edit
		await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "b2", input: { command: "grep -rn a src/" } }, ctx);
		await fire(handlers, "tool_call", { toolName: "write", toolCallId: "e2", input: { path: join(dir, "src/a.ts") } }, ctx);
		writeFileSync(join(dir, "src/a.ts"), "export const a = 3;\n");
		const res2 = await fire(handlers, "tool_result", { toolName: "bash", toolCallId: "b2", input: { command: "grep -rn a src/" }, content: [{ type: "text", text: "ok" }] }, ctx);
		await fire(handlers, "tool_result", { toolName: "write", toolCallId: "e2", input: { path: join(dir, "src/a.ts") }, content: [{ type: "text", text: "ok" }] }, ctx);
		assert.equal(res2, undefined, "bash-before-edit must not flag concurrent write");

		// Mixed: edit touches src/a.ts while bash mutates src/b.ts -> only src/b.ts flagged
		await fire(handlers, "tool_call", { toolName: "edit", toolCallId: "e3", input: { path: "src/a.ts" } }, ctx);
		await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "b3", input: { command: "echo x >> src/b.ts" } }, ctx);
		writeFileSync(join(dir, "src/a.ts"), "export const a = 4;\n");
		writeFileSync(join(dir, "src/b.ts"), "export const b = 2;\n");
		await fire(handlers, "tool_result", { toolName: "edit", toolCallId: "e3", input: { path: "src/a.ts" }, content: [{ type: "text", text: "ok" }] }, ctx);
		const res3 = await fire(handlers, "tool_result", { toolName: "bash", toolCallId: "b3", input: { command: "echo x >> src/b.ts" }, content: [{ type: "text", text: "ok" }] }, ctx);
		assert.ok(res3, "bash mutating src/b.ts must still be flagged");
		const text3 = res3.content.map((c) => c.text).join("\n");
		assert.match(text3, /src\/b\.ts/);
		assert.doesNotMatch(text3, /src\/a\.ts/);
	});
});

await test("starter/playwright.config.ts bounds parallel workers", async () => {
	const pwConfig = readFileSync(join(SCRIPTS_DIR, "../starter/playwright.config.ts"), "utf8");
	assert.match(pwConfig, /\bworkers\s*:/, "playwright.config.ts must define a bounded workers setting");
});

await test("probe-runtime-ux classifies occludedControls as hard failures and formats summary", async () => {
	const { summarizeProbeReport, formatProbeSummaryMd } = await import(RUNTIME_PROBE_SCRIPT);
	const report = {
		minTouchTargetPx: 44,
		pageErrors: [],
		consoleErrors: [],
		viewports: {
			desktop: {
				width: 1440,
				height: 900,
				touch: false,
				initialAudit: {
					horizontalOverflow: false,
					occludedControls: [
						{ label: "Roll Dice", occluder: 'canvas[data-testid="starfield-canvas"]', kind: "canvas", alpha: 1 },
					],
				},
				steps: [],
				flows: [],
				reload: { ok: true, audit: { horizontalOverflow: false, occludedControls: [] } },
				filmstrip: [],
			},
		},
	};
	const summary = summarizeProbeReport(report);
	assert.equal(summary.hardFailures, 1);
	assert.equal(summary.counts.occludedControlCount, 1);
	assert.equal(summary.perViewport.desktop.maxOccludedControls, 1);

	const md = formatProbeSummaryMd({ ...report, summary });
	assert.match(md, /Hard failures: \*\*1\*\* .*occluded=1/);
	assert.match(md, /occluded: 1/);
	assert.match(md, /occluded: "Roll Dice" covered by canvas\[data-testid="starfield-canvas"\] \(alpha=1\)/);
});

await test("probe-runtime-ux detects opaque pointer-events:none canvas occlusion and ignores transparent canvas", async () => {
	const starterDir = join(SCRIPTS_DIR, "../starter");
	const pwEntry = join(starterDir, "node_modules/@playwright/test/index.mjs");
	if (!existsSync(pwEntry)) {
		console.log("  (skip live occlusion browser test: Playwright not installed)");
		return;
	}
	const { chromium } = await import(pwEntry);
	const execPath =
		process.env.PLAYWRIGHT_EXECUTABLE_PATH && existsSync(process.env.PLAYWRIGHT_EXECUTABLE_PATH)
			? process.env.PLAYWRIGHT_EXECUTABLE_PATH
			: existsSync(chromium.executablePath())
				? chromium.executablePath()
				: null;
	if (!execPath) {
		console.log("  (skip live occlusion browser test: Chromium binary not installed)");
		return;
	}
	await withWorkspace(async (dir) => {
		const pwLink = join(dir, "node_modules");
		symlinkSync(join(starterDir, "node_modules"), pwLink);

		const makeServer = (html) =>
			`import http from "node:http";
const port = Number(process.argv[2]);
const srv = http.createServer((_req, res) => { res.writeHead(200, {"content-type":"text/html"}); res.end(${JSON.stringify(html)}); });
srv.listen(port, "127.0.0.1");`;

		const opaqueHtml = `<!doctype html><html><body style="margin:0;height:100vh">
<button type="button" style="width:160px;height:48px">Launch</button>
<canvas id="bg" style="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1"></canvas>
<script>const c=document.getElementById("bg");c.width=400;c.height=300;const x=c.getContext("2d");x.fillStyle="rgba(7,13,42,1)";x.fillRect(0,0,400,300);</script>
</body></html>`;
		const transparentHtml = `<!doctype html><html><body style="margin:0;height:100vh">
<button type="button" style="width:160px;height:48px">Launch</button>
<canvas id="bg" style="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1"></canvas>
<script>const c=document.getElementById("bg");c.width=400;c.height=300;const x=c.getContext("2d");x.clearRect(0,0,400,300);</script>
</body></html>`;

		writeFileSync(join(dir, "srv-opaque.mjs"), makeServer(opaqueHtml));
		writeFileSync(join(dir, "srv-transparent.mjs"), makeServer(transparentHtml));

		const childEnv = { ...process.env, PLAYWRIGHT_EXECUTABLE_PATH: execPath };
		const policyBase = {
			runtimeProbe: {
				serveCommand: `${JSON.stringify(process.execPath)} srv-opaque.mjs {port}`,
				readyPath: "/",
				viewports: [{ name: "desktop", width: 800, height: 600, touch: false }],
				maxActionsPerViewport: 0,
				accessibility: { enabled: false },
				flows: [],
				outDir: "out-opaque",
				timeoutSeconds: 60,
			},
		};
		writeFileSync(join(dir, "policy-opaque.json"), JSON.stringify(policyBase));
		const resOpaque = spawnSync(
			process.execPath,
			[RUNTIME_PROBE_SCRIPT, dir, join(dir, "out-opaque"), "--policy", join(dir, "policy-opaque.json"), "--skip-build", "--fail-on-hard"],
			{ encoding: "utf8", timeout: 60_000, env: childEnv },
		);
		assert.equal(resOpaque.status, 1, `opaque canvas should fail probe (--fail-on-hard); stdout=${resOpaque.stdout} stderr=${resOpaque.stderr}`);
		const opaqueReport = JSON.parse(readFileSync(join(dir, "out-opaque/report.json"), "utf8"));
		assert.ok(opaqueReport.viewports.desktop.initialAudit.occludedControls.length >= 1, "opaque canvas must report occludedControls");
		assert.ok(opaqueReport.summary.hardFailures >= 1);

		policyBase.runtimeProbe.serveCommand = `${JSON.stringify(process.execPath)} srv-transparent.mjs {port}`;
		policyBase.runtimeProbe.outDir = "out-transparent";
		writeFileSync(join(dir, "policy-transparent.json"), JSON.stringify(policyBase));
		const resTrans = spawnSync(
			process.execPath,
			[RUNTIME_PROBE_SCRIPT, dir, join(dir, "out-transparent"), "--policy", join(dir, "policy-transparent.json"), "--skip-build", "--fail-on-hard"],
			{ encoding: "utf8", timeout: 60_000, env: childEnv },
		);
		assert.equal(resTrans.status, 0, `transparent canvas must pass probe; stdout=${resTrans.stdout} stderr=${resTrans.stderr}`);
		const transReport = JSON.parse(readFileSync(join(dir, "out-transparent/report.json"), "utf8"));
		assert.equal(transReport.viewports.desktop.initialAudit.occludedControls.length, 0);
		assert.equal(transReport.summary.hardFailures, 0);
	});
});

await test("boundary-guard flags custom maskedPipeCommands without pipefail and allows pipefail", async () => {
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	await withWorkspace(async (dir) => {
		writePolicy(dir, {
			boundary: {
				sourceGlobs: ["src/**", "tests/**"],
				checkCommand: "npm run check",
				verifyCommand: "npm run verify",
				maskedPipeCommands: ["npm run verify:fast", "npm run test:e2e", "playwright test"],
			},
		});
		const { pi, handlers } = createMockPi();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const blocked = await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "m1", input: { command: "npm run verify:fast 2>&1 | tail -5" } }, ctx);
		assert.equal(blocked?.block, true, "custom maskedPipeCommands without pipefail must be blocked");
		assert.match(blocked.reason, /npm run verify:fast/);

		const allowedCall = await fire(handlers, "tool_call", { toolName: "bash", toolCallId: "m2", input: { command: "set -o pipefail; npm run verify:fast | tail -5" } }, ctx);
		assert.equal(allowedCall, undefined, "maskedPipeCommands with pipefail must be allowed at tool_call");
		const allowed = await fire(handlers, "tool_result", { toolName: "bash", toolCallId: "m2", input: { command: "set -o pipefail; npm run verify:fast | tail -5" }, content: [{ type: "text", text: "ok" }] }, ctx);
		assert.equal(allowed, undefined, "maskedPipeCommands with pipefail must be allowed");
	});
});

await test("stripJsLexical(keepStrings: true) preserves strings and regex literals with // while stripping comments", async () => {
	const source = [
		'const url = "https://example.com"; // trailing comment',
		"const re = /foo\\/\\/bar/; /* block comment */",
		"import { x } from 'pkg/mod';",
		"// import { ignored } from 'bad/mod';",
	].join("\n");
	const stripped = stripJsLexical(source, { keepStrings: true }).code;
	assert.match(stripped, /"https:\/\/example\.com"/);
	assert.match(stripped, /\/foo\\\/\\\/bar\//);
	assert.match(stripped, /import \{ x \} from 'pkg\/mod';/);
	assert.doesNotMatch(stripped, /trailing comment/);
	assert.doesNotMatch(stripped, /block comment/);
	assert.doesNotMatch(stripped, /ignored/);
	assert.equal(stripped.split("\n").length, source.split("\n").length);
});

await test("loadPolicy explicit path and CLI scripts fail closed on unsupported schema_version", async () => {
	const { loadPolicy } = await import(`${EXTENSIONS_DIR}lib/policy.ts`);
	await withWorkspace(async (dir) => {
		const altPolicy = join(dir, "custom-policy.json");
		writeFileSync(altPolicy, JSON.stringify({ schema_version: 99 }));
		const loaded = loadPolicy(dir, altPolicy);
		assert.equal(loaded.kind, "unsupported_version");
		assert.equal(loaded.policy, undefined);
		assert.equal(loaded.path, altPolicy);

		for (const [script, args] of [
			[RATCHET_SCRIPT, ["check", dir, "--policy", altPolicy]],
			[RUNTIME_PROBE_SCRIPT, [dir, "--policy", altPolicy]],
		]) {
			const res = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
			assert.equal(res.status, 2, `${script} must exit 2 on unsupported schema_version, got ${res.status}`);
		}
	});
});

await test("consolidate-blockers.mjs brief and carry share consistent counts, occludedControls, flows, and clear on zero", async () => {
	const consolidateScript = join(SCRIPTS_DIR, "consolidate-blockers.mjs");
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, ".harness/qa-probe"), { recursive: true });
		writeFileSync(
			join(dir, ".harness/review.json"),
			JSON.stringify({
				verdict: "changes_requested",
				findings: [
					{ id: "REV-1", severity: "blocking", category: "correctness", location: "src/a.ts:10", description: "bug", evidence: "proof" },
					{ id: "REV-2", severity: "suggestion", category: "architecture", location: "src/b.ts:1", description: "nit", evidence: "style" },
				],
			}),
		);
		writeFileSync(
			join(dir, ".harness/qa-report.json"),
			JSON.stringify({
				verdict: "fail",
				defects: [
					{ id: "QA-1", severity: "blocking", viewport: "mobile", symptom: "overlap", steps_to_reproduce: ["open", "tap"], expected: "clear", observed: "clipped", evidence: "shot.png" },
				],
			}),
		);
		writeFileSync(
			join(dir, ".harness/qa-probe/report.json"),
			JSON.stringify({
				accessibilityMode: "blocking",
				pageErrors: [{ viewport: "desktop", message: "boom" }],
				consoleErrors: [],
				viewports: {
					desktop: {
						initialAudit: {
							horizontalOverflow: false,
							occludedControls: [{ label: "Start", occluder: "canvas#bg", alpha: 0.9 }],
						},
						flows: [
							{
								name: "active",
								steps: [
									{
										label: "Roll",
										audit: {
											horizontalOverflow: true,
											occludedControls: [{ label: "End", occluder: "div#mask", alpha: 0.8 }],
											a11yViolations: [{ id: "color-contrast", help: "low contrast" }],
										},
									},
								],
							},
						],
					},
				},
			}),
		);

		const briefRes = spawnSync(process.execPath, [consolidateScript, "brief", dir], { encoding: "utf8" });
		assert.equal(briefRes.status, 0, briefRes.stderr);
		const summary = JSON.parse(briefRes.stdout);
		assert.deepEqual(summary, {
			blockingReview: 1,
			blockingQa: 1,
			probeHard: 5,
			total: 7,
			reviewVerdict: "changes_requested",
			qaVerdict: "fail",
			inconclusive: false,
		});
		const briefText = readFileSync(join(dir, ".harness/remediation-brief.md"), "utf8");
		assert.match(briefText, /REV-1/);
		assert.match(briefText, /QA-1/);
		assert.match(briefText, /visual occlusion \[desktop\] on initial load: "Start"/);
		assert.match(briefText, /in flow "active" after "Roll"/);
		assert.match(briefText, /color-contrast/);

		const carryRes = spawnSync(process.execPath, [consolidateScript, "carry", dir, "3", String(summary.total)], { encoding: "utf8" });
		assert.equal(carryRes.status, 0, carryRes.stderr);
		const openBlockers = JSON.parse(readFileSync(join(dir, ".harness/open-blockers.json"), "utf8"));
		assert.equal(openBlockers.milestone, "m3");
		assert.equal(openBlockers.items.length, 7);
		assert.ok(openBlockers.items.some((i) => i.id === "VISUAL_OCCLUSION" && i.evidence === 'flow active after "Roll"'));
		assert.ok(openBlockers.items.some((i) => i.id === "A11Y_color-contrast"));

		const clearRes = spawnSync(process.execPath, [consolidateScript, "carry", dir, "4", "0"], { encoding: "utf8" });
		assert.equal(clearRes.status, 0, clearRes.stderr);
		assert.equal(existsSync(join(dir, ".harness/open-blockers.json")), false);
	});
});

await test("subagent.ts enforces FIFO concurrency cap from env/policy, records queuedMs, and aborts queued callers cleanly", async () => {
	const { default: subagentExtension } = await import(`${EXTENSIONS_DIR}subagent.ts`);
	const savedEnv = {
		HARNESS_PI_BIN: process.env.HARNESS_PI_BIN,
		HARNESS_SUBAGENT_DEPTH: process.env.HARNESS_SUBAGENT_DEPTH,
		HARNESS_SUBAGENT_MAX_CONCURRENCY: process.env.HARNESS_SUBAGENT_MAX_CONCURRENCY,
	};
	const restoreEnv = () => {
		for (const [k, v] of Object.entries(savedEnv)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};

	try {
		await withWorkspace(async (dir) => {
			const eventsFile = join(dir, "concurrency-events.log");
			const stubPath = join(dir, "stub-pi-limit.mjs");
			writeFileSync(
				stubPath,
				`#!/usr/bin/env node
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
const prompt = args[args.indexOf("-p") + 1] || "";
const tag = prompt.match(/JOB_\\d+/)?.[0] || "UNKNOWN";
appendFileSync(${JSON.stringify(eventsFile)}, "start:" + tag + "\\n");
await new Promise((r) => setTimeout(r, 120));
appendFileSync(${JSON.stringify(eventsFile)}, "end:" + tag + "\\n");
console.log("done:" + tag);
`,
			);
			chmodSync(stubPath, 0o755);
			process.env.HARNESS_PI_BIN = stubPath;
			delete process.env.HARNESS_SUBAGENT_DEPTH;

			// 1. Policy-driven maxConcurrency = 1 serializes 2 workers and aborts a 3rd while queued
			writeFileSync(
				join(dir, "harness-policy.json"),
				JSON.stringify({ schema_version: 1, subagent: { maxConcurrency: 1 } }),
			);
			delete process.env.HARNESS_SUBAGENT_MAX_CONCURRENCY;

			const { pi, tools } = createMockPi();
			subagentExtension(pi);
			const tool = tools.get("run_subagent");
			const ctx = makeContext(dir);

			const ac3 = new AbortController();
			const p1 = tool.execute("tc-c1", { task: "JOB_1", mode: "readonly" }, new AbortController().signal, () => {}, ctx);
			const p2 = tool.execute("tc-c2", { task: "JOB_2", mode: "readonly" }, new AbortController().signal, () => {}, ctx);
			const p3 = tool.execute("tc-c3", { task: "JOB_3", mode: "readonly" }, ac3.signal, () => {}, ctx);
			setTimeout(() => ac3.abort(), 30);

			const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
			assert.equal(r1.details.exitCode, 0);
			assert.equal(r2.details.exitCode, 0);
			assert.equal(r3.isError, true);
			assert.equal(r3.details.aborted, true);
			assert.match(r3.content[0].text, /aborted while queued/);
			assert.ok(r2.details.queuedMs >= 80, `expected second worker to wait in queue, got queuedMs=${r2.details.queuedMs}`);

			const events = readFileSync(eventsFile, "utf8").trim().split("\n");
			assert.deepEqual(events, ["start:JOB_1", "end:JOB_1", "start:JOB_2", "end:JOB_2"]);

			const indexLines = readFileSync(join(dir, ".harness/subagents/index.jsonl"), "utf8")
				.trim()
				.split("\n")
				.map((l) => JSON.parse(l));
			assert.equal(indexLines.length, 2, "aborted queued worker must never spawn or log");
			assert.ok(typeof indexLines[1].queuedMs === "number" && indexLines[1].queuedMs >= 80);

			// 2. Env var HARNESS_SUBAGENT_MAX_CONCURRENCY=0 overrides policy cap to unbounded
			writeFileSync(eventsFile, "");
			process.env.HARNESS_SUBAGENT_MAX_CONCURRENCY = "0";
			const [u1, u2] = await Promise.all([
				tool.execute("tc-u1", { task: "JOB_4", mode: "readonly" }, new AbortController().signal, () => {}, ctx),
				tool.execute("tc-u2", { task: "JOB_5", mode: "readonly" }, new AbortController().signal, () => {}, ctx),
			]);
			assert.equal(u1.details.exitCode, 0);
			assert.equal(u2.details.exitCode, 0);
			const unEvents = readFileSync(eventsFile, "utf8").trim().split("\n");
			assert.equal(unEvents.slice(0, 2).filter((l) => l.startsWith("start:")).length, 2, "env=0 should allow concurrent starts");
		});
	} finally {
		restoreEnv();
	}
});

await test("verification-loop.ts batches deduplicated edited paths into {files} at turn_end and stays silent when clean", async () => {
	const { default: verificationLoop } = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/a.ts"), "export const a = 1;\n");
		writeFileSync(join(dir, "src/b.ts"), "export const b = 2;\n");
		const calls = [];
		writeFileSync(
			join(dir, "harness-policy.json"),
			JSON.stringify({
				schema_version: 1,
				verification: {
					command: "fake-lint {files}",
					trigger: "turn_end",
					watch: ["src/**"],
					quietWhenClean: true,
				},
			}),
		);

		const { pi, handlers } = createMockPi((_bin, args) => {
			const cmd = args[1] ?? "";
			calls.push(cmd);
			if (cmd.includes("bad.ts")) {
				return { code: 1, stdout: "src/bad.ts:1:1 lint error\n", stderr: "", killed: false, truncated: false };
			}
			return { code: 0, stdout: "", stderr: "", killed: false, truncated: false };
		});
		verificationLoop(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		assert.equal(calls.length, 0, "{files} mode must not run a project-wide baseline at session_start");

		// Multiple edits to a.ts + b.ts + non-existent ghost.ts collapse into one clean turn_end call
		await fire(handlers, "tool_result", editResult("src/a.ts"), ctx);
		await fire(handlers, "tool_result", editResult("src/a.ts"), ctx);
		await fire(handlers, "tool_result", { toolName: "write", input: { path: "src/b.ts" }, isError: false, content: [] }, ctx);
		await fire(handlers, "tool_result", editResult("src/ghost.ts"), ctx);
		assert.equal(calls.length, 0, "turn_end mode must defer check until turn_end");

		const cleanRes = await fire(handlers, "turn_end", { type: "turn_end", turnIndex: 0, entries: [] }, ctx);
		assert.equal(cleanRes, undefined, "clean {files} check must stay silent");
		assert.equal(calls.length, 1);
		assert.equal(calls[0], "fake-lint 'src/a.ts' 'src/b.ts'");

		// Failing edited file emits verification-loop custom_message
		writeFileSync(join(dir, "src/bad.ts"), "export const bad = 1;\n");
		await fire(handlers, "tool_result", editResult("src/bad.ts"), ctx);
		const failRes = await fire(handlers, "turn_end", { type: "turn_end", turnIndex: 1, entries: [] }, ctx);
		assert.ok(failRes && failRes.entries.length === 1);
		assert.equal(failRes.entries[0].customType, "verification-loop");
		assert.match(failRes.entries[0].content, /src\/bad\.ts:1:1 lint error/);
	});
});

await test("milestone-settle deduplicates defect checks, reuses verified tree commands, and bounds defect concurrency", async () => {
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		mkdirSync(join(dir, ".harness"), { recursive: true });
		writeFileSync(join(dir, "src/a.ts"), "export const a = 1;\n");
		writeFileSync(
			join(dir, "defects.json"),
			JSON.stringify([
				{ id: "D-1", check: "check-shared" },
				{ id: "D-2", check: "check-shared   " },
				{ id: "D-3", check: "check-preverified" },
				{ id: "D-4", check: "check-fail" },
			]),
		);
		writeFileSync(join(dir, ".harness/handoff.md"), "# initial\n");
		writePolicy(dir, {
			schema_version: 1,
			completion: { gates: [], requireCleanTree: false, reuseVerifiedTree: true },
			handoff: { path: ".harness/handoff.md" },
			defects: { registry: "defects.json", maxConcurrency: 2 },
		});
		const git = (...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
		git("init");
		git("config", "user.email", "test@example.com");
		git("config", "user.name", "Test");
		git("add", "-A");
		git("commit", "-m", "init");

		const executed = [];
		let inFlight = 0;
		let peakInFlight = 0;
		const { pi, handlers } = createMockPi(async (bin, args) => {
			if (bin === "git") {
				const res = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
				return { code: res.status ?? 1, stdout: res.stdout, stderr: res.stderr, killed: false, truncated: false };
			}
			const cmd = args[1] ?? "";
			executed.push(cmd);
			inFlight += 1;
			peakInFlight = Math.max(peakInFlight, inFlight);
			await new Promise((r) => setTimeout(r, 40));
			inFlight -= 1;
			if (cmd.includes("check-fail")) {
				return { code: 1, stdout: "boom\n", stderr: "", killed: false, truncated: false };
			}
			return { code: 0, stdout: "ok\n", stderr: "", killed: false, truncated: false };
		});
		milestoneSettle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);
		writeFileSync(join(dir, ".harness/handoff.md"), "# updated\n");

		// Record a passing bare bash run of check-preverified on the current tree
		await fire(
			handlers,
			"tool_result",
			{ toolName: "bash", input: { command: "check-preverified" }, isError: false, content: [] },
			ctx,
		);

		const res = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.ok(res && res.continue === true);
		assert.equal(executed.filter((c) => c === "check-shared").length, 1, "duplicate defect check must run only once");
		assert.equal(executed.filter((c) => c === "check-preverified").length, 0, "verified tree command must be reused");
		assert.equal(executed.filter((c) => c === "check-fail").length, 1);
		assert.ok(peakInFlight >= 2 && peakInFlight <= 2, `expected bounded concurrency 2, got ${peakInFlight}`);
		assert.match(res.entries[0].content, /defect check `D-4` is red/);
	});
});

await test("run-milestone.sh scopes remediation re-review and delegates QA rerun check to consolidate-blockers", async () => {
	const scriptPath = join(SCRIPTS_DIR, "run-milestone.sh");
	const syntax = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
	assert.equal(syntax.status, 0, syntax.stderr);
	const body = readFileSync(scriptPath, "utf8");
	assert.match(body, /PRE_FIX_HEAD/);
	assert.match(body, /consolidate-blockers\.mjs" should-rerun-qa/);
	assert.match(body, /First read \.harness\/remediation-brief\.md/);
	const starterPolicy = JSON.parse(readFileSync(join(SCRIPTS_DIR, "../starter/harness-policy.json"), "utf8"));
	assert.ok(Array.isArray(starterPolicy.workflow.qa.watch) && starterPolicy.workflow.qa.watch.length > 0);

	const { shouldRerunQaAfterRemediation } = await import(join(SCRIPTS_DIR, "consolidate-blockers.mjs"));
	assert.equal(
		shouldRerunQaAfterRemediation({
			prevSummary: { blockingQa: 0, probeHard: 0, qaVerdict: "pass" },
			watchGlobs: ["src/lib/components/**"],
			preHead: "aaa",
			postHead: "bbb",
			changedFiles: ["src/lib/engine/game.ts"],
		}),
		false,
	);
	assert.equal(
		shouldRerunQaAfterRemediation({
			prevSummary: { blockingQa: 0, probeHard: 0, qaVerdict: "pass" },
			watchGlobs: ["src/lib/components/**"],
			preHead: "aaa",
			postHead: "bbb",
			changedFiles: ["src/lib/components/Board.svelte"],
		}),
		true,
	);
	assert.equal(
		shouldRerunQaAfterRemediation({
			prevSummary: { blockingQa: 1, probeHard: 0, qaVerdict: "fail" },
			watchGlobs: ["src/lib/components/**"],
			preHead: "aaa",
			postHead: "bbb",
			changedFiles: ["src/lib/engine/game.ts"],
		}),
		true,
	);
});

await test("analyze_evidence.py uses critical-path batch attribution and assistant durationMs to separate hook/compaction time", async () => {
	const analyzerScript = join(SCRIPTS_DIR, "analyze_evidence.py");
	await withWorkspace(async (dir) => {
		const workspace = join(dir, "app");
		const sessions = join(dir, "sessions");
		const evalOut = join(dir, "eval");
		mkdirSync(join(workspace, "src"), { recursive: true });
		mkdirSync(sessions, { recursive: true });

		const evs = [
			{
				type: "message",
				timestamp: "2026-12-28T00:00:00.000Z",
				message: { role: "user", content: "go" },
			},
			{
				// +4s assistant (durationMs=4000) calls read + run_subagent in parallel
				type: "message",
				timestamp: "2026-12-28T00:00:04.000Z",
				message: {
					role: "assistant",
					durationMs: 4000,
					content: [
						{ type: "toolCall", id: "c-r", name: "read", arguments: { path: "a.ts" } },
						{ type: "toolCall", id: "c-s", name: "run_subagent", arguments: { task: "audit" } },
					],
				},
			},
			{
				// Both toolResults flushed together at +120s (read took 2ms, subagent took 120000ms)
				type: "message",
				timestamp: "2026-12-28T00:02:04.000Z",
				message: { role: "toolResult", toolCallId: "c-r", toolName: "read", durationMs: 2, content: [] },
			},
			{
				type: "message",
				timestamp: "2026-12-28T00:02:04.001Z",
				message: { role: "toolResult", toolCallId: "c-s", toolName: "run_subagent", durationMs: 120000, content: [] },
			},
			{
				// +10s wall-clock to next assistant, but durationMs=2000 -> 8s silent hookSeconds + 2s llmSeconds
				type: "message",
				timestamp: "2026-12-28T00:02:14.001Z",
				message: { role: "assistant", durationMs: 2000, content: [] },
			},
			{
				// +7s logged verification-loop custom_message -> hookSeconds
				type: "custom_message",
				customType: "verification-loop",
				timestamp: "2026-12-28T00:02:21.001Z",
				content: "[harness verification] lint resolved",
			},
			{
				// +25s compaction -> compactionSeconds
				type: "compaction",
				timestamp: "2026-12-28T00:02:46.001Z",
				tokensBefore: 220000,
			},
		];
		writeFileSync(join(sessions, "m1.jsonl"), `${evs.map((e) => JSON.stringify(e)).join("\n")}\n`);

		const res = spawnSync("python3", [analyzerScript, workspace, sessions, evalOut], { encoding: "utf8" });
		assert.equal(res.status, 0, res.stderr);
		const tel = JSON.parse(readFileSync(join(evalOut, "telemetry.json"), "utf8"));
		assert.deepEqual(tel.milestones.m1.timeBreakdown, {
			llmSeconds: 6,
			testVerifySeconds: 0,
			buildCheckSeconds: 0,
			subagentSeconds: 120,
			hookSeconds: 15,
			compactionSeconds: 25,
			otherToolSeconds: 0,
			totalTrackedSeconds: 166,
		});
		assert.equal(tel.milestones.m1.topGaps[0].to, "toolResult(run_subagent)");
	});
});

await test("boundary-guard and role-guard use quote-aware shell parsing and allow biome format --write", async () => {
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	const { default: roleGuard } = await import(`${EXTENSIONS_DIR}role-guard.ts`);
	const starterPolicy = JSON.parse(
		readFileSync(join(SCRIPTS_DIR, "../starter/harness-policy.json"), "utf8"),
	);

	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/a.ts"), "export const a = 1;\n");
		writePolicy(dir, {
			boundary: {
				sourceGlobs: ["src/**"],
				checkCommand: "npm run check",
				verifyCommand: "npm run verify",
				maskedPipeCommands: ["playwright test"],
				bypassPatterns: ["(?:^|&&|\\|\\||[;&|]\\s*)\\s*(?:npx\\s+)?svelte-check\\b"],
			},
		});
		const { pi, handlers } = createMockPi();
		boundaryGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		// Quoted regex alternation inside playwright -g must NOT trigger maskedPipe.
		const quotedGrep = await fire(
			handlers,
			"tool_call",
			{
				toolName: "bash",
				toolCallId: "q1",
				input: {
					command: 'npm run build && npx playwright test tests/e2e/movement.spec.ts -g "reduced motion|crossfade"',
				},
			},
			ctx,
		);
		assert.equal(quotedGrep, undefined, "quoted regex | inside -g must not trigger maskedPipe");

		// Quoted pattern inside grep must NOT trigger raw bypass.
		const quotedBypass = await fire(
			handlers,
			"tool_call",
			{
				toolName: "bash",
				toolCallId: "q2",
				input: { command: 'grep -E "svelte-check|tsc" package.json' },
			},
			ctx,
		);
		assert.equal(quotedBypass, undefined, "quoted svelte-check in grep must not trigger raw bypass");

		// Actual unquoted pipe after playwright -g "a|b" MUST still block as maskedPipe.
		const realPipe = await fire(
			handlers,
			"tool_call",
			{
				toolName: "bash",
				toolCallId: "q3",
				input: {
					command: 'npx playwright test tests/e2e/a.spec.ts -g "a|b" | tail -20',
				},
			},
			ctx,
		);
		assert.equal(realPipe?.block, true, "real unquoted pipe on playwright test must block as maskedPipe");
		assert.match(realPipe.reason, /piped without `set -o pipefail`/);

		// biome format --write mutating src/a.ts must be allowed without sourceMutation flag.
		await fire(
			handlers,
			"tool_call",
			{ toolName: "bash", toolCallId: "q4", input: { command: "npx biome format --write src/a.ts" } },
			ctx,
		);
		writeFileSync(join(dir, "src/a.ts"), "export const a = 2;\n");
		const fmtRes = await fire(
			handlers,
			"tool_result",
			{
				toolName: "bash",
				toolCallId: "q4",
				input: { command: "npx biome format --write src/a.ts" },
				content: [{ type: "text", text: "formatted" }],
			},
			ctx,
		);
		assert.equal(fmtRes, undefined, "biome format --write must be whitelisted");
	});

	// role-guard must allow grep/rg auditing playwright.config.* while still blocking real & bash -c invocations.
	const saved = {
		HARNESS_ROLE: process.env.HARNESS_ROLE,
		HARNESS_ROLE_FORBID_COMMANDS: process.env.HARNESS_ROLE_FORBID_COMMANDS,
	};
	try {
		process.env.HARNESS_ROLE = "code-review";
		process.env.HARNESS_ROLE_FORBID_COMMANDS = JSON.stringify(
			starterPolicy.workflow.codeReview.forbidCommandPatterns,
		);
		await withWorkspace(async (dir) => {
			const { pi, handlers } = createMockPi();
			roleGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);

			const allowGrep = await fire(
				handlers,
				"tool_call",
				{
					toolName: "bash",
					input: {
						command: 'git diff HEAD~1..HEAD --name-only | grep -E "package.json|playwright|biome|tsconfig"',
					},
				},
				ctx,
			);
			assert.equal(allowGrep, undefined, "grep -E with |playwright inside quotes must be allowed");

			const allowRg = await fire(
				handlers,
				"tool_call",
				{
					toolName: "bash",
					input: {
						command: "git diff --name-only HEAD~1..HEAD | rg '(^|/)(package.json|playwright.config.ts)'",
					},
				},
				ctx,
			);
			assert.equal(allowRg, undefined, "rg with |playwright.config.ts inside single quotes must be allowed");

			const blockDirect = await fire(
				handlers,
				"tool_call",
				{ toolName: "bash", input: { command: 'npx playwright test -g "a|b"' } },
				ctx,
			);
			assert.equal(blockDirect?.block, true, "direct playwright invocation must stay blocked");

			const blockSubshell = await fire(
				handlers,
				"tool_call",
				{ toolName: "bash", input: { command: 'bash -c "npx playwright test"' } },
				ctx,
			);
			assert.equal(blockSubshell?.block, true, "bash -c wrapped playwright invocation must stay blocked");
		});
	} finally {
		if (saved.HARNESS_ROLE === undefined) delete process.env.HARNESS_ROLE;
		else process.env.HARNESS_ROLE = saved.HARNESS_ROLE;
		if (saved.HARNESS_ROLE_FORBID_COMMANDS === undefined) {
			delete process.env.HARNESS_ROLE_FORBID_COMMANDS;
		} else {
			process.env.HARNESS_ROLE_FORBID_COMMANDS = saved.HARNESS_ROLE_FORBID_COMMANDS;
		}
	}
});

await test("milestone-settle injects full 8KB RFC/review without 3KB clipping and boundary-guard blocks writes to open-blockers.json", async () => {
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	const prevRole = process.env.HARNESS_ROLE;
	delete process.env.HARNESS_ROLE;
	try {
		await withWorkspace(async (dir) => {
			mkdirSync(join(dir, ".harness"), { recursive: true });
			const rfcBody = `${"A".repeat(5000)}\nTAIL_INVARIANT_MARKER\n`;
			const revBody = `${"B".repeat(4500)}\nTAIL_REVIEW_MARKER\n`;
			writeFileSync(join(dir, ".harness/rfc.md"), rfcBody);
			writeFileSync(join(dir, ".harness/rfc-review.md"), revBody);
			writeFileSync(
				join(dir, ".harness/open-blockers.json"),
				JSON.stringify({
					milestone: "m1",
					items: [{ milestone: "m1", source: "code-review", id: "REV-1", location: "a.ts:1", description: "fix" }],
				}),
			);
			writePolicy(dir, {
				handoff: { path: ".harness/handoff.md" },
				boundary: { readOnlyPaths: [".harness/open-blockers.json"] },
				workflow: { rfcReview: { enabled: true } },
			});
			const { pi, handlers } = createMockPi();
			milestoneSettle(pi);
			boundaryGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);
			const entry = await fire(handlers, "before_agent_start", {}, ctx);
			const text = entry?.message?.content ?? "";
			assert.match(text, /TAIL_INVARIANT_MARKER/, "full 5KB RFC must not be clipped at 3KB");
			assert.match(text, /TAIL_REVIEW_MARKER/, "full 4.5KB RFC review must not be clipped at 3KB");
			assert.match(text, /do not re-derive the full architecture from scratch/i);
			assert.match(text, /Do not edit or clear `\.harness\/open-blockers\.json` manually/);

			const blockedWrite = await fire(
				handlers,
				"tool_call",
				{ toolName: "write", input: { path: ".harness/open-blockers.json", content: "{}" } },
				ctx,
			);
			assert.equal(blockedWrite?.block, true, "Builder writes to .harness/open-blockers.json must be blocked");

			const blockedAbs = await fire(
				handlers,
				"tool_call",
				{ toolName: "edit", input: { path: join(dir, ".harness/open-blockers.json") } },
				ctx,
			);
			assert.equal(blockedAbs?.block, true, "Absolute-path edits to .harness/open-blockers.json must be blocked");
		});
	} finally {
		if (prevRole !== undefined) process.env.HARNESS_ROLE = prevRole;
	}
});

await test("loop-guard nudges after 4 consecutive failing runs of the same test target across edits and resets on pass", async () => {
	const { default: loopGuard } = await import(`${EXTENSIONS_DIR}loop-guard.ts`);
	await withWorkspace(async (dir) => {
		const { pi, handlers } = createMockPi();
		loopGuard(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const runTest = (command, isError) =>
			fire(
				handlers,
				"tool_result",
				{
					toolName: "bash",
					input: { command },
					isError,
					content: [{ type: "text", text: isError ? "FAIL" : "PASS" }],
				},
				ctx,
			);

		// 3 failures interspersed with edits and non-test bash commands stay quiet.
		assert.equal(
			await runTest('npx playwright test tests/e2e/economy.spec.ts -g "starbase rent"', true),
			undefined,
		);
		await fire(handlers, "tool_result", editResult("tests/e2e/economy.spec.ts", false), ctx);
		assert.equal(
			await runTest('npx playwright test tests/e2e/economy.spec.ts -g "starbase rent" --workers=2', true),
			undefined,
		);
		await runTest("git status -s", false);
		assert.equal(
			await runTest('npx playwright test tests/e2e/economy.spec.ts -g "starbase rent" --reporter=list 2>&1 | tail -20', true),
			undefined,
		);

		// 4th consecutive failure on the normalized target triggers Attack-the-Premise nudge.
		const fourth = await runTest(
			'npx playwright test tests/e2e/economy.spec.ts -g "starbase rent" --workers=1',
			true,
		);
		assert.ok(fourth, "4th consecutive failing run of same test target must trigger nudge");
		assert.match(fourth.content.map((c) => c.text).join("\n"), /4 consecutive failing run\(s\)/);
		assert.match(fourth.content.map((c) => c.text).join("\n"), /Attack the premise/);

		// Passing run resets the streak.
		assert.equal(
			await runTest('npx playwright test tests/e2e/economy.spec.ts -g "starbase rent"', false),
			undefined,
		);
		assert.equal(
			await runTest('npx playwright test tests/e2e/economy.spec.ts -g "starbase rent"', true),
			undefined,
		);
	});
});

await test("consolidate-blockers carries minor QA advisories into open-advisories.json and milestone-settle + boundary-guard inject and protect them", async () => {
	const consolidateScript = join(SCRIPTS_DIR, "consolidate-blockers.mjs");
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	const prevRole = process.env.HARNESS_ROLE;
	const prevRem = process.env.HARNESS_REMEDIATION;
	delete process.env.HARNESS_ROLE;
	delete process.env.HARNESS_REMEDIATION;
	try {
		await withWorkspace(async (dir) => {
			mkdirSync(join(dir, ".harness"), { recursive: true });
			writeFileSync(
				join(dir, ".harness/qa-report.json"),
				JSON.stringify({
					schema_version: 1,
					role: "exploratory_qa",
					verdict: "pass",
					summary: "pass with polish notes",
					defects: [
						{
							id: "QA-1",
							severity: "minor",
							viewport: "mobile",
							symptom: "Tile labels touch right border at 390px",
							steps_to_reproduce: ["open board"],
							expected: "padded",
							observed: "0px padding",
							evidence: "mobile-01.png",
						},
					],
				}),
			);

			// Carry with total=0 clears open-blockers.json but persists open-advisories.json
			const carryRes = spawnSync(process.execPath, [consolidateScript, "carry", dir, "3", "0"], {
				encoding: "utf8",
			});
			assert.equal(carryRes.status, 0, carryRes.stderr);
			assert.equal(existsSync(join(dir, ".harness/open-blockers.json")), false);
			const adv = JSON.parse(readFileSync(join(dir, ".harness/open-advisories.json"), "utf8"));
			assert.equal(adv.milestone, "m3");
			assert.equal(adv.items.length, 1);
			assert.equal(adv.items[0].id, "QA-1");

			// Builder entry receives open advisories and boundary-guard blocks overwrites
			writePolicy(dir, {
				handoff: { path: ".harness/handoff.md" },
				boundary: { readOnlyPaths: [".harness/open-advisories.json"] },
			});
			const { pi, handlers } = createMockPi();
			milestoneSettle(pi);
			boundaryGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);
			const entry = await fire(handlers, "before_agent_start", {}, ctx);
			assert.match(entry?.message?.content ?? "", /\[harness open advisories\]/);
			assert.match(entry?.message?.content ?? "", /Tile labels touch right border at 390px/);

			const blockedAdv = await fire(
				handlers,
				"tool_call",
				{ toolName: "write", input: { path: ".harness/open-advisories.json", content: "{}" } },
				ctx,
			);
			assert.equal(blockedAdv?.block, true, "Builder writes to .harness/open-advisories.json must be blocked");

			// Remediation session skips open advisories
			process.env.HARNESS_REMEDIATION = "1";
			await fire(handlers, "session_start", {}, ctx);
			const remEntry = await fire(handlers, "before_agent_start", {}, ctx);
			assert.equal(
				(remEntry?.message?.content ?? "").includes("[harness open advisories]"),
				false,
				"remediation session must skip open advisories",
			);

			// Carry clears open-advisories.json once minor QA defects are gone
			writeFileSync(
				join(dir, ".harness/qa-report.json"),
				JSON.stringify({ schema_version: 1, role: "exploratory_qa", verdict: "pass", summary: "clean", defects: [] }),
			);
			const clearRes = spawnSync(process.execPath, [consolidateScript, "carry", dir, "4", "0"], {
				encoding: "utf8",
			});
			assert.equal(clearRes.status, 0, clearRes.stderr);
			assert.equal(existsSync(join(dir, ".harness/open-advisories.json")), false);
		});
	} finally {
		if (prevRole !== undefined) process.env.HARNESS_ROLE = prevRole;
		if (prevRem !== undefined) process.env.HARNESS_REMEDIATION = prevRem;
		else delete process.env.HARNESS_REMEDIATION;
	}
});

await test("starter policy uses biome lint in inner loop, excludes tests from max-file-loc, and screenshot.mjs selects entry CTAs", async () => {
	const starterDir = join(SCRIPTS_DIR, "../starter");
	const starterPolicy = JSON.parse(readFileSync(join(starterDir, "harness-policy.json"), "utf8"));
	assert.match(starterPolicy.verification.command, /\bbiome lint\b/);
	assert.match(starterPolicy.verification.command, /--error-on-warnings/);
	assert.match(starterPolicy.verification.command, /\bcheck-ratchet\.mjs\s+check\s+\./);
	assert.doesNotMatch(starterPolicy.verification.command, /\bbiome check\b/);

	// Verify biome lint stays quiet on format-only diffs while catching real lint warnings/errors.
	const biomeBin = join(starterDir, "node_modules/.bin/biome");
	assert.ok(existsSync(biomeBin), "starter biome binary must be installed");
	const fmtProbe = join(starterDir, "src/lib/__biome_lint_probe__.ts");
	try {
		// Space-indented (fails biome format) but lint-clean
		writeFileSync(fmtProbe, "export function add(a: number, b: number): number {\n  return a + b;\n}\n");
		const lintClean = spawnSync(
			biomeBin,
			["lint", "--no-errors-on-unmatched", "--error-on-warnings", fmtProbe],
			{ cwd: starterDir, encoding: "utf8" },
		);
		assert.equal(lintClean.status, 0, `biome lint must pass format-only diff: ${lintClean.stdout} ${lintClean.stderr}`);

		// Unused variable must fail biome lint with --error-on-warnings
		writeFileSync(fmtProbe, "export function add(a: number, b: number): number {\n  const unused = 1;\n  return a + b;\n}\n");
		const lintBad = spawnSync(
			biomeBin,
			["lint", "--no-errors-on-unmatched", "--error-on-warnings", fmtProbe],
			{ cwd: starterDir, encoding: "utf8" },
		);
		assert.notEqual(lintBad.status, 0, "biome lint must fail on real lint warning/error");
	} finally {
		rmSync(fmtProbe, { force: true });
	}

	// max-file-loc ratchet excludes **/*.test.* and **/*.spec.* while still capping production files.
	const locMetric = starterPolicy.ratchet.metrics.find((m) => m.id === "max-file-loc");
	assert.ok(locMetric && Array.isArray(locMetric.exclude));
	assert.ok(locMetric.exclude.includes("**/*.test.*"));
	assert.ok(locMetric.exclude.includes("**/*.spec.*"));
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/big.test.ts"), "export const x = 1;\n".repeat(700));
		writeFileSync(join(dir, "src/small.ts"), "export const y = 1;\n");
		writePolicy(dir, { ratchet: { metrics: [locMetric] } });
		const okRes = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], { encoding: "utf8" });
		assert.equal(okRes.status, 0, `test file >600 LOC must not fail max-file-loc: ${okRes.stdout} ${okRes.stderr}`);

		writeFileSync(join(dir, "src/big.ts"), "export const z = 1;\n".repeat(650));
		const badRes = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], { encoding: "utf8" });
		assert.notEqual(badRes.status, 0, "production file >600 LOC must fail max-file-loc");
	});

	// starter/scripts/screenshot.mjs entry CTA selection skips help and toggles.
	const { selectEntryCandidate } = await import(join(starterDir, "scripts/screenshot.mjs"));
	assert.deepEqual(
		selectEntryCandidate(
			[
				{ label: "How to Play" },
				{ label: "Quick Start", role: "switch" },
				{ label: "Launch Match" },
			],
			starterPolicy.runtimeProbe,
		),
		{ index: 2, label: "Launch Match" },
	);
	assert.equal(
		selectEntryCandidate([{ label: "Help" }, { label: "Quick Start", hasAriaChecked: true }], starterPolicy.runtimeProbe),
		null,
	);
});

await test("starter lint, CSS, determinism, architecture, and ratchet rules catch v4 defect patterns", async () => {
	const starterDir = join(SCRIPTS_DIR, "../starter");
	const starterPolicy = JSON.parse(readFileSync(join(starterDir, "harness-policy.json"), "utf8"));
	const eslintBin = join(starterDir, "node_modules/.bin/eslint");
	const biomeBin = join(starterDir, "node_modules/.bin/biome");
	assert.ok(existsSync(eslintBin) && existsSync(biomeBin));

	const tsconfig = JSON.parse(readFileSync(join(starterDir, "tsconfig.json"), "utf8"));
	assert.equal(tsconfig.compilerOptions.noUncheckedIndexedAccess, true);

	const probes = [
		join(starterDir, "src/lib/__lint_probe_catch__.ts"),
		join(starterDir, "src/lib/engine/__lint_probe_rng__.ts"),
		join(starterDir, "src/lib/__lint_probe_style__.css"),
		join(starterDir, "tests/e2e/__lint_probe_e2e__.spec.ts"),
	];
	try {
		mkdirSync(join(starterDir, "src/lib/engine"), { recursive: true });
		// 1. Comment-only empty catch block, console.log, enum, and @ts-ignore in src/
		writeFileSync(
			probes[0],
			"// @ts-ignore\nexport enum Mode { A }\nexport function risky(fn: () => void): void {\n\ttry {\n\t\tfn();\n\t} catch {\n\t\t// silently swallowed\n\t}\n\tconsole.log('debug');\n}\n",
		);
		const catchRes = spawnSync(eslintBin, ["--max-warnings=0", probes[0]], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(catchRes.status, 0, "empty catch, console, enum, and @ts-ignore must fail eslint");
		assert.match(catchRes.stdout, /empty catch block/i);
		assert.match(catchRes.stdout, /no-console/);
		assert.match(catchRes.stdout, /TypeScript `enum`/);
		assert.match(catchRes.stdout, /ban-ts-comment/);

		// 2. Math.random(), Date.now(), and browser globals inside pure engine
		writeFileSync(
			probes[1],
			"export function roll(): number {\n\tconst w = window.innerWidth;\n\treturn w + Math.floor(Math.random() * 6) + (Date.now() % 1);\n}\n",
		);
		const engineRes = spawnSync(eslintBin, ["--max-warnings=0", probes[1]], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(engineRes.status, 0, "Math.random/Date.now/window in engine must fail eslint");
		assert.match(engineRes.stdout, /no-restricted-properties/);
		assert.match(engineRes.stdout, /no-restricted-globals/);
		assert.match(engineRes.stdout, /zero browser globals/);

		// 3. Duplicate CSS property caught by Biome CSS linter
		writeFileSync(
			probes[2],
			".dot {\n\tbox-shadow: 0 0 0 transparent;\n\tbox-shadow: 0 0 10px cyan;\n}\n",
		);
		const cssRes = spawnSync(biomeBin, ["lint", "--error-on-warnings", probes[2]], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(cssRes.status, 0, "duplicate CSS property must fail biome lint");
		assert.match(`${cssRes.stdout}\n${cssRes.stderr}`, /noDuplicateProperties/);

		// 4. One-shot expect(await ...), waitForTimeout, performance.now, and test.skip in tests/e2e/
		writeFileSync(
			probes[3],
			"import { expect, test } from '@playwright/test';\ntest.skip('bad', async ({ page }) => {\n\tconst t = performance.now();\n\tawait page.waitForTimeout(10);\n\texpect(await page.locator('#a').getAttribute('data-x')).toBe(String(t));\n});\n",
		);
		const e2eRes = spawnSync(eslintBin, ["--max-warnings=0", probes[3]], {
			cwd: starterDir,
			encoding: "utf8",
		});
		assert.notEqual(e2eRes.status, 0, "non-retrying assertions, waitForTimeout, performance.now, and test.skip must fail eslint");
		assert.match(e2eRes.stdout, /web-first retrying assertions/i);
		assert.match(e2eRes.stdout, /Do not leave \.skip, \.only, or \.fixme/);
		assert.match(e2eRes.stdout, /waitForTimeout/);
		assert.match(e2eRes.stdout, /no-restricted-properties/);
	} finally {
		for (const p of probes) rmSync(p, { force: true });
	}

	// 5. Monotonic ratchet check (ts-escapes)
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src/lib"), { recursive: true });
		writeFileSync(
			join(dir, "src/lib/escape.ts"),
			"// @ts-expect-error bypass\nexport const x = (1 as unknown as string);\n",
		);
		const tsEscapeMetric = starterPolicy.ratchet.metrics.find((m) => m.id === "ts-escapes");
		writePolicy(dir, { ratchet: { metrics: [tsEscapeMetric] } });
		const ratchetRes = spawnSync(process.execPath, [RATCHET_SCRIPT, "check", dir], { encoding: "utf8" });
		assert.notEqual(ratchetRes.status, 0);
		assert.match(ratchetRes.stdout, /ts-escapes: 2 exceeds ratchet ceiling 0/);
	});
});

await test("probe-runtime-ux and consolidate-blockers promote policy blockingChecks into deduplicated hard failures", async () => {
	const { summarizeProbeReport, formatProbeSummaryMd, parseBlockingChecks } = await import(
		RUNTIME_PROBE_SCRIPT
	);
	const { collectConsolidatedBlockers } = await import(join(SCRIPTS_DIR, "consolidate-blockers.mjs"));

	assert.deepEqual(parseBlockingChecks(["undersizedTouch", "bogus"], "signal"), ["undersizedTouch"]);
	assert.deepEqual(parseBlockingChecks(["overlap"], "blocking").sort(), ["a11y", "overlap"]);

	const baseReport = {
		minTouchTargetPx: 44,
		accessibilityMode: "signal",
		pageErrors: [],
		consoleErrors: [],
		viewports: {
			mobile: {
				width: 390,
				height: 844,
				touch: true,
				initialAudit: {
					horizontalOverflow: false,
					occludedControls: [],
					undersizedTouchTargets: [{ label: "Quick Start", width: 36, height: 20 }],
					overlappingControls: [
						{ a: "HUMAN", b: "Start Match", overlapRatio: 0.96 },
						{ a: "EdgeA", b: "EdgeB", overlapRatio: 0.1 },
					],
					a11yViolations: [
						{ id: "label-content-name-mismatch", help: "visible text not in accessible name", nodesCount: 4 },
					],
				},
				steps: [
					{
						label: "Tap",
						audit: {
							horizontalOverflow: false,
							undersizedTouchTargets: [{ label: "Quick Start", width: 36, height: 20 }],
							overlappingControls: [{ a: "Start Match", b: "HUMAN", overlapRatio: 0.96 }],
						},
					},
				],
				flows: [
					{
						name: "active-board",
						dialogEscapeCheck: { hadOpenDialog: true, dismissed: false },
						steps: [],
					},
				],
				reload: { ok: true, audit: { horizontalOverflow: false } },
				filmstrip: [],
			},
		},
	};

	// Without blockingChecks (legacy signal mode): all 4 stay advisories.
	const signalSummary = summarizeProbeReport(baseReport);
	assert.equal(signalSummary.hardFailures, 0);
	assert.equal(signalSummary.advisories, 5); // 2 overlaps + 1 touch + 1 a11y + 1 dialogEsc

	// With blockingChecks enabled and maxOverlapRatio 0.25: 0.96 overlap, touch, a11y, and dialogEscape promote; 0.1 overlap stays advisory.
	const blockingReport = {
		...baseReport,
		accessibilityMode: "blocking",
		blockingChecks: ["a11y", "undersizedTouch", "overlap", "dialogEscapeBlocked"],
		maxOverlapRatio: 0.25,
	};
	const hardSummary = summarizeProbeReport(blockingReport);
	assert.equal(hardSummary.a11yBlocking, 1);
	assert.equal(hardSummary.touchBlocking, 1);
	assert.equal(hardSummary.overlapBlocking, 1);
	assert.equal(hardSummary.dialogEscapeBlocking, 1);
	assert.equal(hardSummary.hardFailures, 4);
	assert.equal(hardSummary.advisories, 1); // only the 0.10 overlap below threshold

	const md = formatProbeSummaryMd({ ...blockingReport, summary: hardSummary });
	assert.match(
		md,
		/Hard failures: \*\*4\*\* .*a11yBlocking=1, touchBlocking=1, overlapBlocking=1, dialogEscapeBlocking=1/,
	);

	// consolidate-blockers deduplicates repeated touch/overlap hits across steps into 4 distinct items.
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, ".harness/qa-probe"), { recursive: true });
		writeFileSync(join(dir, ".harness/qa-probe/report.json"), JSON.stringify(blockingReport));
		const consolidated = collectConsolidatedBlockers(dir, "m4");
		assert.equal(consolidated.summary.probeHard, 4);
		const ids = consolidated.items.map((i) => i.id).sort();
		assert.deepEqual(ids, [
			"A11Y_label-content-name-mismatch",
			"CONTROL_OVERLAP",
			"DIALOG_ESCAPE_BLOCKED",
			"UNDERSIZED_TOUCH",
		]);
		assert.ok(
			consolidated.probeHardLines.some((l) => l.includes('undersized touch target [mobile]') && l.includes("36x20px")),
		);
		assert.ok(
			consolidated.probeHardLines.some((l) => l.includes('overlapping controls [mobile]') && l.includes("0.96")),
		);
		assert.ok(
			consolidated.probeHardLines.some((l) => l.includes('dialog Escape blocked [mobile]') && l.includes("active-board")),
		);
	});
});

await test("boundary-guard enforces policy readOnlyPaths and consolidate-blockers surfaces protectedConfigGlobs diffs", async () => {
	const { default: boundaryGuard } = await import(`${EXTENSIONS_DIR}boundary-guard.ts`);
	const consolidateScript = join(SCRIPTS_DIR, "consolidate-blockers.mjs");
	const { collectProtectedConfigDiff, formatProtectedConfigDiffNote } = await import(consolidateScript);
	const prevRole = process.env.HARNESS_ROLE;
	delete process.env.HARNESS_ROLE;

	try {
		await withWorkspace(async (dir) => {
			mkdirSync(join(dir, ".harness/qa-probe"), { recursive: true });
			mkdirSync(join(dir, "src"), { recursive: true });
			writeFileSync(join(dir, ".harness/open-blockers.json"), '{"items":[{"id":"REV-1"}]}\n');
			writeFileSync(join(dir, ".harness/ratchet-baseline.json"), '{"metrics":{}}\n');
			writeFileSync(join(dir, ".harness/qa-probe/report.json"), '{"hardFailures":1}\n');
			writeFileSync(join(dir, "src/app.ts"), "export const v = 1;\n");
			writePolicy(dir, {
				boundary: {
					sourceGlobs: ["src/**"],
					readOnlyPaths: [
						".harness/open-blockers.json",
						".harness/ratchet-baseline.json",
						".harness/qa-probe/**",
					],
					protectedConfigGlobs: [
						"package.json",
						"eslint.config.*",
						"playwright.config.*",
						"harness-policy.json",
					],
				},
			});

			const { pi, handlers } = createMockPi();
			boundaryGuard(pi);
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);

			// 1. Direct edit/write to readOnlyPaths is blocked
			const blockRatchet = await fire(
				handlers,
				"tool_call",
				{ toolName: "write", input: { path: ".harness/ratchet-baseline.json", content: "{}" } },
				ctx,
			);
			assert.equal(blockRatchet?.block, true, "write to .harness/ratchet-baseline.json must be blocked");

			const blockProbe = await fire(
				handlers,
				"tool_call",
				{ toolName: "edit", input: { path: ".harness/qa-probe/report.json" } },
				ctx,
			);
			assert.equal(blockProbe?.block, true, "edit to .harness/qa-probe/** must be blocked");

			// Normal src/ edit is allowed
			const allowSrc = await fire(
				handlers,
				"tool_call",
				{ toolName: "edit", toolCallId: "ok-edit", input: { path: "src/app.ts" } },
				ctx,
			);
			assert.equal(allowSrc, undefined);

			// 2. Bash mutation (and deletion!) of readOnlyPaths is flagged
			await fire(
				handlers,
				"tool_call",
				{ toolName: "bash", toolCallId: "ro-del", input: { command: "rm -f .harness/open-blockers.json" } },
				ctx,
			);
			rmSync(join(dir, ".harness/open-blockers.json"));
			const flaggedDel = await fire(
				handlers,
				"tool_result",
				{
					toolName: "bash",
					toolCallId: "ro-del",
					input: { command: "rm -f .harness/open-blockers.json" },
					content: [{ type: "text", text: "ok" }],
				},
				ctx,
			);
			assert.ok(flaggedDel, "deleting a readOnlyPaths file via bash must be flagged");
			assert.match(flaggedDel.content.map((c) => c.text).join("\n"), /\.harness\/open-blockers\.json/);

			// 3. collectProtectedConfigDiff / CLI config-diff reports only matched gate/config diffs
			const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
			writeFileSync(join(dir, "eslint.config.js"), "export default [];\n");
			writeFileSync(join(dir, "playwright.config.ts"), "export default { workers: 4 };\n");
			git("init", "-b", "main");
			git("config", "user.name", "Test");
			git("config", "user.email", "t@example.com");
			git("config", "commit.gpgsign", "false");
			git("add", "-A");
			git("commit", "-m", "base");
			const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();

			// Only src/ change -> empty note
			writeFileSync(join(dir, "src/app.ts"), "export const v = 2;\n");
			git("add", "src/app.ts");
			git("commit", "-m", "src only");
			assert.deepEqual(collectProtectedConfigDiff(dir, baseSha).changes, []);
			assert.equal(formatProtectedConfigDiffNote(dir, baseSha), "");

			// Touch protected config files -> surfaced via API and CLI
			writeFileSync(join(dir, "playwright.config.ts"), "export default { workers: 2 };\n");
			writeFileSync(join(dir, "eslint.config.js"), "export default [{ rules: {} }];\n");
			git("add", "playwright.config.ts", "eslint.config.js");
			git("commit", "-m", "touch gate configs");
			const diffRes = collectProtectedConfigDiff(dir, baseSha);
			assert.deepEqual(
				diffRes.changes.map((c) => c.path).sort(),
				["eslint.config.js", "playwright.config.ts"],
			);
			const cliRes = spawnSync(process.execPath, [consolidateScript, "config-diff", dir, baseSha], {
				encoding: "utf8",
			});
			assert.equal(cliRes.status, 0, cliRes.stderr);
			assert.match(cliRes.stdout, /Protected gate\/config file\(s\) changed/);
			assert.match(cliRes.stdout, /`M` `eslint\.config\.js`/);
			assert.match(cliRes.stdout, /`M` `playwright\.config\.ts`/);
		});

		// 4. Verify run-milestone.sh syntax and config-diff hook
		const scriptPath = join(SCRIPTS_DIR, "run-milestone.sh");
		const syntax = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
		assert.equal(syntax.status, 0, syntax.stderr);
		assert.match(readFileSync(scriptPath, "utf8"), /consolidate-blockers\.mjs" config-diff/);
	} finally {
		if (prevRole !== undefined) process.env.HARNESS_ROLE = prevRole;
	}
});

await test("milestone-settle skips tree hashing on unrelated bash commands while caching declared defect checks", async () => {
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	await withWorkspace(async (dir) => {
		const git = (...args) =>
			execFileSync("git", args, { cwd: dir, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();
		git("init", "-b", "main");
		git("config", "user.name", "Test");
		git("config", "user.email", "test@example.com");
		git("config", "commit.gpgsign", "false");
		writeFileSync(join(dir, "defects.json"), `${JSON.stringify([{ id: "D-1", check: "npm test" }])}\n`);
		writePolicy(dir, {
			completion: { gates: ["npm run verify"], requireCleanTree: false, reuseVerifiedTree: true },
			defects: { registry: "defects.json" },
		});
		git("add", "-A");
		git("commit", "-m", "init");

		const { pi, handlers, execCalls } = createMockPi();
		milestoneSettle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		// Unrelated bash command succeeds before an edit to defects.json adds it later:
		// because it wasn't a declared defect check when run, it must NOT be cached.
		await fire(
			handlers,
			"tool_result",
			{ toolName: "bash", input: { command: "echo unrelated" }, isError: false, content: [] },
			ctx,
		);
		// Now run the actual declared defect check ("npm test") — this MUST be cached.
		await fire(
			handlers,
			"tool_result",
			{ toolName: "bash", input: { command: "npm test" }, isError: false, content: [] },
			ctx,
		);

		// Add the unrelated command to defects.json AFTER it ran (tree unchanged? no, defects.json changed,
		// so let's also verify directly: re-run "npm test" after updating defects.json -> cached, while "echo unrelated" runs).
		writeFileSync(
			join(dir, "defects.json"),
			`${JSON.stringify([
				{ id: "D-1", check: "npm test" },
				{ id: "D-2", check: "echo later" },
			])}\n`,
		);
		await fire(
			handlers,
			"tool_result",
			{ toolName: "bash", input: { command: "npm test" }, isError: false, content: [] },
			ctx,
		);
		await fire(
			handlers,
			"tool_result",
			{ toolName: "bash", input: { command: "npm run verify" }, isError: false, content: [] },
			ctx,
		);

		execCalls.length = 0;
		const res = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(res, undefined);
		const ranCmds = execCalls.map((c) => c.args.join(" "));
		assert.ok(
			ranCmds.some((c) => c.includes("echo later")),
			`expected unverified defect check to run, got: ${JSON.stringify(ranCmds)}`,
		);
		assert.equal(
			ranCmds.some((c) => c.includes("npm test")),
			false,
			`expected cached defect check to be skipped, got: ${JSON.stringify(ranCmds)}`,
		);
	});
});

await test("subagent.ts enforces per-session maxCallsPerSession cap and resets on session_start", async () => {
	const { default: subagentExt } = await import(`${EXTENSIONS_DIR}subagent.ts`);
	const prevBin = process.env.HARNESS_PI_BIN;
	const prevDepth = process.env.HARNESS_SUBAGENT_DEPTH;
	const prevCap = process.env.HARNESS_SUBAGENT_MAX_CALLS;
	delete process.env.HARNESS_SUBAGENT_DEPTH;
	delete process.env.HARNESS_SUBAGENT_MAX_CALLS;
	try {
		await withWorkspace(async (dir) => {
			const fakePi = join(dir, "fake-pi.sh");
			writeFileSync(fakePi, '#!/usr/bin/env bash\necho "subagent ok"\n');
			chmodSync(fakePi, 0o755);
			process.env.HARNESS_PI_BIN = fakePi;
			writePolicy(dir, { subagent: { maxCallsPerSession: 2 } });

			const { pi, handlers, tools } = createMockPi();
			subagentExt(pi);
			const tool = tools.get("run_subagent");
			const ctx = makeContext(dir);
			await fire(handlers, "session_start", {}, ctx);

			const r1 = await tool.execute("c1", { task: "first" }, new AbortController().signal, undefined, ctx);
			assert.equal(r1.isError, undefined);
			const r2 = await tool.execute("c2", { task: "second" }, new AbortController().signal, undefined, ctx);
			assert.equal(r2.isError, undefined);
			const r3 = await tool.execute("c3", { task: "third" }, new AbortController().signal, undefined, ctx);
			assert.equal(r3.details?.refused, "callLimit");
			assert.match(r3.content[0].text, /session call cap \(2\) reached/);

			// Fresh session resets counter
			await fire(handlers, "session_start", {}, ctx);
			const r4 = await tool.execute("c4", { task: "fresh" }, new AbortController().signal, undefined, ctx);
			assert.equal(r4.isError, undefined);
		});
	} finally {
		if (prevBin === undefined) delete process.env.HARNESS_PI_BIN;
		else process.env.HARNESS_PI_BIN = prevBin;
		if (prevDepth === undefined) delete process.env.HARNESS_SUBAGENT_DEPTH;
		else process.env.HARNESS_SUBAGENT_DEPTH = prevDepth;
		if (prevCap === undefined) delete process.env.HARNESS_SUBAGENT_MAX_CALLS;
		else process.env.HARNESS_SUBAGENT_MAX_CALLS = prevCap;
	}
});

await test("milestone-settle enforces defects.maxEntries and defects.forbidCheckPatterns while grandfathering baseline entries", async () => {
	const { default: milestoneSettle } = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	await withWorkspace(async (dir) => {
		// Pre-existing baseline entry with playwright test is grandfathered
		writeFileSync(
			join(dir, "defects.json"),
			`${JSON.stringify([{ id: "D-OLD", check: "npx playwright test tests/e2e/legacy.spec.ts" }])}\n`,
		);
		writePolicy(dir, {
			defects: {
				registry: "defects.json",
				maxEntries: 2,
				forbidCheckPatterns: ["\\bplaywright\\s+test\\b", "\\btest:e2e\\b"],
			},
		});
		const { pi, handlers } = createMockPi();
		milestoneSettle(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		// Baseline alone passes
		assert.equal(await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx), undefined);

		// Adding a new entry with forbidden playwright pattern fails
		writeFileSync(
			join(dir, "defects.json"),
			`${JSON.stringify([
				{ id: "D-OLD", check: "npx playwright test tests/e2e/legacy.spec.ts" },
				{ id: "D-BAD", check: "npx playwright test tests/e2e/new.spec.ts" },
			])}\n`,
		);
		const forbidRes = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(forbidRes?.continue, true);
		assert.match(forbidRes.entries[0].content, /D-BAD.*forbidden pattern/);

		// Exceeding maxEntries fails
		writeFileSync(
			join(dir, "defects.json"),
			`${JSON.stringify([
				{ id: "D-OLD", check: "npx playwright test tests/e2e/legacy.spec.ts" },
				{ id: "D-2", check: "npx vitest run a.test.ts" },
				{ id: "D-3", check: "npx vitest run b.test.ts" },
			])}\n`,
		);
		const capRes = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(capRes?.continue, true);
		assert.match(capRes.entries[0].content, /3 entries \(policy limit: 2\)/);
	});
});

await test("probe-runtime-ux and consolidate-blockers promote collapsedCanvas via single collectProbeHardItems source", async () => {
	const { collectProbeHardItems, summarizeProbeReport, formatProbeSummaryMd } = await import(
		RUNTIME_PROBE_SCRIPT
	);
	const { collectConsolidatedBlockers } = await import(join(SCRIPTS_DIR, "consolidate-blockers.mjs"));

	const report = {
		blockingChecks: ["collapsedCanvas"],
		viewports: {
			desktop: {
				width: 1440,
				height: 900,
				touch: false,
				initialAudit: {
					horizontalOverflow: false,
					canvasHealth: [{ rectW: 300, rectH: 150, parentW: 1200, parentH: 800, isCollapsed: true, isBlank: false }],
				},
				steps: [],
				flows: [],
				reload: { ok: true, audit: null },
				filmstrip: [],
			},
		},
		pageErrors: [],
		consoleErrors: [],
	};
	const summary = summarizeProbeReport(report);
	assert.equal(summary.collapsedCanvasBlocking, 1);
	assert.equal(summary.hardFailures, 1);
	assert.equal(summary.advisories, 0);
	assert.match(formatProbeSummaryMd({ ...report, summary }), /collapsedCanvasBlocking=1/);

	const items = collectProbeHardItems(report);
	assert.equal(items.length, 1);
	assert.equal(items[0].id, "COLLAPSED_CANVAS");

	await withWorkspace((dir) => {
		mkdirSync(join(dir, ".harness/qa-probe"), { recursive: true });
		writeFileSync(
			join(dir, ".harness/qa-probe/report.json"),
			`${JSON.stringify({ ...report, summary, hardFailureItems: items }, null, 2)}\n`,
		);
		const consolidated = collectConsolidatedBlockers(dir, "m5");
		assert.equal(consolidated.summary.probeHard, 1);
		assert.equal(consolidated.items[0].id, "COLLAPSED_CANVAS");
	});
});

await test("verification-loop.ts catches ratchet violations immediately on turn_end when chained in verification.command", async () => {
	const vMod = await import(`${EXTENSIONS_DIR}verification-loop.ts`);
	await withWorkspace(async (dir) => {
		mkdirSync(join(dir, "src"), { recursive: true });
		writeFileSync(join(dir, "src/ok.ts"), "export const ok = 1;\n");
		writePolicy(dir, {
			verification: {
				command: `"${process.execPath}" "${RATCHET_SCRIPT}" check .`,
				trigger: "turn_end",
				watch: ["src/**"],
			},
			ratchet: {
				metrics: [
					{
						id: "max-file-loc",
						kind: "max-file-lines",
						include: ["src/**"],
						softFloor: 10,
						hardMax: 10,
					},
				],
			},
		});

		const { pi, handlers } = createMockPi((command, args, options) => {
			const res = spawnSync(command, args, { cwd: options?.cwd ?? dir, encoding: "utf8" });
			return {
				stdout: res.stdout ?? "",
				stderr: res.stderr ?? "",
				code: res.status ?? 1,
				killed: false,
				truncated: false,
			};
		});
		vMod.default(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		// Clean edit -> silent at turn_end
		await fire(handlers, "tool_result", editResult("src/ok.ts"), ctx);
		const cleanTurn = await fire(handlers, "turn_end", { entries: [] }, ctx);
		assert.equal(cleanTurn, undefined, "clean ratchet edit must stay silent at turn_end");

		// Oversized edit -> surfaces ratchet failure immediately at turn_end
		writeFileSync(join(dir, "src/ok.ts"), "export const ok = 1;\n".repeat(15));
		await fire(handlers, "tool_result", editResult("src/ok.ts"), ctx);
		const failTurn = await fire(handlers, "turn_end", { entries: [] }, ctx);
		assert.ok(failTurn?.entries?.length === 1, "expected turn_end verification-loop entry on ratchet violation");
		assert.equal(failTurn.entries[0].customType, "verification-loop");
		assert.match(failTurn.entries[0].content, /max-file-loc/);
	});
});

await test("probe-runtime-ux formats hard failure lines and starter wires builder-probe + evidenceWatch", async () => {
	const { formatProbeHardFailureLines } = await import(RUNTIME_PROBE_SCRIPT);
	assert.deepEqual(formatProbeHardFailureLines([], "/tmp/probe"), []);
	const lines = formatProbeHardFailureLines(
		[
			{ id: "TOUCH", location: "mobile", description: "small", briefLine: "undersized touch target [mobile]: btn" },
			{ id: "A11Y", location: "desktop", description: "bad aria", briefLine: "" },
			{ id: "OVERLAP", location: "tablet", description: "banner", briefLine: "overlapping controls [tablet]" },
		],
		"/tmp/probe",
		2,
	);
	assert.deepEqual(lines, [
		"  - undersized touch target [mobile]: btn",
		"  - [A11Y] desktop: bad aria",
		"  - ... (1 more in /tmp/probe/summary.md)",
	]);

	const starterPolicy = JSON.parse(readFileSync(join(SCRIPTS_DIR, "../starter/harness-policy.json"), "utf8"));
	assert.ok(
		starterPolicy.completion.gates.includes("probe-runtime-ux.mjs . .harness/builder-probe --fail-on-hard"),
		"starter completion.gates must include builder-owned probe-runtime-ux --fail-on-hard",
	);
	assert.ok(
		starterPolicy.boundary.maskedPipeCommands.includes("probe-runtime-ux.mjs"),
		"starter boundary.maskedPipeCommands must guard probe-runtime-ux.mjs",
	);
	assert.ok(
		Array.isArray(starterPolicy.completion.evidenceWatch) && starterPolicy.completion.evidenceWatch.length > 0,
		"starter completion.evidenceWatch must guard screenshot freshness",
	);
	const runMilestoneSrc = readFileSync(join(SCRIPTS_DIR, "run-milestone.sh"), "utf8");
	assert.match(runMilestoneSrc, /\.harness\/builder-probe/, "run-milestone.sh must clear .harness/builder-probe");
});

await test("milestone-settle rejects stale evidence older than watched files and passes once refreshed", async () => {
	const settleMod = await import(`${EXTENSIONS_DIR}milestone-settle.ts`);
	await withWorkspace(async (dir) => {
		gitInitRepo(dir, {
			"src/app.css": "body { color: white; }\n",
			"README.md": "docs\n",
		});
		writePolicy(dir, {
			completion: {
				gates: [],
				requireCleanTree: false,
				evidence: [".harness/review/desktop.png"],
				evidenceWatch: ["src/**"],
				maxContinuations: 2,
			},
		});
		mkdirSync(join(dir, ".harness/review"), { recursive: true });
		const evidencePath = join(dir, ".harness/review/desktop.png");
		const cssPath = join(dir, "src/app.css");
		const readmePath = join(dir, "README.md");
		writeFileSync(evidencePath, "png-bytes");

		const nowSec = Math.floor(Date.now() / 1000);
		// Evidence older than watched src/app.css by 10s -> stale violation
		utimesSync(evidencePath, nowSec - 10, nowSec - 10);
		utimesSync(cssPath, nowSec, nowSec);

		const { pi, handlers } = createMockPi();
		settleMod.default(pi);
		const ctx = makeContext(dir);
		await fire(handlers, "session_start", {}, ctx);

		const staleRes = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(staleRes?.continue, true, "stale evidence should block settle");
		assert.match(staleRes.entries[0].content, /stale evidence \.harness\/review\/desktop\.png: older than modified watched file src\/app\.css/);

		// Refresh evidence newer than src/app.css; touch unwatched README.md even newer -> must pass
		utimesSync(evidencePath, nowSec + 5, nowSec + 5);
		utimesSync(readmePath, nowSec + 20, nowSec + 20);
		const freshRes = await fire(handlers, "agent_before_settle", { outcome: "completed", entries: [] }, ctx);
		assert.equal(freshRes, undefined, "refreshed evidence should settle even when unwatched files are newer");
	});
});

await test("lsp.ts auto-surfaces error diagnostics on turn_end after edits, stays silent on clean/warning/disabled/missing server", async () => {
	const lspMod = await import(`${EXTENSIONS_DIR}lsp.ts`);
	await withWorkspace(async (dir) => {
		const mockServerPath = join(dir, "mock-auto-lsp.mjs");
		const srcFile = join(dir, "sample.ts");
		writeFileSync(srcFile, "export const ok = 1;\n");
		writeFileSync(
			mockServerPath,
			`function send(obj) {
	const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...obj }), "utf8");
	const header = Buffer.from("Content-Length: " + body.length + "\\r\\n\\r\\n", "ascii");
	process.stdout.write(Buffer.concat([header, body]));
}
let buf = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
	buf = Buffer.concat([buf, chunk]);
	while (true) {
		const end = buf.indexOf("\\r\\n\\r\\n");
		if (end === -1) return;
		const hdr = buf.subarray(0, end).toString("ascii");
		const m = /Content-Length:\\s*(\\d+)/i.exec(hdr);
		if (!m) { buf = buf.subarray(end + 4); continue; }
		const len = Number.parseInt(m[1], 10);
		if (buf.length < end + 4 + len) return;
		const msg = JSON.parse(buf.subarray(end + 4, end + 4 + len).toString("utf8"));
		buf = buf.subarray(end + 4 + len);
		if (msg.method === "initialize") {
			send({ id: msg.id, result: { capabilities: {} } });
		} else if (msg.method === "textDocument/didOpen" || msg.method === "textDocument/didChange") {
			const uri = msg.params.textDocument.uri;
			const text = msg.method === "textDocument/didOpen" ? msg.params.textDocument.text : msg.params.contentChanges[0].text;
			const diags = [];
			if (text.includes("WARN")) {
				diags.push({ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 4 } }, severity: 2, code: "W1", source: "mock", message: "Unused hint" });
			}
			if (text.includes("ERR")) {
				diags.push({ range: { start: { line: 0, character: 2 }, end: { line: 0, character: 5 } }, severity: 1, code: "TS2304", source: "mock", message: "Cannot find name" });
			}
			send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: diags } });
		} else if (msg.method === "shutdown") {
			send({ id: msg.id, result: null });
		} else if (msg.method === "exit") {
			process.exit(0);
		}
	}
});
`,
		);
		writePolicy(dir, {
			lsp: {
				timeoutSeconds: 10,
				diagnosticsWaitMs: 1000,
				servers: [{ id: "mock", extensions: [".ts"], command: process.execPath, args: [mockServerPath] }],
			},
		});

		const prevEnv = process.env.HARNESS_LSP_TOOLS;
		delete process.env.HARNESS_LSP_TOOLS;
		const { pi, handlers } = createMockPi();
		lspMod.default(pi);
		if (prevEnv !== undefined) process.env.HARNESS_LSP_TOOLS = prevEnv;
		const ctx = makeContext(dir);

		// Clean edit -> silent
		await fire(handlers, "tool_result", editResult("sample.ts"), ctx);
		assert.equal(await fire(handlers, "turn_end", { entries: [] }, ctx), undefined);

		// Warning-only edit -> silent (autoDiagnostics surfaces errors only)
		writeFileSync(srcFile, "// WARN\nexport const ok = 1;\n");
		await fire(handlers, "tool_result", editResult("sample.ts"), ctx);
		assert.equal(await fire(handlers, "turn_end", { entries: [] }, ctx), undefined);

		// Error edit -> emits lsp-diagnostics custom message
		writeFileSync(srcFile, "// ERR\nexport const ok = 1;\n");
		await fire(handlers, "tool_result", editResult("sample.ts"), ctx);
		const errTurn = await fire(handlers, "turn_end", { entries: [] }, ctx);
		assert.equal(errTurn?.entries?.length, 1);
		assert.equal(errTurn.entries[0].customType, "lsp-diagnostics");
		assert.match(errTurn.entries[0].content, /sample\.ts:1:3 error \(TS2304\): \[mock\] Cannot find name/);

		// Failed edit (isError=true) or unmatched extension -> skipped
		await fire(handlers, "tool_result", editResult("sample.ts", true), ctx);
		await fire(handlers, "tool_result", editResult("README.md", false), ctx);
		assert.equal(await fire(handlers, "turn_end", { entries: [] }, ctx), undefined);

		await fire(handlers, "session_shutdown", {}, ctx);

		// autoDiagnostics: false -> silent even on error
		writePolicy(dir, {
			lsp: {
				autoDiagnostics: false,
				servers: [{ id: "mock", extensions: [".ts"], command: process.execPath, args: [mockServerPath] }],
			},
		});
		await fire(handlers, "session_start", {}, ctx);
		await fire(handlers, "tool_result", editResult("sample.ts"), ctx);
		assert.equal(await fire(handlers, "turn_end", { entries: [] }, ctx), undefined);

		// Missing binary -> degrades silently on turn_end
		writePolicy(dir, {
			lsp: {
				autoDiagnostics: true,
				servers: [{ id: "missing", extensions: [".ts"], command: "nonexistent-lsp-xyz" }],
			},
		});
		await fire(handlers, "session_start", {}, ctx);
		await fire(handlers, "tool_result", editResult("sample.ts"), ctx);
		assert.equal(await fire(handlers, "turn_end", { entries: [] }, ctx), undefined);
		await fire(handlers, "session_shutdown", {}, ctx);
	});
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
