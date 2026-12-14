/**
 * Space Monopoly — Graphics Mode store (Svelte 5 runes).
 *
 * Thin reactive wrapper around the persisted graphics mode. The game rules
 * never read this — only the view layer — so toggling mid-game can never
 * reset or disturb game state.
 *
 * Reads the stored choice once at module init; when none is stored, the
 * device capability probe picks the default.
 */
import { defaultGraphicsMode, type GraphicsMode } from "$lib/graphics/detect";
import { readStoredGraphicsMode, writeStoredGraphicsMode } from "$lib/graphics/graphics-storage";

function initialMode(): GraphicsMode {
	return readStoredGraphicsMode() ?? defaultGraphicsMode();
}

class GraphicsStore {
	/** Persisted user choice ("classic" | "enhanced"), or the detected default. */
	mode = $state<GraphicsMode>(initialMode());

	get enhanced(): boolean {
		return this.mode === "enhanced";
	}

	set(next: GraphicsMode): void {
		if (this.mode === next) return;
		this.mode = next;
		writeStoredGraphicsMode(next);
	}

	toggle(): void {
		this.set(this.enhanced ? "classic" : "enhanced");
	}
}

export const graphics = new GraphicsStore();
