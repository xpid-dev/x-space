import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests/e2e",
	fullyParallel: true,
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
	],
	webServer: {
		command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
		url: "http://127.0.0.1:4173",
		reuseExistingServer: !process.env.CI,
		timeout: 30_000,
	},
});
