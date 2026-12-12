<script lang="ts">
	import { BOARD } from '$lib/engine/board';
	import type { GameState, Occupant } from '$lib/engine/types';
import type { VisualSettings } from '$lib/stores/graphics.svelte';
	import type { Snippet } from 'svelte';
	import SpaceBackdrop from './space-backdrop.svelte';
	import SpaceTile from './space-tile.svelte';

	let {
		/** Space index → ship markers, straight from `tokenSlotsMap(state)`. */
		tokens = new Map(),
		/** The live match — tiles paint their ownership chrome from it. */
		state = undefined,
		/** The HUD deck, painted into the empty middle of the board. */
		children = undefined,
		/** What this browser may paint *behind* the board (`undefined` = nothing). */
		visuals = undefined,
	}: {
		tokens?: ReadonlyMap<number, readonly Occupant[]>;
		state?: GameState;
		children?: Snippet;
		visuals?: VisualSettings;
	} = $props();
</script>

<div class="board" data-visuals={visuals?.mode ?? ''} data-quality={visuals?.tier ?? ''} role="group" aria-label="Space Monopoly board: 28 spaces, clockwise from Earth" data-testid="board">
	{#if visuals !== undefined}
		<div class="board__backdrop" data-testid="backdrop">
			<SpaceBackdrop game={state} {visuals} />
		</div>
	{/if}

	{#each BOARD as space (space.index)}
		<SpaceTile {space} {state} occupants={tokens.get(space.index) ?? []} />
	{/each}

	{#if children}
		<div class="board__center" data-testid="center-hud">
			{@render children()}
		</div>
	{/if}
</div>
