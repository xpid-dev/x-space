import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
	{
		ignores: [
			"node_modules/",
			".svelte-kit/",
			"build/",
			".harness/",
			"test-results/",
			"playwright-report/",
			"static/",
		],
	},
	js.configs.recommended,
	...tseslint.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.node,
			},
		},
	},
	{
		files: ["src/**/*.ts", "src/**/*.svelte"],
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: [".svelte"],
			},
		},
		rules: {
			"@typescript-eslint/switch-exhaustiveness-check": "error",
			"@typescript-eslint/no-floating-promises": "error",
			"@typescript-eslint/no-misused-promises": "error",
			"@typescript-eslint/no-explicit-any": "error",
			"@typescript-eslint/no-non-null-assertion": "error",
			"@typescript-eslint/no-unnecessary-type-assertion": "error",
			"@typescript-eslint/no-unnecessary-condition": "error",
			"@typescript-eslint/no-unsafe-assignment": "error",
			"@typescript-eslint/no-unsafe-call": "error",
			"@typescript-eslint/no-unsafe-member-access": "error",
			"@typescript-eslint/no-unsafe-return": "error",
			"@typescript-eslint/only-throw-error": "error",
			"@typescript-eslint/consistent-type-imports": "error",
			"@typescript-eslint/ban-ts-comment": "error",
			"no-console": "error",
			"no-restricted-syntax": [
				"error",
				{
					selector: "CatchClause > BlockStatement[body.length=0]",
					message:
						"Do not silently swallow errors in an empty catch block; handle the failure explicitly (return a fallback/status, record an error, or rethrow).",
				},
				{
					selector: "TSEnumDeclaration",
					message: "Prefer `as const` objects or string literal unions over TypeScript `enum`.",
				},
			],
		},
	},
	{
		files: ["src/**/*.svelte", "src/**/*.svelte.ts"],
		languageOptions: {
			parserOptions: {
				parser: tseslint.parser,
			},
		},
		rules: {
			"svelte/valid-compile": "error",
			"svelte/prefer-svelte-reactivity": "error",
			"svelte/require-each-key": "error",
			"svelte/no-at-html-tags": "error",
			"svelte/no-reactive-reassign": "error",
			"svelte/no-dupe-style-properties": "error",
			"svelte/no-shorthand-style-property-overrides": "error",
			"svelte/button-has-type": "error",
			"svelte/no-unused-props": "error",
			"svelte/no-unnecessary-state-wrap": "error",
			"svelte/no-inspect": "error",
			"svelte/no-top-level-browser-globals": "error",
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "svelte",
							importNames: ["createEventDispatcher"],
							message: "Use callback props instead of createEventDispatcher in Svelte 5.",
						},
					],
				},
			],
		},
	},
	{
		files: ["src/lib/components/ui/button/button.svelte"],
		rules: {
			"svelte/no-navigation-without-resolve": "off",
		},
	},
	{
		files: ["src/lib/engine/**/*.ts"],
		ignores: ["**/*.test.ts", "**/*.spec.ts"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"svelte",
								"svelte/*",
								"$app",
								"$app/*",
								"$lib/stores/*",
								"$lib/components/*",
								"../stores*",
								"../../stores*",
								"../components*",
								"../../components*",
							],
							message:
								"Keep src/lib/engine/ pure TypeScript with zero Svelte, SvelteKit, store, or UI imports. Move reactive/DOM glue to src/lib/stores/ or src/lib/components/.",
						},
					],
				},
			],
			"no-restricted-globals": [
				"error",
				{
					name: "window",
					message: "Keep src/lib/engine/ pure TypeScript with zero browser globals.",
				},
				{
					name: "document",
					message: "Keep src/lib/engine/ pure TypeScript with zero browser globals.",
				},
				{
					name: "localStorage",
					message: "Keep src/lib/engine/ pure TypeScript; move persistence to src/lib/stores/.",
				},
				{
					name: "sessionStorage",
					message: "Keep src/lib/engine/ pure TypeScript; move persistence to src/lib/stores/.",
				},
				{
					name: "Date",
					message: "Keep src/lib/engine/ deterministic; inject timestamps or clock functions.",
				},
				{
					name: "performance",
					message:
						"Keep src/lib/engine/ deterministic; inject clock functions instead of performance.",
				},
				{
					name: "setTimeout",
					message: "Keep src/lib/engine/ pure and synchronous; move timers to stores or UI.",
				},
				{
					name: "setInterval",
					message: "Keep src/lib/engine/ pure and synchronous; move timers to stores or UI.",
				},
				{
					name: "requestAnimationFrame",
					message: "Keep src/lib/engine/ pure; move animation frames to UI components.",
				},
			],
			"no-restricted-properties": [
				"error",
				{
					object: "Math",
					property: "random",
					message:
						"Keep src/lib/engine/ deterministic; accept an injectable rng: () => number parameter.",
				},
				{
					object: "Date",
					property: "now",
					message: "Keep src/lib/engine/ deterministic; inject timestamps or clock functions.",
				},
				{
					object: "performance",
					property: "now",
					message: "Keep src/lib/engine/ deterministic; inject clock functions.",
				},
				{
					object: "crypto",
					property: "randomUUID",
					message: "Keep src/lib/engine/ deterministic; inject ID generators.",
				},
			],
		},
	},
	{
		files: ["tests/**/*.ts"],
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			"@typescript-eslint/no-floating-promises": "error",
			"@typescript-eslint/no-misused-promises": "error",
			"no-restricted-globals": [
				"error",
				{
					name: "setTimeout",
					message:
						"Do not use wall-clock timers in tests; use web-first assertions or the test seam.",
				},
				{
					name: "setInterval",
					message:
						"Do not use wall-clock timers in tests; use web-first assertions or the test seam.",
				},
			],
			"no-restricted-properties": [
				"error",
				{
					object: "performance",
					property: "now",
					message:
						"Do not poll wall-clock time in tests; use web-first assertions or the test seam.",
				},
			],
			"no-restricted-syntax": [
				"error",
				{
					selector:
						"CallExpression[callee.name='expect'] > AwaitExpression > CallExpression[callee.property.name=/^(getAttribute|textContent|innerText|isVisible|isEnabled|isDisabled|count)$/]",
					message:
						"Use web-first retrying assertions (e.g. await expect(locator).toHaveAttribute/toHaveText/toBeVisible/toHaveCount) instead of one-shot expect(await locator.<method>()).",
				},
				{
					selector:
						"CallExpression[callee.object.name=/^(test|it|describe)$/][callee.property.name=/^(skip|only|fixme)$/]",
					message: "Do not leave .skip, .only, or .fixme in test files.",
				},
				{
					selector: "CallExpression[callee.property.name='waitForTimeout']",
					message:
						"Do not use timing-based waitForTimeout(); assert settled observable state instead.",
				},
				{
					selector: "CallExpression[callee.name='sleep']",
					message: "Do not use blind sleep() in tests; assert settled observable state instead.",
				},
			],
		},
	},
	{
		files: ["src/**/*.test.ts", "src/**/*.spec.ts"],
		rules: {
			"no-restricted-globals": [
				"error",
				{
					name: "setTimeout",
					message: "Do not use wall-clock timers in unit tests; inject clocks or fake timers.",
				},
				{
					name: "setInterval",
					message: "Do not use wall-clock timers in unit tests; inject clocks or fake timers.",
				},
			],
			"no-restricted-properties": [
				"error",
				{
					object: "performance",
					property: "now",
					message: "Do not poll wall-clock time in unit tests; inject clocks or fake timers.",
				},
			],
			"no-restricted-syntax": [
				"error",
				{
					selector:
						"CallExpression[callee.object.name=/^(test|it|describe)$/][callee.property.name=/^(skip|only|fixme)$/]",
					message: "Do not leave .skip, .only, or .fixme in test files.",
				},
				{
					selector: "CallExpression[callee.name='sleep']",
					message: "Do not use blind sleep() in unit tests.",
				},
			],
		},
	},
);
