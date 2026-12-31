import type { XSpaceSeam } from "$lib/stores/test-seam";

declare global {
	interface Window {
		/** Narrow E2E test hook — see `src/lib/stores/test-seam.ts`. */
		__xspace?: XSpaceSeam;
	}
}
