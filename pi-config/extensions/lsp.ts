import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ExtensionAPI, ExtensionContext, TurnEndEvent } from "@earendil-works/pi-coding-agent";
import type { TSchema } from "typebox";
import { getBoolean, getNumber, getSection, loadPolicy } from "./lib/policy.ts";

const DEFAULT_TIMEOUT_SECONDS = 20;
const DEFAULT_MAX_ITEMS = 40;
const DEFAULT_MAX_CHARS = 12_000;
const DEFAULT_DIAGNOSTICS_WAIT_MS = 1_200;
const DEFAULT_AUTO_DIAGNOSTICS_MAX_FILES = 5;
const SHUTDOWN_GRACE_MS = 1_000;

const ALL_TOOL_NAMES = [
	"lsp_diagnostics",
	"lsp_hover",
	"lsp_definition",
	"lsp_references",
	"lsp_symbols",
] as const;

const SYMBOL_KIND_NAMES: Record<number, string> = {
	1: "File",
	2: "Module",
	3: "Namespace",
	4: "Package",
	5: "Class",
	6: "Method",
	7: "Property",
	8: "Field",
	9: "Constructor",
	10: "Enum",
	11: "Interface",
	12: "Function",
	13: "Variable",
	14: "Constant",
	15: "String",
	16: "Number",
	17: "Boolean",
	18: "Array",
	19: "Object",
	20: "Key",
	21: "Null",
	22: "EnumMember",
	23: "Struct",
	24: "Event",
	25: "Operator",
	26: "TypeParameter",
};

const SEVERITY_NAMES: Record<number, string> = {
	1: "error",
	2: "warning",
	3: "info",
	4: "hint",
};

interface LspServerConfig {
	id: string;
	extensions: string[];
	command: string;
	args: string[];
}

interface LspConfig {
	timeoutSeconds: number;
	maxItems: number;
	maxChars: number;
	diagnosticsWaitMs: number;
	autoDiagnostics: boolean;
	autoDiagnosticsMaxFiles: number;
	servers: LspServerConfig[];
}

interface JsonRpcMessage {
	jsonrpc?: string;
	id?: number | string | null;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: { code?: number; message?: string; data?: unknown };
}

interface LspPosition {
	line: number;
	character: number;
}

interface LspRange {
	start: LspPosition;
	end: LspPosition;
}

interface LspDiagnostic {
	range: LspRange;
	severity?: number;
	code?: string | number;
	source?: string;
	message: string;
}

interface LspLocation {
	uri?: string;
	targetUri?: string;
	range?: LspRange;
	targetSelectionRange?: LspRange;
	targetRange?: LspRange;
}

interface LspDocumentSymbol {
	name: string;
	kind: number;
	detail?: string;
	range?: LspRange;
	selectionRange?: LspRange;
	location?: { uri: string; range: LspRange };
	children?: LspDocumentSymbol[];
}

interface PendingRequest {
	resolve: (result: unknown) => void;
	reject: (err: Error) => void;
	timer: NodeJS.Timeout;
}

interface OpenDocState {
	version: number;
	text: string;
}

function languageIdForExtension(ext: string): string {
	switch (ext.toLowerCase()) {
		case ".ts":
		case ".mts":
		case ".cts":
			return "typescript";
		case ".tsx":
			return "typescriptreact";
		case ".js":
		case ".mjs":
		case ".cjs":
			return "javascript";
		case ".jsx":
			return "javascriptreact";
		case ".svelte":
			return "svelte";
		case ".json":
			return "json";
		case ".css":
			return "css";
		case ".html":
			return "html";
		case ".go":
			return "go";
		case ".py":
			return "python";
		case ".rs":
			return "rust";
		default:
			return "plaintext";
	}
}

function parseEnabledTools(raw: string | undefined): Set<string> {
	if (raw === undefined || raw.trim() === "") return new Set(ALL_TOOL_NAMES);
	if (raw.trim().toLowerCase() === "none") return new Set();
	const allowed = new Set<string>();
	for (const part of raw.split(",")) {
		const name = part.trim();
		if (name !== "") allowed.add(name);
	}
	return allowed;
}

