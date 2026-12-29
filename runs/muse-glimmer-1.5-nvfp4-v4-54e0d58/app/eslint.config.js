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
			".impeccable/",
			"test-results/",
			"playwright-report/",
			"static/",
			"src/lib/components/ui/**",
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
			"@typescript-eslint/no-unnecessary-type-assertion": "error",
			"@typescript-eslint/consistent-type-imports": "error",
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
							group: ["svelte", "svelte/*", "$app", "$app/*", "$lib/stores/*", "$lib/components/*"],
							message:
								"Keep src/lib/engine/ pure TypeScript with zero Svelte, SvelteKit, store, or UI imports. Move reactive/DOM glue to src/lib/stores/ or src/lib/components/.",
						},
					],
				},
			],
		},
	},
);
