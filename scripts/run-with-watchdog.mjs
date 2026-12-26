#!/usr/bin/env node
/**
 * run-with-watchdog.mjs — run a command with both an activity-based idle
 * timeout and a large hard wall-clock ceiling, killing the entire child
 * process group on expiry.
 *
 * Generic, project-agnostic utility for long-running agent sessions on shared
 * local hardware where steady slow progress (or LLM compaction) must be
 * tolerated while truly stuck/idle runs are cleaned up promptly.
 *
 * Usage:
 *   run-with-watchdog.mjs --hard <secs> --idle <secs> [--poll-ms <ms>] [--watch <path>]... -- <cmd> [args...]
 *
 * Exit code: child's exit code on completion, 124 on idle/hard timeout, 2 on usage error.
 */
import { spawn } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_POLL_MS = 5000;
const KILL_GRACE_MS = 3000;

function parseArgs(argv) {
	let hard = 0;
	let idle = 0;
	let pollMs = DEFAULT_POLL_MS;
	const watches = [];
	const cmd = [];

	let i = 0;
	for (; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--") {
			cmd.push(...argv.slice(i + 1));
			break;
		}
		if (arg === "--hard") {
			hard = Number(argv[++i]);
		} else if (arg === "--idle") {
			idle = Number(argv[++i]);
		} else if (arg === "--poll-ms") {
			pollMs = Number(argv[++i]);
		} else if (arg === "--watch") {
			const val = argv[++i];
			if (!val) return { error: "missing value for --watch" };
			watches.push(val);
		} else if (arg === "-h" || arg === "--help") {
			return { help: true };
		} else {
			return { error: `unknown option: ${arg} (use -- before the command)` };
		}
	}

	if (!Number.isFinite(hard) || hard < 0) return { error: "--hard must be a non-negative number" };
	if (!Number.isFinite(idle) || idle < 0) return { error: "--idle must be a non-negative number" };
	if (!Number.isFinite(pollMs) || pollMs < 20) return { error: "--poll-ms must be >= 20" };
	if (cmd.length === 0) return { error: "missing command after --" };
	return { hard, idle, pollMs, watches, cmd };
}

function statSignature(path) {
	try {
		const st = statSync(path);
		return `${st.mtimeMs}:${st.size}`;
	} catch {
		return "";
	}
}

function killGroup(pid, signal) {
	if (!pid) return;
	try {
		process.kill(-pid, signal);
	} catch {
		// process group already exited
	}
}

function main(argv) {
	const parsed = parseArgs(argv);
	if (parsed.help) {
		console.log(
			"Usage: run-with-watchdog.mjs --hard <secs> --idle <secs> [--poll-ms <ms>] [--watch <path>]... -- <cmd> [args...]",
		);
		return Promise.resolve(0);
	}
	if (parsed.error) {
		console.error(`run-with-watchdog: ${parsed.error}`);
		return Promise.resolve(2);
	}

	return new Promise((resolveExit) => {
		const startMs = Date.now();
		let lastActivityMs = startMs;
		const lastSigs = new Map();
		for (const p of parsed.watches) {
			lastSigs.set(p, statSignature(p));
		}

		const child = spawn(parsed.cmd[0], parsed.cmd.slice(1), {
			stdio: "inherit",
			detached: true,
		});

		let timedOut = false;
		let finished = false;
		let killTimer;

		const terminate = (reason) => {
			if (finished || timedOut) return;
			timedOut = true;
			console.error(`[watchdog] ${reason}`);
			killGroup(child.pid, "SIGTERM");
			killTimer = setTimeout(() => {
				killGroup(child.pid, "SIGKILL");
			}, KILL_GRACE_MS);
			killTimer.unref();
		};

		const onSignal = (sig) => {
			killGroup(child.pid, sig);
		};
		process.on("SIGINT", onSignal);
		process.on("SIGTERM", onSignal);

		const pollTimer = setInterval(() => {
			if (finished || timedOut) return;
			const now = Date.now();

			if (parsed.watches.length > 0) {
				let changed = false;
				for (const p of parsed.watches) {
					const sig = statSignature(p);
					if (sig !== lastSigs.get(p)) {
						lastSigs.set(p, sig);
						if (sig !== "") changed = true;
					}
				}
				if (changed) {
					lastActivityMs = now;
				}
			}

			if (parsed.hard > 0 && now - startMs >= parsed.hard * 1000) {
				terminate(`hard wall-clock ceiling reached after ${Math.round((now - startMs) / 1000)}s (limit ${parsed.hard}s)`);
				return;
			}
			if (parsed.idle > 0 && parsed.watches.length > 0 && now - lastActivityMs >= parsed.idle * 1000) {
				terminate(`idle timeout after ${Math.round((now - lastActivityMs) / 1000)}s with no activity (limit ${parsed.idle}s)`);
			}
		}, parsed.pollMs);
		pollTimer.unref();

		const cleanup = () => {
			finished = true;
			clearInterval(pollTimer);
			if (killTimer) clearTimeout(killTimer);
			process.off("SIGINT", onSignal);
			process.off("SIGTERM", onSignal);
		};

		child.on("error", (err) => {
			cleanup();
			console.error(`run-with-watchdog: failed to spawn '${parsed.cmd[0]}': ${err.message}`);
			resolveExit(127);
		});

		child.on("close", (code) => {
			cleanup();
			const finish = () => {
				if (timedOut) {
					resolveExit(124);
				} else {
					resolveExit(typeof code === "number" ? code : 1);
				}
			};
			// Always terminate surviving grandchildren in the owned detached process group.
			let groupAlive = false;
			if (child.pid) {
				try {
					process.kill(-child.pid, 0);
					groupAlive = true;
				} catch {
					groupAlive = false;
				}
			}
			if (!groupAlive) {
				finish();
				return;
			}
			if (timedOut) {
				killGroup(child.pid, "SIGKILL");
				finish();
				return;
			}
			killGroup(child.pid, "SIGTERM");
			setTimeout(() => {
				killGroup(child.pid, "SIGKILL");
				finish();
			}, 250);
		});
	});
}

const isEntrypoint = (() => {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
})();

if (isEntrypoint) {
	main(process.argv.slice(2)).then((code) => {
		process.exitCode = code;
	});
}
