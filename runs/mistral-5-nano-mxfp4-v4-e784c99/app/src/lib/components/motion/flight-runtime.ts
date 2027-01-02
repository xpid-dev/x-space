import { type ActiveEffect, type EffectPayload, effectDuration } from "./choreography";

/** Owns visual effect lifetimes independently of the causal flight timeline. */
export class EffectRuntime {
	#timers = new Map<number, ReturnType<typeof setTimeout>>();
	#effects: ActiveEffect[] = [];
	#key = 0;
	#disposed = false;

	constructor(
		private readonly onChange: (effects: readonly ActiveEffect[]) => void,
		private readonly onEmpty: () => void,
	) {}

	get active(): boolean {
		return this.#effects.length > 0;
	}

	show(effect: EffectPayload, scale: number, enabled: boolean): void {
		if (this.#disposed || !enabled) return;
		const key = ++this.#key;
		this.#effects = [...this.#effects, { ...effect, key }];
		this.onChange(this.#effects);
		const duration = effectDuration(effect.kind, scale, effect.durationMs);
		const timer = setTimeout(() => {
			this.#timers.delete(key);
			this.#effects = this.#effects.filter((candidate) => candidate.key !== key);
			this.onChange(this.#effects);
			if (this.#effects.length === 0) this.onEmpty();
		}, duration);
		this.#timers.set(key, timer);
	}

	clear(): void {
		for (const timer of this.#timers.values()) clearTimeout(timer);
		this.#timers.clear();
		this.#effects = [];
		this.onChange([]);
	}

	dispose(): void {
		this.clear();
		this.#disposed = true;
	}
}