function parseLspConfig(cwd: string): { config: LspConfig | undefined; reason: string | undefined } {
	const loaded = loadPolicy(cwd);
	if (!loaded.policy) {
		return { config: undefined, reason: loaded.error ?? "no harness-policy.json" };
	}
	const section = getSection(loaded.policy, "lsp");
	if (!section) {
		return { config: undefined, reason: "no lsp section in harness-policy.json" };
	}
	const rawServers = section.servers;
	if (!Array.isArray(rawServers) || rawServers.length === 0) {
		return { config: undefined, reason: "lsp.servers is missing or empty" };
	}
	const servers: LspServerConfig[] = [];
	for (const entry of rawServers) {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
		const rec = entry as Record<string, unknown>;
		const id = typeof rec.id === "string" ? rec.id.trim() : "";
		const command = typeof rec.command === "string" ? rec.command.trim() : "";
		const extensions = Array.isArray(rec.extensions)
			? rec.extensions
					.filter((e): e is string => typeof e === "string" && e.trim() !== "")
					.map((e) => (e.startsWith(".") ? e.toLowerCase() : `.${e.toLowerCase()}`))
			: [];
		const args = Array.isArray(rec.args)
			? rec.args.filter((a): a is string => typeof a === "string")
			: [];
		if (id && command && extensions.length > 0) {
			servers.push({ id, extensions, command, args });
		}
	}
	if (servers.length === 0) {
		return { config: undefined, reason: "lsp.servers contains no valid server definitions" };
	}
	return {
		config: {
			timeoutSeconds: Math.max(1, getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS)),
			maxItems: Math.max(1, Math.floor(getNumber(section, "maxItems", DEFAULT_MAX_ITEMS))),
			maxChars: Math.max(200, Math.floor(getNumber(section, "maxChars", DEFAULT_MAX_CHARS))),
			diagnosticsWaitMs: Math.max(
				50,
				Math.floor(getNumber(section, "diagnosticsWaitMs", DEFAULT_DIAGNOSTICS_WAIT_MS)),
			),
			autoDiagnostics: getBoolean(section, "autoDiagnostics", true),
			autoDiagnosticsMaxFiles: Math.max(
				1,
				Math.floor(getNumber(section, "autoDiagnosticsMaxFiles", DEFAULT_AUTO_DIAGNOSTICS_MAX_FILES)),
			),
			servers,
		},
		reason: undefined,
	};
}

function truncateText(text: string, maxChars: number): string {
	if (text.length <= maxChars) return text;
	return `${text.slice(0, maxChars)}\n... [truncated at ${maxChars} chars]`;
}

function formatDiagnosticLine(rel: string, d: LspDiagnostic): string {
	const line1 = (d.range?.start.line ?? 0) + 1;
	const col1 = (d.range?.start.character ?? 0) + 1;
	const sev = SEVERITY_NAMES[d.severity ?? 1] ?? "info";
	const code = d.code !== undefined ? ` (${d.code})` : "";
	const src = d.source ? `[${d.source}] ` : "";
	return `${rel}:${line1}:${col1} ${sev}${code}: ${src}${d.message.replace(/\s+/g, " ").trim()}`;
}

function uriToRelPath(uri: string, cwd: string): string {
	try {
		const fsPath = uri.startsWith("file://") ? fileURLToPath(uri) : uri;
		const rel = relative(cwd, fsPath).replace(/\\/g, "/");
		return rel !== "" ? rel : fsPath;
	} catch {
		return uri;
	}
}

function formatHoverContents(contents: unknown): string {
	if (contents === null || contents === undefined) return "";
	if (typeof contents === "string") return contents;
	if (Array.isArray(contents)) {
		return contents
			.map((item) => formatHoverContents(item))
			.filter((s) => s.trim() !== "")
			.join("\n\n");
	}
	if (typeof contents === "object") {
		const rec = contents as Record<string, unknown>;
		if (typeof rec.value === "string") {
			if (typeof rec.language === "string" && rec.language !== "") {
				return `\`\`\`${rec.language}\n${rec.value}\n\`\`\``;
			}
			return rec.value;
		}
	}
	return "";
}

