import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests/e2e",
	fullyParallel: true,
	// Cap parallelism: the long scripted economy test needs headroom under
	// the 30s per-test ceiling when many browsers contend for the machine
	// (and the screenshot phase runs in parallel during `npm run verify`).
	workers: Math.min(Number(process.env.PLAYWRIGHT_WORKERS) || 4, 4),
	forbidOnly: !!process.env.CI,
	retries: 0,
	maxFailures: 5,
	timeout: 30_000,
	expect: { timeout: 5_000 },
	use: {
		baseURL: "http://127.0.0.1:4173",
		actionTimeout: 10_000,
		navigationTimeout: 15_000,
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
		},
		{
			// Tablet viewport (768x1024) — the middle layout tier.
			name: "tablet-chromium",
			use: {
				viewport: { width: 768, height: 1024 },
				hasTouch: true,
				isMobile: true,
			},
		},
		{
			// The game must be playable on a phone: every spec also runs at a
			// touch-emulated mobile viewport (390x844).
			name: "mobile-chromium",
			use: {
				viewport: { width: 390, height: 844 },
				hasTouch: true,
				isMobile: true,
			},
		},
	],
	webServer: {
		command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
		url: "http://127.0.0.1:4173",
		reuseExistingServer: !process.env.CI,
		timeout: 30_000,
	},
});
