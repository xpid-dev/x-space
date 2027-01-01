import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	test: {
		include: ["src/**/*.{test,spec}.{js,ts}", "scripts/**/*.test.mjs"],
		testTimeout: 5000,
		hookTimeout: 10000,
		teardownTimeout: 5000,
		// Fail-fast ceiling mirroring Playwright's maxFailures: 5. Best-effort — Vitest
		// checks bail against an async failure count, so cancellation can overshoot;
		// the per-test timeout above remains the hard bound.
		bail: 5,
		passWithNoTests: true,
	},
});