function flattenSymbols(
	symbols: LspDocumentSymbol[],
	depth = 0,
	out: {
		depth: number;
		name: string;
		kind: string;
		startLine: number;
		endLine: number;
		detail?: string;
	}[] = [],
) {
	for (const sym of symbols) {
		const range = sym.range ?? sym.selectionRange ?? sym.location?.range;
		const startLine = (range?.start.line ?? 0) + 1;
		const endLine = (range?.end.line ?? range?.start.line ?? 0) + 1;
		out.push({
			depth,
			name: sym.name,
			kind: SYMBOL_KIND_NAMES[sym.kind] ?? `Kind(${sym.kind})`,
			startLine,
			endLine,
			detail: sym.detail,
		});
		if (Array.isArray(sym.children) && sym.children.length > 0) {
			flattenSymbols(sym.children, depth + 1, out);
		}
	}
	return out;
}

class LspClient {
	private readonly server: LspServerConfig;
	private readonly cwd: string;
	private readonly timeoutMs: number;
	private child: ChildProcess | undefined;
	private buffer: Buffer = Buffer.alloc(0);
	private nextId = 1;
	private readonly pending = new Map<number, PendingRequest>();
	private readonly openDocs = new Map<string, OpenDocState>();
	private readonly diagnostics = new Map<string, LspDiagnostic[]>();
	private readonly diagWaiters = new Map<string, Set<() => void>>();
	private initPromise: Promise<void> | undefined;
	private closed = false;
	private fatalError: string | undefined;

	constructor(server: LspServerConfig, cwd: string, timeoutMs: number) {
		this.server = server;
		this.cwd = cwd;
		this.timeoutMs = timeoutMs;
	}

	async ensureReady(): Promise<void> {
		if (this.fatalError) throw new Error(this.fatalError);
		if (this.initPromise) return this.initPromise;
		this.initPromise = this.start();
		try {
			await this.initPromise;
		} catch (err) {
			this.initPromise = undefined;
			throw err;
		}
	}

	private async start(): Promise<void> {
		const child = spawn(this.server.command, this.server.args, {
			cwd: this.cwd,
			stdio: ["pipe", "pipe", "ignore"],
		});
		this.child = child;

		await new Promise<void>((res, rej) => {
			let settled = false;
			child.once("spawn", () => {
				if (!settled) {
					settled = true;
					res();
				}
			});
			child.once("error", (err) => {
				const msg = `failed to start LSP server '${this.server.id}' (${this.server.command}): ${err.message}`;
				this.fatalError = msg;
				if (!settled) {
					settled = true;
					rej(new Error(msg));
				}
			});
		});

		child.stdout?.on("data", (chunk: Buffer) => this.onData(chunk));
		child.on("close", (code, signal) => {
			if (!this.closed) {
				this.fatalError = `LSP server '${this.server.id}' exited unexpectedly (code=${code}, signal=${signal})`;
			}
			for (const [, p] of this.pending) {
				clearTimeout(p.timer);
				p.reject(new Error(this.fatalError ?? "LSP server closed"));
			}
			this.pending.clear();
		});

		const rootUri = pathToFileURL(resolve(this.cwd)).href;
		await this.sendRequest("initialize", {
			processId: process.pid,
			rootUri,
			workspaceFolders: [{ uri: rootUri, name: this.server.id }],
			capabilities: {
				workspace: {
					configuration: true,
					workspaceFolders: true,
				},
				textDocument: {
					hover: { contentFormat: ["markdown", "plaintext"] },
					definition: { linkSupport: true },
					references: {},
					documentSymbol: { hierarchicalDocumentSymbolSupport: true },
					publishDiagnostics: { relatedInformation: true },
				},
			},
		});
		this.sendNotification("initialized", {});
	}

