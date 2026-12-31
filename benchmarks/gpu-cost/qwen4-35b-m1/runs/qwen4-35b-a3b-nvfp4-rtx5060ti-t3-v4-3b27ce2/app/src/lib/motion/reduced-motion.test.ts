import { describe, expect, it } from "vitest";
import appCssSource from "../../app.css?raw";

/**
 * REV-1 regression gate: every CSS animation must actually collapse under
 * `prefers-reduced-motion: reduce`.
 *
 * Svelte compiles component selectors with an added scope class (e.g.
 * `.token-trapped.svelte-x .token-hull:where(.svelte-x)`), which outranks any
 * plain global rule — so a reduced-motion override in `src/app.css` is dead
 * code, and `!important` is banned by the lint gate. The enforced pattern:
 * every rule that starts an animation must be neutralized by a
 * `@media (prefers-reduced-motion: reduce)` rule in the SAME file that
 *   (a) reuses a selector with at least equal specificity and a shared
 *       final-compound class token (equal specificity + later source order
 *       wins the cascade), and
 *   (b) redeclares `animation` or `animation-duration`.
 */

const svelteSources: Record<string, string> = import.meta.glob("../../**/*.svelte", {
	query: "?raw",
	import: "default",
	eager: true,
});

type Span = { start: number; end: number };
type Rule = { selector: string; body: string; start: number };

const STYLE_BLOCK_RE = /<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g;
const RULE_RE = /([^{}]+)\{([^{}]*)\}/g;
const MEDIA_RE = /@media[^{]*prefers-reduced-motion[^{]*\{/g;
const ANIMATION_START_RE = /(?:^|[\s;{])(?:animation|animation-name)\s*:/;
const RM_OVERRIDE_RE = /(?:^|[\s;{])(?:animation|animation-duration)\s*:/;

function matchBrace(css: string, openIndex: number): number {
	let depth = 0;
	for (let i = openIndex; i < css.length; i += 1) {
		const ch = css[i];
		if (ch === "{") {
			depth += 1;
		} else if (ch === "}") {
			depth -= 1;
			if (depth === 0) {
				return i;
			}
		}
	}
	return -1;
}

function parseRules(css: string): Rule[] {
	const rules: Rule[] = [];
	const re = new RegExp(RULE_RE.source, "g");
	for (let m = re.exec(css); m !== null; m = re.exec(css)) {
		const selector = m[1];
		const body = m[2];
		if (selector === undefined || body === undefined) {
			continue;
		}
		rules.push({ selector: selector.trim(), body, start: m.index });
	}
	return rules;
}

function reducedMotionSpans(css: string): Span[] {
	const spans: Span[] = [];
	const re = new RegExp(MEDIA_RE.source, "g");
	for (let m = re.exec(css); m !== null; m = re.exec(css)) {
		const open = m.index + m[0].length - 1;
		const close = matchBrace(css, open);
		if (close >= 0) {
			spans.push({ start: m.index, end: close + 1 });
		}
	}
	return spans;
}

function insideSpan(spans: readonly Span[], index: number): boolean {
	return spans.some((span) => index >= span.start && index < span.end);
}

/** Author-side specificity [ids, class-level, type]; `:where()` counts 0. */
function specificity(selector: string): [number, number, number] {
	const stripped = selector.replace(/:where\([^)]*\)/g, "");
	const ids = stripped.match(/#[\w-]+/g)?.length ?? 0;
	const classes =
		(stripped.match(/\.[\w-]+/g)?.length ?? 0) +
		(stripped.match(/\[[^\]]*\]/g)?.length ?? 0) +
		(stripped.match(/(?<!:):[\w-]+/g)?.length ?? 0);
	const types = (stripped.match(/(^|[\s>+~,(])([a-zA-Z][\w-]*)/g) ?? []).length;
	return [ids, classes, types];
}

function lastCompoundClasses(selector: string): string[] {
	const compounds = selector
		.replace(/,/g, " ")
		.split(/[\s>+~]+/)
		.filter((part) => part.length > 0);
	const last = compounds[compounds.length - 1] ?? "";
	return last.match(/\.[\w-]+/g)?.map((token) => token.slice(1)) ?? [];
}

/** True when `mediaSelector` can outrank (or tie-and-follow) `animatedSelector`. */
function covers(mediaSelector: string, animatedSelector: string): boolean {
	const [mIds = 0, mCls = 0, mTyp = 0] = specificity(mediaSelector);
	const [aIds = 0, aCls = 0, aTyp = 0] = specificity(animatedSelector);
	const winsCascade =
		mIds > aIds || (mIds === aIds && (mCls > aCls || (mCls === aCls && mTyp >= aTyp)));
	if (!winsCascade) {
		return false;
	}
	const mediaTokens = lastCompoundClasses(mediaSelector);
	const animatedTokens = lastCompoundClasses(animatedSelector);
	if (mediaTokens.length === 0 || animatedTokens.length === 0) {
		return mediaSelector === animatedSelector;
	}
	return mediaTokens.some((token) => animatedTokens.includes(token));
}

function styleSource(source: string, relPath: string): string {
	let raw = source;
	if (relPath.endsWith(".svelte")) {
		const blocks: string[] = [];
		const re = new RegExp(STYLE_BLOCK_RE.source, "g");
		for (let m = re.exec(source); m !== null; m = re.exec(source)) {
			const body = m[1];
			if (body !== undefined) {
				blocks.push(body);
			}
		}
		raw = blocks.join("\n");
	}
	// Comments can mention selectors/classes (e.g. the +page.svelte note above
	// .board-frame); strip them so rule parsing sees declarations only.
	return raw.replace(/\/\*[\s\S]*?\*\//g, " ");
}

describe("reduced-motion cascade coverage", () => {
	it("neutralizes every animation-starting rule with a same-file reduced-motion override", () => {
		const sources: Array<[string, string]> = [
			...Object.entries(svelteSources),
			["src/app.css", appCssSource],
		];
		const violations: string[] = [];
		for (const [relPath, source] of sources) {
			const css = styleSource(source, relPath);
			const spans = reducedMotionSpans(css);
			const rules = parseRules(css);
			const animated = rules.filter(
				(rule) =>
					!rule.selector.startsWith("@") &&
					!insideSpan(spans, rule.start) &&
					ANIMATION_START_RE.test(rule.body),
			);
			if (animated.length === 0) {
				continue;
			}
			const overrideRules = rules.filter(
				(rule) => insideSpan(spans, rule.start) && !rule.selector.startsWith("@"),
			);
			for (const rule of animated) {
				const covered = overrideRules.some(
					(override) =>
						RM_OVERRIDE_RE.test(override.body) &&
						override.selector.split(",").some((part) => covers(part.trim(), rule.selector)),
				);
				if (!covered) {
					violations.push(
						`${relPath}: selector "${rule.selector}" starts an animation but no ` +
							`prefers-reduced-motion rule in the same file outranks it with an ` +
							`animation/animation-duration override`,
					);
				}
			}
		}
		expect(violations).toEqual([]);
	});
});
