/**
 * Ambient shim for the E2E specs: they run under Playwright's Node runtime,
 * but the SvelteKit TS project has no @types/node (deliberately — the app
 * itself is pure browser code). This declares only the surface the specs use.
 */
declare module "node:module" {
	export function createRequire(filename: string | URL): {
		resolve(id: string): string;
		(id: string): unknown;
	};
}
