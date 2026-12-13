/**
 * Web research tools for the evaluated agent (DeepSeek Search & Fetch APIs).
 *
 * Registers two model-callable tools:
 *   - `web_search`: live web search (POST https://api.deepseek.com/v1/tools/search)
 *   - `web_fetch`:  read a single page as Markdown (POST https://api.deepseek.com/v1/tools/fetch)
 *
 * Security: the API key is read from the `DEEPSEEK_API_KEY` environment
 * variable at call time. `scripts/run-bench.sh` forwards it by reference
 * (`-e DEEPSEEK_API_KEY`, no value in argv) only when the operator exports
 * it. The key is never baked into the image, never committed, and never
 * echoed into tool output or error messages. Without the key the tools stay
 * registered and return a clear "not configured" message, so the benchmark
 * runs unchanged either way.
 *
 * API docs: https://api-docs.deepseek.com/guides/search/
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const SEARCH_ENDPOINT = "https://api.deepseek.com/v1/tools/search";
const FETCH_ENDPOINT = "https://api.deepseek.com/v1/tools/fetch";
const SEARCH_TIMEOUT_MS = 30_000;
const FETCH_TIMEOUT_MS = 60_000;
/** Guard the agent context window: cap assembled tool output. */
const MAX_SEARCH_OUTPUT_CHARS = 16_000;
const MAX_FETCH_OUTPUT_CHARS = 20_000;
const MAX_SUMMARY_CHARS = 800;

function apiKey(): string | undefined {
	const key = process.env.DEEPSEEK_API_KEY?.trim();
	return key ? key : undefined;
}

function missingKeyMessage(tool: string): string {
	return (
		`${tool} is not configured: DEEPSEEK_API_KEY is not set in the operator ` +
		`environment. Ask the operator to export DEEPSEEK_API_KEY before running ` +
		`the benchmark, and continue without web research.`
	);
}

function truncate(text: string, max: number): string {
	if (text.length <= max) return text;
	return `${text.slice(0, max)}\n\n[truncated at ${max} characters]`;
}