	private writeMessage(payload: Record<string, unknown>): void {
		if (!this.child?.stdin || this.child.stdin.destroyed) {
			throw new Error(`LSP server '${this.server.id}' stdin is not writable`);
		}
		const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...payload }), "utf8");
		const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
		this.child.stdin.write(Buffer.concat([header, body]));
	}

	private sendNotification(method: string, params: unknown): void {
		this.writeMessage({ method, params });
	}

	private sendRequest(method: string, params: unknown): Promise<unknown> {
		const id = this.nextId;
		this.nextId += 1;
		return new Promise((res, rej) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				rej(
					new Error(
						`LSP request '${method}' to '${this.server.id}' timed out after ${Math.round(this.timeoutMs / 1000)}s`,
					),
				);
			}, this.timeoutMs);
			timer.unref();
			this.pending.set(id, { resolve: res, reject: rej, timer });
			try {
				this.writeMessage({ id, method, params });
			} catch (err) {
				clearTimeout(timer);
				this.pending.delete(id);
				rej(err instanceof Error ? err : new Error(String(err)));
			}
		});
	}

	private onData(chunk: Buffer): void {
		this.buffer = Buffer.concat([this.buffer, chunk]);
		while (true) {
			const headerEnd = this.buffer.indexOf("\r\n\r\n");
			if (headerEnd === -1) return;
			const headerText = this.buffer.subarray(0, headerEnd).toString("ascii");
			const match = /Content-Length:\s*(\d+)/i.exec(headerText);
			if (!match) {
				this.buffer = this.buffer.subarray(headerEnd + 4);
				continue;
			}
			const contentLength = Number.parseInt(match[1], 10);
			const bodyStart = headerEnd + 4;
			const bodyEnd = bodyStart + contentLength;
			if (this.buffer.length < bodyEnd) return;
			const rawBody = this.buffer.subarray(bodyStart, bodyEnd).toString("utf8");
			this.buffer = this.buffer.subarray(bodyEnd);
			let msg: JsonRpcMessage;
			try {
				msg = JSON.parse(rawBody) as JsonRpcMessage;
			} catch {
				continue;
			}
			this.handleMessage(msg);
		}
	}

	private handleMessage(msg: JsonRpcMessage): void {
		if (msg.id !== undefined && msg.id !== null && msg.method === undefined) {
			const id = typeof msg.id === "number" ? msg.id : Number(msg.id);
			const entry = this.pending.get(id);
			if (!entry) return;
			this.pending.delete(id);
			clearTimeout(entry.timer);
			if (msg.error) {
				entry.reject(new Error(msg.error.message ?? `LSP error code ${msg.error.code ?? "unknown"}`));
			} else {
				entry.resolve(msg.result);
			}
			return;
		}

		// Reply to server-to-client requests so vtsls / svelteserver never stall.
		if (msg.id !== undefined && msg.id !== null && typeof msg.method === "string") {
			let result: unknown = null;
			if (msg.method === "workspace/configuration") {
				const params = (msg.params ?? {}) as { items?: unknown[] };
				const count = Array.isArray(params.items) ? params.items.length : 0;
				result = Array.from({ length: count }, () => ({}));
			} else if (msg.method === "workspace/workspaceFolders") {
				const rootUri = pathToFileURL(resolve(this.cwd)).href;
				result = [{ uri: rootUri, name: this.server.id }];
			}
			try {
				this.writeMessage({ id: msg.id, result });
			} catch {}
			return;
		}

		if (
			msg.method === "textDocument/publishDiagnostics" &&
			msg.params &&
			typeof msg.params === "object"
		) {
			const params = msg.params as { uri?: unknown; diagnostics?: unknown };
			if (typeof params.uri === "string" && Array.isArray(params.diagnostics)) {
				this.diagnostics.set(params.uri, params.diagnostics as LspDiagnostic[]);
				const waiters = this.diagWaiters.get(params.uri);
				if (waiters) {
					this.diagWaiters.delete(params.uri);
					for (const wake of waiters) wake();
				}
			}
		}
	}

	async syncFile(absPath: string): Promise<{ uri: string; changed: boolean }> {
		const uri = pathToFileURL(absPath).href;
		const text = readFileSync(absPath, "utf8");
		const existing = this.openDocs.get(uri);
		if (!existing) {
			this.openDocs.set(uri, { version: 1, text });
			this.sendNotification("textDocument/didOpen", {
				textDocument: {
					uri,
					languageId: languageIdForExtension(extname(absPath)),
					version: 1,
					text,
				},
			});
			return { uri, changed: true };
		}
		if (existing.text !== text) {
			const version = existing.version + 1;
			this.openDocs.set(uri, { version, text });
			this.sendNotification("textDocument/didChange", {
				textDocument: { uri, version },
				contentChanges: [{ text }],
			});
			return { uri, changed: true };
		}
		return { uri, changed: false };
	}

	async getDiagnostics(absPath: string, waitMs: number): Promise<LspDiagnostic[]> {
		const { uri, changed } = await this.syncFile(absPath);
		if (changed || !this.diagnostics.has(uri)) {
			await new Promise<void>((res) => {
				const timer = setTimeout(() => {
					const waiters = this.diagWaiters.get(uri);
					if (waiters) {
						waiters.delete(wake);
						if (waiters.size === 0) this.diagWaiters.delete(uri);
					}
					res();
				}, waitMs);
				timer.unref();
				const wake = () => {
					clearTimeout(timer);
					res();
				};
				let waiters = this.diagWaiters.get(uri);
				if (!waiters) {
					waiters = new Set();
					this.diagWaiters.set(uri, waiters);
				}
				waiters.add(wake);
			});
		}
		return this.diagnostics.get(uri) ?? [];
	}

	async hover(absPath: string, line1: number, col1: number): Promise<unknown> {
		const { uri } = await this.syncFile(absPath);
		return this.sendRequest("textDocument/hover", {
			textDocument: { uri },
			position: { line: Math.max(0, line1 - 1), character: Math.max(0, col1 - 1) },
		});
	}

	async definition(absPath: string, line1: number, col1: number): Promise<unknown> {
		const { uri } = await this.syncFile(absPath);
		return this.sendRequest("textDocument/definition", {
			textDocument: { uri },
			position: { line: Math.max(0, line1 - 1), character: Math.max(0, col1 - 1) },
		});
	}

	async references(absPath: string, line1: number, col1: number): Promise<unknown> {
		const { uri } = await this.syncFile(absPath);
		return this.sendRequest("textDocument/references", {
			textDocument: { uri },
			position: { line: Math.max(0, line1 - 1), character: Math.max(0, col1 - 1) },
			context: { includeDeclaration: true },
		});
	}

	async documentSymbols(absPath: string): Promise<unknown> {
		const { uri } = await this.syncFile(absPath);
		return this.sendRequest("textDocument/documentSymbol", {
			textDocument: { uri },
		});
	}

	async shutdown(): Promise<void> {
		if (this.closed) return;
		this.closed = true;
		const child = this.child;
		if (!child) return;

		for (const [, p] of this.pending) {
			clearTimeout(p.timer);
			p.reject(new Error("LSP client shutting down"));
		}
		this.pending.clear();

		try {
			if (this.initPromise && !this.fatalError) {
				await Promise.race([
					this.sendRequest("shutdown", null).catch(() => undefined),
					new Promise((r) => setTimeout(r, SHUTDOWN_GRACE_MS).unref()),
				]);
				try {
					this.sendNotification("exit", null);
				} catch {}
			}
		} catch {}

		await new Promise<void>((res) => {
			if (child.exitCode !== null || child.signalCode !== null) {
				res();
				return;
			}
			const onClose = () => {
				clearTimeout(killTimer);
				res();
			};
			child.once("close", onClose);
			try {
				child.kill("SIGTERM");
			} catch {}
			const killTimer = setTimeout(() => {
				try {
					child.kill("SIGKILL");
				} catch {}
				child.off("close", onClose);
				res();
			}, SHUTDOWN_GRACE_MS);
			killTimer.unref();
		});
		this.child = undefined;
	}
}

