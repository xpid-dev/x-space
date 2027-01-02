import type { XSpaceSeam } from "$lib/stores/test-seam.svelte";

// See https://svelte.dev/docs/kit/types#app — App.Error/Locals/PageData
// intentionally untyped until a milestone needs them.

/**
 * Typed E2E/test seam. Shipped unconditionally in the static bundle (a
 * harmless static SPA; build-time env gating would silently drop it from
 * the `vite preview` build the Playwright suite tests — rfc-review #2).
 */
declare global {
	interface Window {
		__xspace?: XSpaceSeam;
	}
}
