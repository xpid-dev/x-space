import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests/e2e",
	fullyParallel: true,
	// Serial: this container caps the whole cgroup at 256 pids (pids.max)
	// and each Chromium instance costs ~45-67 tasks, so parallel workers
	// starve browser thread creation (pthread_create EAGAIN). The harness
	// environment exports PLAYWRIGHT_WORKERS=4, so the cap must be
	// unconditional, not an env override.
	workers: 1,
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
