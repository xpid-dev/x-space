import { describe, expect, it } from "vitest";
import workflow from "../../.github/workflows/deploy.yml?raw";

// Regression test for REV-1: SvelteKit rejects a paths.base that is not
// root-relative ("must either be the empty string or a root-relative path
// that starts but doesn't end with '/'"), so the deploy workflow's
// BASE_PATH must carry a leading slash. Without it every push to main
// failed at `npm run build` and nothing deployed.
function basePathValue(): string {
	const match = workflow.match(/BASE_PATH=(.+?)\s+npm run build/);
	expect(match, "deploy.yml must build with BASE_PATH").not.toBeNull();
	return match?.[1] ?? "";
}

describe("deploy workflow BASE_PATH", () => {
	it("sets a root-relative BASE_PATH when building", () => {
		const raw = basePathValue();
		expect(raw.startsWith("/")).toBe(true);
		expect(raw.endsWith("/")).toBe(false);
		expect(raw).toContain("github.event.repository.name");
	});

	it("produces a SvelteKit-valid base path for a sample repo name", () => {
		const resolved = basePathValue().replace(/\$\{\{[^}]+\}\}/, "x-space");
		expect(resolved).toBe("/x-space");
		expect(resolved.startsWith("/")).toBe(true);
		expect(resolved.endsWith("/")).toBe(false);
	});
});
