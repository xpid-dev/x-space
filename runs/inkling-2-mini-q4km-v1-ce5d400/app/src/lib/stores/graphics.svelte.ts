/**
 * Reactive Graphics Mode store.
 *
 * A thin Svelte 5 wrapper over the pure graphics helpers in ./graphics.ts.
 * Toggling this store never touches game state — the player keeps playing
 * in place while the visual layer switches underneath.
 */
import {
	type GraphicsMode,
	loadStoredGraphicsMode,
	persistGraphicsMode,
	readGraphicCapabilities,
	resolveGraphicsMode,
} from "$lib/stores/graphics";

class GraphicsStore {
	mode = $state<GraphicsMode>(
		resolveGraphicsMode(readGraphicCapabilities(), loadStoredGraphicsMode()),
	);

	/** Set a mode explicitly; a no-op when unchanged. */
	set(next: GraphicsMode): void {
		if (next === this.mode) return;
		this.mode = next;
		persistGraphicsMode(next);
	}

	/** Toggle between Classic HUD and Enhanced Visuals. */
	toggle(): void {
		this.set(this.mode === "enhanced" ? "classic" : "enhanced");
	}
}

export const graphicsStore = new GraphicsStore();
