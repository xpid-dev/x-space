/**
 * Generic subagent tool — offloads isolated, context-heavy tasks to a fresh Pi worker.
 *
 * Project-agnostic across Node/Bun/TS/JS repositories (no framework or domain
 * assumptions). Intended uses:
 *   - Inspecting screenshots/PNGs against design docs without bloating parent context
 *   - Running noisy test/E2E commands and triaging failures or traces
 *   - Reading multiple files or running web research to answer one focused question
 *
 * Env contract:
 *   HARNESS_SUBAGENT_DEPTH     current nesting depth (refuses spawn when >= 1)
 *   HARNESS_SUBAGENT_MAX_MODE  optional ceiling ("readonly" rejects "readwrite")
 *   HARNESS_SUBAGENT_MAX_IMAGES  optional per-subagent image cap (default 10)
 *   HARNESS_PI_BIN             optional Pi executable override (default "pi")
 *   HARNESS_AGENT_DIR          optional Pi agent dir (defaults to /tmp/pi-agent if present)
 *   BENCH_PROVIDER             optional provider passed to child --provider
 *   BENCH_MODEL_ID             optional model ID passed to child --model
 */
import { spawn } from "node:child_process";
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { TSchema } from "typebox";

const DEFAULT_TIMEOUT_SECONDS = 600;
const MIN_TIMEOUT_SECONDS = 30;
const MAX_TIMEOUT_SECONDS = 1800;
const MAX_OUTPUT_CHARS = 16_000;
const SIGKILL_GRACE_MS = 5_000;
const SUBAGENTS_DIR = ".harness/subagents";
// Model gateways cap how many images one request may carry (Corona6 rejects a
// request above 16). A worker that opens more images than the cap allows dies
// mid-flight on an HTTP 400 after minutes of wasted work, so the tool refuses
// the oversized batch up front and the caller fans it out instead.
const DEFAULT_MAX_IMAGES_PER_SUBAGENT = 10;
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".bmp"]);

type SubagentMode = "readonly" | "readwrite";
type SubagentThinking = "low" | "medium" | "high";

interface SubagentParams {
	task: string;
	mode?: SubagentMode;
	files?: string[];
	thinking?: SubagentThinking;
	timeoutSeconds?: number;
}

const SUBAGENT_PARAMETERS = {
	type: "object",
	required: ["task"],
	properties: {
		task: {
			type: "string",
			description:
				"Self-contained instructions for the subagent (it has zero access to parent conversation history).",
		},
		mode: {
			description: "Permission mode for the worker (default: 'readonly').",
			anyOf: [
				{ type: "string", const: "readonly" },
				{ type: "string", const: "readwrite" },
			],
		},
		files: {
			type: "array",
			description:
				"Optional workspace-relative file paths (including PNG screenshots) to inspect. At most " +
				`${DEFAULT_MAX_IMAGES_PER_SUBAGENT} images per call; split larger reviews into per-flow batches and call once per batch.`,
			items: { type: "string" },
		},
		thinking: {
			description: "Thinking level for the worker (default: 'medium').",
			anyOf: [
				{ type: "string", const: "low" },
				{ type: "string", const: "medium" },
				{ type: "string", const: "high" },
			],
		},
		timeoutSeconds: {
			type: "number",
			description: `Wall-clock timeout in seconds (${MIN_TIMEOUT_SECONDS}-${MAX_TIMEOUT_SECONDS}, default: ${DEFAULT_TIMEOUT_SECONDS}).`,
			minimum: MIN_TIMEOUT_SECONDS,
			maximum: MAX_TIMEOUT_SECONDS,
		},
	},
} as unknown as TSchema;

// Session ids must be reserved in-process before spawning a worker: child pi
// processes create their session file asynchronously, so scanning the directory
// alone lets concurrent run_subagent calls pick the same id and collide (EEXIST).
const reservedSessionFiles = new Map<string, Set<string>>();

function allocateSessionId(dir: string): string {
	mkdirSync(dir, { recursive: true });
	const dirKey = resolve(dir);
	let reserved = reservedSessionFiles.get(dirKey);
	if (!reserved) {
		reserved = new Set<string>();
		reservedSessionFiles.set(dirKey, reserved);
	}
	let maxNum = 0;
	const note = (entry: string) => {
		const match = /^subagent-(\d+)\.jsonl$/.exec(entry);
		if (!match) return;
		const num = Number.parseInt(match[1], 10);
		if (Number.isFinite(num) && num > maxNum) maxNum = num;
	};
	try {
		for (const entry of readdirSync(dir)) note(entry);
	} catch {
		// Directory just created or unreadable; start at 001.
	}
	for (const entry of reserved) note(entry);
	let next = maxNum + 1;
	let sessionFile: string;
	do {
		sessionFile = `subagent-${String(next).padStart(3, "0")}.jsonl`;
		next += 1;
	} while (reserved.has(sessionFile) || existsSync(join(dir, sessionFile)));
	reserved.add(sessionFile);
	return sessionFile.slice(0, -".jsonl".length);
}