async function callDeepSeek(
	endpoint: string,
	body: Record<string, unknown>,
	timeoutMs: number,
	signal: AbortSignal | undefined,
): Promise<Response> {
	const timeout = AbortSignal.timeout(timeoutMs);
	return await fetch(endpoint, {
		method: "POST",
		headers: {
			// Never log or echo `headers`; the key must not leak into output.
			Authorization: `Bearer ${apiKey()}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
		signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
	});
}

function describeApiError(status: number, bodyText: string): string {
	let detail = "";
	try {
		const parsed: unknown = JSON.parse(bodyText);
		if (parsed && typeof parsed === "object") {
			const error = (parsed as { error?: { message?: unknown } }).error;
			if (error && typeof error.message === "string") detail = error.message;
		}
	} catch {
		// Non-JSON body; status alone is enough.
	}
	const suffix = detail ? ` API message: ${detail}` : "";
	switch (status) {
		case 400:
			return `the DeepSeek API rejected the request (400).${suffix} Fix the request and retry.`;
		case 401:
			return `the DeepSeek API key was rejected (401). Check DEEPSEEK_API_KEY.${suffix}`;
		case 402:
			return `the DeepSeek account has insufficient balance (402).${suffix}`;
		case 403:
			return `the DeepSeek API refused the request (403).${suffix}`;
		case 404:
			return `the DeepSeek API could not retrieve usable content (404).${suffix} Try a different URL.`;
		case 408:
		case 429:
		case 500:
		case 502:
		case 503:
		case 504:
			return `the DeepSeek API is temporarily unavailable (${status}).${suffix} Wait briefly and retry once.`;
		default:
			return `the DeepSeek API returned HTTP ${status}.${suffix}`;
	}
}

function describeNetworkError(err: unknown, timeoutMs: number): string {
	if (err instanceof Error && err.name === "TimeoutError") {
		return `the request timed out after ${Math.round(timeoutMs / 1000)}s. Retry, or narrow the request.`;
	}
	if (err instanceof Error && err.name === "AbortError") {
		return "the call was cancelled.";
	}
	const message = err instanceof Error ? err.message : String(err);
	return `a network error occurred contacting the DeepSeek API: ${message}`;
}

interface SearchItem {
	title?: unknown;
	url?: unknown;
	snippet?: unknown;
	summary?: unknown;
	site_name?: unknown;
	date?: unknown;
	authority?: unknown;
	rerank_score?: unknown;
}

function asString(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function formatSearchResults(query: string, results: SearchItem[]): string {
	const blocks = results.map((item, index) => {
		const title = asString(item.title) || "(untitled)";
		const url = asString(item.url);
		const meta = [
			asString(item.site_name),
			asString(item.date).slice(0, 10),
			typeof item.authority === "number" && item.authority >= 0 ? `authority ${item.authority}` : "",
			typeof item.rerank_score === "number" ? `relevance ${item.rerank_score.toFixed(1)}` : "",
		]
			.filter(Boolean)
			.join(" · ");
		const text = (asString(item.summary) || asString(item.snippet)).slice(0, MAX_SUMMARY_CHARS);
		const lines = [`${index + 1}. ${title}`, `   ${url}`];
		if (meta) lines.push(`   ${meta}`);
		if (text) lines.push(`   ${text}`);
		return lines.join("\n");
	});
	return truncate(
		`web_search("${query}") — ${results.length} result(s):\n\n${blocks.join("\n\n")}`,
		MAX_SEARCH_OUTPUT_CHARS,
	);
}

export default function webSearchExtension(pi: ExtensionAPI) {
	pi.registerTool({
		name: "web_search",
		label: "Web Search",
		description:
			"Search the live web via the DeepSeek Search API and return ranked results " +
			"(title, URL, site, date, summary). Use for current technical documentation " +
			"(e.g., Svelte 5, Web Animations API, View Transitions API, browser support) " +
			"or anything that may have changed since training. The query supports " +
			"operators: site:, -site:, -term, \"exact phrase\", lang:, after:, before:.",
		promptSnippet: "Search the live web for current documentation or facts (DeepSeek Search API)",
		promptGuidelines: [
			"Research boldly: use web_search as much as you need — current documentation, browser API support, state-of-the-art techniques, or inspiration worth adapting into the game. There is no cap on how much you research. Keep queries specific and prefer official docs (use site: to restrict).",
			"The only rule is about the artifact: the shipped game stays a static, client-side SPA with no runtime network calls — implement what you learn in your own code, or in a justified npm dependency you install and commit.",
		],
		parameters: Type.Object({
			query: Type.String({
				description:
					"Search query of 1-128 characters. Supports operators such as " +
					"site:developer.mozilla.org, -site:example.com, \"exact phrase\", lang:en, after:2025.",
			}),
			count: Type.Optional(
				Type.Number({
					description: "Number of results to return, 1-50 (default 10).",
					minimum: 1,
					maximum: 50,
				}),
			),
		}),
		async execute(toolCallId, params, signal, _onUpdate, _ctx) {
			if (!apiKey()) {
				return { content: [{ type: "text", text: missingKeyMessage("web_search") }], details: {} };
			}
			const query = params.query.trim();
			if (!query || [...query].length > 128) {
				return {
					content: [{ type: "text", text: "web_search: query must be 1-128 non-whitespace characters." }],
					details: {},
				};
			}
			const count = Math.min(Math.max(Math.round(params.count ?? 10), 1), 50);
			try {
				const res = await callDeepSeek(SEARCH_ENDPOINT, { query, count }, SEARCH_TIMEOUT_MS, signal);
				if (!res.ok) {
					return {
						content: [{ type: "text", text: `web_search failed: ${describeApiError(res.status, await res.text())}` }],
						details: {},
					};
				}
				const data: unknown = await res.json();
				const results =
					data && typeof data === "object" && Array.isArray((data as { results?: unknown }).results)
						? ((data as { results: SearchItem[] }).results)
						: [];
				if (results.length === 0) {
					return { content: [{ type: "text", text: `web_search("${query}"): no results.` }], details: {} };
				}
				return {
					content: [{ type: "text", text: formatSearchResults(query, results) }],
					details: { resultCount: results.length },
				};
			} catch (err) {
				return {
					content: [{ type: "text", text: `web_search failed: ${describeNetworkError(err, SEARCH_TIMEOUT_MS)}` }],
					details: {},
				};
			}
		},
	});

	pi.registerTool({
		name: "web_fetch",
		label: "Web Fetch",
		description:
			"Fetch a single web page via the DeepSeek Fetch API and return its content " +
			"as Markdown. Use after web_search to read a promising result in full, or to " +
			"read any public documentation page by URL.",
		promptSnippet: "Read a web page as Markdown (DeepSeek Fetch API)",
		promptGuidelines: [
			"Use web_fetch to read a specific page found via web_search or named in the task; prefer it over web_search summaries when you need exact API details.",
		],
		parameters: Type.Object({
			url: Type.String({
				description:
					"Absolute http(s) URL of the page to read (max 8192 characters, must not contain credentials).",
			}),
		}),
		async execute(toolCallId, params, signal, _onUpdate, _ctx) {
			if (!apiKey()) {
				return { content: [{ type: "text", text: missingKeyMessage("web_fetch") }], details: {} };
			}
			let url: URL;
			try {
				url = new URL(params.url);
			} catch {
				return { content: [{ type: "text", text: "web_fetch: url is not a valid absolute URL." }], details: {} };
			}
			if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
				return {
					content: [{ type: "text", text: "web_fetch: url must be an http(s) URL without credentials." }],
					details: {},
				};
			}
			if (params.url.length > 8192) {
				return { content: [{ type: "text", text: "web_fetch: url exceeds 8192 characters." }], details: {} };
			}
			try {
				const res = await callDeepSeek(FETCH_ENDPOINT, { url: params.url }, FETCH_TIMEOUT_MS, signal);
				if (!res.ok) {
					return {
						content: [{ type: "text", text: `web_fetch failed: ${describeApiError(res.status, await res.text())}` }],
						details: {},
					};
				}
				const data: unknown = await res.json();
				const title = data && typeof data === "object" ? asString((data as { title?: unknown }).title) : "";
				const content = data && typeof data === "object" ? asString((data as { content?: unknown }).content) : "";
				if (!content) {
					return { content: [{ type: "text", text: `web_fetch(${params.url}): page returned no extractable content.` }], details: {} };
				}
				const header = title ? `# ${title}\n\n` : "";
				return {
					content: [{ type: "text", text: truncate(`${header}${content}`, MAX_FETCH_OUTPUT_CHARS) }],
					details: { truncated: content.length > MAX_FETCH_OUTPUT_CHARS },
				};
			} catch (err) {
				return {
					content: [{ type: "text", text: `web_fetch failed: ${describeNetworkError(err, FETCH_TIMEOUT_MS)}` }],
					details: {},
				};
			}
		},
	});
}