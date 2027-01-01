declare global {
	interface Window {
		/** E2E seam: queue of [d1, d2] pairs consumed one per roll. */
		__xspaceTestDice?: number[][];
	}
}

export {};