function appendIndexEntry(
	dir: string,
	entry: Record<string, unknown>,
): void {
	try {
		mkdirSync(dir, { recursive: true });
		appendFileSync(join(dir, "index.jsonl"), `${JSON.stringify(entry)}\n`, "utf8");
	} catch {
		// Telemetry logging is best-effort.
	}
}

function truncateOutput(text: string, sessionRelPath: string): string {
	if (text.length <= MAX_OUTPUT_CHARS) return text;
	return (
		`${text.slice(0, MAX_OUTPUT_CHARS)}\n\n` +
		`[output truncated at ${MAX_OUTPUT_CHARS} characters; full session: ${sessionRelPath}]`
	);
}

function isImagePath(path: string): boolean {
	const dot = path.lastIndexOf(".");
	if (dot < 0) return false;
	return IMAGE_EXTENSIONS.has(path.slice(dot).toLowerCase());
}

function resolveImageCap(): number {
	const raw = Number.parseInt(process.env.HARNESS_SUBAGENT_MAX_IMAGES ?? "", 10);
	return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_IMAGES_PER_SUBAGENT;
}

function buildWorkerPrompt(
	task: string,
	files: string[] | undefined,
	mode: SubagentMode,
	imageCap: number,
): string {
	const parts = [
		"You are an isolated subagent with zero access to the parent conversation history.",
		mode === "readonly"
			? "Your permissions are READ-ONLY: do not modify, create, or delete repository files."
			: "You may edit files strictly as needed to complete the task.",
		"",
		"## Task",
		task.trim(),
	];
	const cleanFiles = (files ?? []).map((f) => f.trim()).filter((f) => f !== "");
	if (cleanFiles.length > 0) {
		parts.push("", "## Files to inspect");
		for (const f of cleanFiles) parts.push(`- ${f}`);
	}
	const imageCount = cleanFiles.filter(isImagePath).length;
	if (imageCount > 0) {
		parts.push(
			"",
			"## Image review contract",
			`This batch carries ${imageCount} image(s) and covers one flow, screen, or viewport. The cap is ${imageCap} per worker.`,
			"Inspect exactly the listed images. Do not open, glob, capture, or re-read any other screenshot:",
			"opening more images than the cap allows fails the whole request and loses this batch's findings.",
			"Report findings per image, and state explicitly which flows or viewports this batch does NOT",
			"cover, so the caller can dispatch a separate worker for each one.",
		);
	}
	parts.push(
		"",
		"## Output contract",
		"Return a concise, high-signal final answer covering findings, exact file/line references or root cause, and verification results (if any). Do not dump raw logs or repeat full file contents.",
	);
	return parts.join("\n");
}

function killProcessGroup(pid: number | undefined, signal: NodeJS.Signals): void {
	if (!pid || pid <= 0) return;
	try {
		process.kill(-pid, signal);
	} catch {
		try {
			process.kill(pid, signal);
		} catch {
			// Process already exited.
		}
	}
}

function runWorker(options: {
	bin: string;
	args: string[];
	cwd: string;
	env: NodeJS.ProcessEnv;
	timeoutMs: number;
	signal: AbortSignal | undefined;
}): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean; aborted: boolean; error?: string }> {
	return new Promise((resolve) => {
		let stdout = "";
		let stderr = "";
		let timedOut = false;
		let aborted = false;
		let settled = false;
		let killTimer: ReturnType<typeof setTimeout> | undefined;

		const child = spawn(options.bin, options.args, {
			cwd: options.cwd,
			env: options.env,
			detached: true,
			stdio: ["ignore", "pipe", "pipe"],
		});

		const terminate = () => {
			killProcessGroup(child.pid, "SIGTERM");
			if (!killTimer) {
				killTimer = setTimeout(() => killProcessGroup(child.pid, "SIGKILL"), SIGKILL_GRACE_MS);
				killTimer.unref?.();
			}
		};

		const timeoutTimer = setTimeout(() => {
			timedOut = true;
			terminate();
		}, options.timeoutMs);
		timeoutTimer.unref?.();

		const onAbort = () => {
			aborted = true;
			terminate();
		};
		if (options.signal) {
			if (options.signal.aborted) {
				onAbort();
			} else {
				options.signal.addEventListener("abort", onAbort, { once: true });
			}
		}

		const finish = (result: { exitCode: number | null; error?: string }) => {
			if (settled) return;
			settled = true;
			clearTimeout(timeoutTimer);
			if (killTimer) clearTimeout(killTimer);
			options.signal?.removeEventListener("abort", onAbort);
			resolve({
				exitCode: result.exitCode,
				stdout,
				stderr,
				timedOut,
				aborted,
				...(result.error ? { error: result.error } : {}),
			});
		};

		child.stdout?.on("data", (chunk: Buffer) => {
			stdout += chunk.toString("utf8");
		});
		child.stderr?.on("data", (chunk: Buffer) => {
			stderr += chunk.toString("utf8");
		});
		child.on("error", (err) => {
			finish({ exitCode: null, error: err.message });
		});
		child.on("close", (code) => {
			finish({ exitCode: code });
		});
	});
}