const FILE_PARAMS = {
	type: "object",
	required: ["file"],
	properties: {
		file: {
			type: "string",
			description: "Workspace-relative (or absolute) path to the source file.",
		},
	},
} as unknown as TSchema;

const POSITION_PARAMS = {
	type: "object",
	required: ["file", "line", "col"],
	properties: {
		file: {
			type: "string",
			description: "Workspace-relative (or absolute) path to the source file.",
		},
		line: {
			type: "number",
			description: "1-indexed line number.",
			minimum: 1,
		},
		col: {
			type: "number",
			description: "1-indexed column number.",
			minimum: 1,
		},
	},
} as unknown as TSchema;

export default function (pi: ExtensionAPI) {
	const enabledTools = parseEnabledTools(process.env.HARNESS_LSP_TOOLS);
	let cachedCwd: string | undefined;
	let cachedConfig: LspConfig | undefined;
	let cachedReason: string | undefined;
	const clients = new Map<string, LspClient>();
	const pendingEditFiles = new Set<string>();

	function resolveConfig(cwd: string): { config: LspConfig | undefined; reason: string | undefined } {
		if (cachedCwd !== cwd) {
			cachedCwd = cwd;
			const parsed = parseLspConfig(cwd);
			cachedConfig = parsed.config;
			cachedReason = parsed.reason;
		}
		return { config: cachedConfig, reason: cachedReason };
	}

	async function getClientForFile(
		cwd: string,
		rawFile: string,
	): Promise<{ client?: LspClient; absPath?: string; config?: LspConfig; error?: string }> {
		const { config, reason } = resolveConfig(cwd);
		if (!config) {
			return { error: `LSP is not configured (${reason ?? "no lsp policy"}).` };
		}
		const absPath = resolve(cwd, rawFile);
		if (!existsSync(absPath)) {
			return { error: `LSP: file not found: ${rawFile}` };
		}
		const ext = extname(absPath).toLowerCase();
		const server = config.servers.find((s) => s.extensions.includes(ext));
		if (!server) {
			return {
				error: `LSP: no language server configured for extension '${ext || "(none)"}' (${rawFile}).`,
			};
		}
		let client = clients.get(server.id);
		if (!client) {
			client = new LspClient(server, cwd, config.timeoutSeconds * 1000);
			clients.set(server.id, client);
		}
		try {
			await client.ensureReady();
		} catch (err) {
			clients.delete(server.id);
			return { error: err instanceof Error ? err.message : String(err) };
		}
		return { client, absPath, config };
	}

	function textResult(text: string) {
		return { content: [{ type: "text" as const, text }], details: {} };
	}

	function formatLocations(
		locations: unknown,
		cwd: string,
		maxItems: number,
		maxChars: number,
		emptyMsg: string,
	): string {
		const arr = Array.isArray(locations)
			? locations
			: locations && typeof locations === "object"
				? [locations]
				: [];
		if (arr.length === 0) return emptyMsg;
		const lines: string[] = [];
		for (const raw of arr.slice(0, maxItems)) {
			const loc = raw as LspLocation;
			const uri = loc.uri ?? loc.targetUri;
			const range = loc.targetSelectionRange ?? loc.range ?? loc.targetRange;
			if (!uri) continue;
			const rel = uriToRelPath(uri, cwd);
			const line1 = (range?.start.line ?? 0) + 1;
			const col1 = (range?.start.character ?? 0) + 1;
			lines.push(`${rel}:${line1}:${col1}`);
		}
		if (lines.length === 0) return emptyMsg;
		if (arr.length > maxItems) {
			lines.push(`... (${arr.length - maxItems} more result(s) omitted)`);
		}
		return truncateText(lines.join("\n"), maxChars);
	}

	function registerLspTool<TParams extends { file: string }>(spec: {
		name: (typeof ALL_TOOL_NAMES)[number];
		label: string;
		description: string;
		parameters: TSchema;
		run: (
			client: LspClient,
			absPath: string,
			config: LspConfig,
			params: TParams,
			cwd: string,
		) => Promise<string>;
	}): void {
		if (!enabledTools.has(spec.name)) return;
		pi.registerTool({
			name: spec.name,
			label: spec.label,
			description: spec.description,
			parameters: spec.parameters,
			async execute(_toolCallId, params: TParams, _signal, _onUpdate, ctx: ExtensionContext) {
				const ready = await getClientForFile(ctx.cwd, params.file);
				if (ready.error || !ready.client || !ready.absPath || !ready.config) {
					return textResult(ready.error ?? "LSP unavailable.");
				}
				try {
					return textResult(
						await spec.run(ready.client, ready.absPath, ready.config, params, ctx.cwd),
					);
				} catch (err) {
					return textResult(`${spec.name} failed: ${err instanceof Error ? err.message : String(err)}`);
				}
			},
		});
	}

	async function shutdownAll(): Promise<void> {
		const all = [...clients.values()];
		clients.clear();
		await Promise.all(all.map((c) => c.shutdown()));
	}

	pi.on("session_start", async () => {
		await shutdownAll();
		pendingEditFiles.clear();
		cachedCwd = undefined;
		cachedConfig = undefined;
		cachedReason = undefined;
	});

	pi.on("session_shutdown", async () => {
		pendingEditFiles.clear();
		await shutdownAll();
	});

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		if (enabledTools.size === 0) return undefined;
		if (event.toolName !== "edit" && event.toolName !== "write") return undefined;
		if (event.isError === true) return undefined;
		const { config } = resolveConfig(ctx.cwd);
		if (!config || !config.autoDiagnostics) return undefined;
		const rawPath = event.input.path;
		if (typeof rawPath !== "string" || rawPath.trim() === "") return undefined;
		const absPath = resolve(ctx.cwd, rawPath);
		const ext = extname(absPath).toLowerCase();
		if (config.servers.some((s) => s.extensions.includes(ext))) {
			pendingEditFiles.add(absPath);
		}
		return undefined;
	});

	pi.on("turn_end", async (event: TurnEndEvent, ctx: ExtensionContext) => {
		if (pendingEditFiles.size === 0 || enabledTools.size === 0) return undefined;
		const files = [...pendingEditFiles];
		pendingEditFiles.clear();
		const { config } = resolveConfig(ctx.cwd);
		if (!config || !config.autoDiagnostics) return undefined;

		const existing = files.filter((f) => existsSync(f)).slice(0, config.autoDiagnosticsMaxFiles);
		if (existing.length === 0) return undefined;

		const errorLines: string[] = [];
		let totalErrors = 0;
		for (const absPath of existing) {
			const ready = await getClientForFile(ctx.cwd, absPath);
			if (ready.error || !ready.client || !ready.absPath) continue;
			try {
				const diags = await ready.client.getDiagnostics(ready.absPath, config.diagnosticsWaitMs);
				const errors = diags.filter((d) => (d.severity ?? 1) <= 1);
				if (errors.length === 0) continue;
				const rel = uriToRelPath(pathToFileURL(ready.absPath).href, ctx.cwd);
				for (const d of errors) {
					totalErrors += 1;
					if (errorLines.length < config.maxItems) {
						errorLines.push(formatDiagnosticLine(rel, d));
					}
				}
			} catch {
				// Degrade silently on server errors so auto-diagnostics never block a turn.
			}
		}

		if (errorLines.length === 0) return undefined;
		if (totalErrors > errorLines.length) {
			errorLines.push(`... (${totalErrors - errorLines.length} more error(s) omitted)`);
		}
		return {
			entries: [
				...(event.entries ?? []),
				{
					type: "custom_message",
					customType: "lsp-diagnostics",
					content: `[harness lsp] Type/syntax errors in edited file(s):\n${truncateText(errorLines.join("\n"), config.maxChars)}`,
					display: false,
				},
			],
		};
	});

	registerLspTool<{ file: string }>({
		name: "lsp_diagnostics",
		label: "LSP Diagnostics",
		description:
			"Return language-server diagnostics (errors, warnings) for one source file. Faster and more precise than running a full check while iterating.",
		parameters: FILE_PARAMS,
		async run(client, absPath, config, _params, cwd) {
			const diags = await client.getDiagnostics(absPath, config.diagnosticsWaitMs);
			const rel = uriToRelPath(pathToFileURL(absPath).href, cwd);
			if (diags.length === 0) return `${rel}: 0 diagnostics.`;
			const lines = diags.slice(0, config.maxItems).map((d) => formatDiagnosticLine(rel, d));
			if (diags.length > config.maxItems) {
				lines.push(`... (${diags.length - config.maxItems} more diagnostic(s) omitted)`);
			}
			return truncateText(lines.join("\n"), config.maxChars);
		},
	});

	registerLspTool<{ file: string; line: number; col: number }>({
		name: "lsp_hover",
		label: "LSP Hover",
		description:
			"Return resolved type signature and docs for the symbol at a 1-indexed line and column. Use this instead of guessing types or grepping node_modules.",
		parameters: POSITION_PARAMS,
		async run(client, absPath, config, params) {
			const res = (await client.hover(absPath, params.line, params.col)) as {
				contents?: unknown;
			} | null;
			const text = formatHoverContents(res?.contents).trim();
			if (!text) return `No hover info at ${params.file}:${params.line}:${params.col}.`;
			return truncateText(text, config.maxChars);
		},
	});

	registerLspTool<{ file: string; line: number; col: number }>({
		name: "lsp_definition",
		label: "LSP Definition",
		description:
			"Jump to the definition location(s) of the symbol at a 1-indexed line and column (including installed .d.ts files).",
		parameters: POSITION_PARAMS,
		async run(client, absPath, config, params, cwd) {
			const res = await client.definition(absPath, params.line, params.col);
			return formatLocations(
				res,
				cwd,
				config.maxItems,
				config.maxChars,
				`No definition found at ${params.file}:${params.line}:${params.col}.`,
			);
		},
	});

	registerLspTool<{ file: string; line: number; col: number }>({
		name: "lsp_references",
		label: "LSP References",
		description:
			"Find all reference locations (1-indexed file:line:col) for the symbol at a 1-indexed line and column.",
		parameters: POSITION_PARAMS,
		async run(client, absPath, config, params, cwd) {
			const res = await client.references(absPath, params.line, params.col);
			return formatLocations(
				res,
				cwd,
				config.maxItems,
				config.maxChars,
				`No references found at ${params.file}:${params.line}:${params.col}.`,
			);
		},
	});

	registerLspTool<{ file: string }>({
		name: "lsp_symbols",
		label: "LSP Symbols",
		description:
			"Return a compact structural outline (symbols with kind and 1-indexed line ranges) for one source file.",
		parameters: FILE_PARAMS,
		async run(client, absPath, config, _params, cwd) {
			const raw = await client.documentSymbols(absPath);
			const rel = uriToRelPath(pathToFileURL(absPath).href, cwd);
			if (!Array.isArray(raw) || raw.length === 0) {
				return `${rel}: no symbols reported.`;
			}
			const flat = flattenSymbols(raw as LspDocumentSymbol[]);
			const lines = flat.slice(0, config.maxItems).map((s) => {
				const indent = "  ".repeat(Math.min(s.depth, 4));
				const span = s.startLine === s.endLine ? `L${s.startLine}` : `L${s.startLine}-${s.endLine}`;
				const detail = s.detail ? ` — ${s.detail}` : "";
				return `${indent}${s.kind} ${s.name} (${span})${detail}`;
			});
			if (flat.length > config.maxItems) {
				lines.push(`... (${flat.length - config.maxItems} more symbol(s) omitted)`);
			}
			return truncateText(`${rel}\n${lines.join("\n")}`, config.maxChars);
		},
	});
}
