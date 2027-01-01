/** Narrow E2E determinism seam: queue forced dice consumed by +page before the engine. */
declare global {
	interface Window {
		__xspace?: {
			queueDice: (dice: [number, number][]) => void;
		};
	}
}

export {};