export default function subagentExtension(pi: ExtensionAPI) {
	const extDir = dirname(fileURLToPath(import.meta.url));

	pi.registerTool({
		name: "run_subagent",
		label: "Run Subagent",
		description:
			"Spawn a fresh, isolated Pi worker for a single focused task without parent conversation history. " +
			"Returns only the worker's concise final output while keeping raw logs, file dumps, and screenshot PNGs out of your main context. " +
			"Defaults to mode='readonly' (edit/write disabled and role-guard enforced).",
		promptSnippet:
			"Offload isolated screenshot review, noisy test/trace triage, or multi-file research to a fresh-context worker",
		promptGuidelines: [
			"Use run_subagent (mode='readonly') for isolated, context-heavy tasks that do not need full conversation history: (1) inspecting screenshots/PNGs against design docs so image bytes stay out of main context, (2) running noisy test/E2E commands and triaging failures or traces, and (3) reading multiple files or running web research to answer one focused question.",
			"Prefer mode='readonly' unless file edits are explicitly required, and always make `task` self-contained with exact paths and acceptance criteria because the subagent cannot see your conversation history.",
			`A worker carries at most ${DEFAULT_MAX_IMAGES_PER_SUBAGENT} images (override: HARNESS_SUBAGENT_MAX_IMAGES). Partition screenshots into batches of no more than that many, each batch covering one flow, screen, or viewport, and dispatch one run_subagent per batch; combine the per-batch findings yourself. Oversized batches are refused before any worker starts.`,
		],
		parameters: SUBAGENT_PARAMETERS,
		async execute(_toolCallId, rawParams, signal, _onUpdate, ctx) {
			const params = rawParams as SubagentParams;
			const depth = Number.parseInt(process.env.HARNESS_SUBAGENT_DEPTH ?? "0", 10);
			if (Number.isFinite(depth) && depth >= 1) {
				return {
					content: [
						{
							type: "text",
							text: "run_subagent refused: maximum subagent nesting depth (1) reached.",
						},
					],
					details: { refused: "depth" },
				};
			}

			const mode: SubagentMode = params.mode ?? "readonly";
			const maxMode = (process.env.HARNESS_SUBAGENT_MAX_MODE ?? "").trim();
			if (maxMode === "readonly" && mode === "readwrite") {
				return {
					content: [
						{
							type: "text",
							text: "This read-only role may only invoke run_subagent with mode='readonly'.",
						},
					],
					details: { refused: "maxMode" },
				};
			}

			const task = params.task.trim();
			if (!task) {
				return {
					content: [{ type: "text", text: "run_subagent: `task` must be a non-empty string." }],
					details: { refused: "emptyTask" },
				};
			}

			const imageCap = resolveImageCap();
			const imageFiles = (params.files ?? [])
				.map((f) => f.trim())
				.filter((f) => f !== "" && isImagePath(f));
			if (imageFiles.length > imageCap) {
				return {
					content: [
						{
							type: "text",
							text:
								`run_subagent refused: this batch lists ${imageFiles.length} images, above the ` +
								`per-subagent cap of ${imageCap}. One worker cannot review more than ${imageCap} ` +
								"images in a single request.\n\n" +
								`Split the review into independent batches of at most ${imageCap} images and call ` +
								"run_subagent once per batch. Group each batch around a single flow, screen, or " +
								"viewport so every worker reviews one coherent thing, then combine the per-batch " +
								"findings yourself.",
						},
					],
					details: { refused: "imageBatch", imageCount: imageFiles.length, imageCap },
				};
			}

			const thinking: SubagentThinking = params.thinking ?? "medium";
			const timeoutSeconds = Math.min(
				Math.max(Math.round(params.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS), MIN_TIMEOUT_SECONDS),
				MAX_TIMEOUT_SECONDS,
			);

			const subagentsDir = join(ctx.cwd, SUBAGENTS_DIR);
			const sessionId = allocateSessionId(subagentsDir);
			const sessionFile = `${sessionId}.jsonl`;
			const sessionPath = join(subagentsDir, sessionFile);
			const sessionRelPath = `${SUBAGENTS_DIR}/${sessionFile}`;

			const bin = process.env.HARNESS_PI_BIN?.trim() || "pi";
			const agentDirEnv = process.env.HARNESS_AGENT_DIR?.trim();
			const agentDir = agentDirEnv || (existsSync("/tmp/pi-agent") ? "/tmp/pi-agent" : "");

			const args: string[] = [];
			if (agentDir) args.push("--agent-dir", agentDir);
			args.push(
				"--approve",
				"--no-skills",
				"--no-prompt-templates",
				"--no-themes",
				"--no-mcp",
				"--no-context-files",
				"--no-extensions",
			);

			const loopGuard = join(extDir, "loop-guard.ts");
			if (existsSync(loopGuard)) args.push("-e", loopGuard);
			const webSearch = join(extDir, "web-search.ts");
			if (existsSync(webSearch)) args.push("-e", webSearch);

			const childEnv: NodeJS.ProcessEnv = {
				...process.env,
				HARNESS_SUBAGENT_DEPTH: "1",
			};

			if (mode === "readonly") {
				args.push("--exclude-tools", "edit,write");
				const roleGuard = join(extDir, "role-guard.ts");
				if (existsSync(roleGuard)) args.push("-e", roleGuard);
				childEnv.HARNESS_ROLE = "subagent-readonly";
				childEnv.HARNESS_ROLE_WRITE_ALLOWLIST = "";
				childEnv.HARNESS_ROLE_REQUIRED_ARTIFACT = "";
				childEnv.HARNESS_ROLE_MAX_CONTINUATIONS = "0";
			} else {
				delete childEnv.HARNESS_ROLE;
				delete childEnv.HARNESS_ROLE_WRITE_ALLOWLIST;
				delete childEnv.HARNESS_ROLE_REQUIRED_ARTIFACT;
				delete childEnv.HARNESS_ROLE_MAX_CONTINUATIONS;
			}

			const provider = process.env.BENCH_PROVIDER?.trim();
			const modelId = process.env.BENCH_MODEL_ID?.trim();
			if (provider && modelId) {
				args.push("--provider", provider, "--model", modelId);
			}

			args.push(
				"--thinking",
				thinking,
				"--session",
				sessionPath,
				"-p",
				buildWorkerPrompt(task, params.files, mode, imageCap),
			);

			const startedAt = Date.now();
			const run = await runWorker({
				bin,
				args,
				cwd: ctx.cwd,
				env: childEnv,
				timeoutMs: timeoutSeconds * 1000,
				signal,
			});
			const durationMs = Date.now() - startedAt;

			appendIndexEntry(subagentsDir, {
				id: sessionId,
				timestamp: new Date(startedAt).toISOString(),
				mode,
				thinking,
				exitCode: run.exitCode,
				timedOut: run.timedOut,
				aborted: run.aborted,
				durationMs,
				session: sessionRelPath,
				taskPreview: task.replace(/\s+/g, " ").slice(0, 160),
			});

			if (run.error) {
				return {
					content: [
						{
							type: "text",
							text: `run_subagent (${sessionId}) failed to launch: ${run.error}`,
						},
					],
					isError: true,
					details: { id: sessionId, mode, error: run.error, durationMs, session: sessionRelPath },
				};
			}

			if (run.timedOut) {
				const partial = (run.stdout || run.stderr).trim();
				const body = partial ? `\n\nPartial output:\n${truncateOutput(partial, sessionRelPath)}` : "";
				return {
					content: [
						{
							type: "text",
							text: `run_subagent (${sessionId}) timed out after ${timeoutSeconds}s and was terminated.${body}`,
						},
					],
					isError: true,
					details: { id: sessionId, mode, timedOut: true, durationMs, session: sessionRelPath },
				};
			}

			if (run.aborted) {
				return {
					content: [
						{
							type: "text",
							text: `run_subagent (${sessionId}) was aborted (session: ${sessionRelPath}).`,
						},
					],
					isError: true,
					details: { id: sessionId, mode, aborted: true, durationMs, session: sessionRelPath },
				};
			}

			const combined = (run.stdout.trim() || run.stderr.trim() || "(no output)").trim();
			const statusPrefix =
				run.exitCode === 0
					? `[subagent ${sessionId} | ${mode} | ${(durationMs / 1000).toFixed(1)}s]`
					: `[subagent ${sessionId} | ${mode} | exit ${run.exitCode} | ${(durationMs / 1000).toFixed(1)}s]`;

			return {
				content: [
					{
						type: "text",
						text: `${statusPrefix}\n${truncateOutput(combined, sessionRelPath)}`,
					},
				],
				...(run.exitCode !== 0 ? { isError: true } : {}),
				details: {
					id: sessionId,
					mode,
					thinking,
					exitCode: run.exitCode,
					durationMs,
					session: sessionRelPath,
				},
			};
		},
	});
}
