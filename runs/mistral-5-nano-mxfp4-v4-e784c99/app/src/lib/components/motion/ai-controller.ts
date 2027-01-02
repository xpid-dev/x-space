/** One generation-owned timer; view readiness is supplied by GameScreen. */
export class AiTurnController {
	#timer: ReturnType<typeof setTimeout> | null = null;
	#generation = 0;
	#paused = false;
	#disposed = false;

	constructor(private readonly step: () => void) {}

	update(ready: boolean, delayMs: number): void {
		this.invalidateTimer();
		if (this.#disposed || this.#paused || !ready) return;
		const generation = this.#generation;
		this.#timer = setTimeout(
			() => {
				if (this.#disposed || this.#paused || generation !== this.#generation) return;
				this.#timer = null;
				this.step();
			},
			Math.max(0, delayMs),
		);
	}

	pause(): void {
		this.#paused = true;
		this.invalidateTimer();
	}

	resume(): void {
		this.#paused = false;
	}

	invalidateTimer(): void {
		this.#generation += 1;
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
	}

	dispose(): void {
		this.#disposed = true;
		this.invalidateTimer();
	}
}
