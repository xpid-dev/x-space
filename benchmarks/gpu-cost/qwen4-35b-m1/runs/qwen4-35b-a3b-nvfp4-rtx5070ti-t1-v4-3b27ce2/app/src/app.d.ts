// See https://svelte.dev/docs/kit/types#app.d.ts
import type { XSpaceTestSeam } from "$lib/stores/game.svelte";

declare global {
	interface Window {
		/** Typed E2E test seam (installed client-side by the root page effect). */
		__XSPACE__?: XSpaceTestSeam;
	}
}
