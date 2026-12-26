<script lang="ts">
	import { SPACES } from "$lib/engine/board";
	import type { GameState, Player } from "$lib/engine/types";
	import type { FlybyFx, WarpFx } from "$lib/view/fx";
	import { HUD_VOID, gridCellForIndex } from "./geometry";
	import SpaceTile from "./SpaceTile.svelte";
	import type { Snippet } from "svelte";

	interface Props {
		players: Player[];
		/** Animation-aware display positions, keyed by player id. */
		displayPositions: Record<number, number>;
		activePlayerId: number;
		hud: Snippet;
		/** Full game state for tile Property Inspectors (read-only). */
		state?: GameState;
		/** Ownership/development snapshot per owned space index. */
		tileInfo?: Record<
			number,
			{ ownerId: number; tier: number; mortgaged: boolean; rent: number; ownerColor: string; ownerName: string }
		>;
		/** Enhanced Visuals: translucent root so the starfield shows through. */
		enhanced?: boolean;
		warpFx?: WarpFx | null;
		flyby?: FlybyFx | null;
		/** Stepped tiles per player id, for the motion-trail glow. */
		trail?: Record<number, number[]>;
	}

	let { players, displayPositions, activePlayerId, hud, tileInfo = {}, state, enhanced = false, warpFx = null, flyby = null, trail = {} }: Props = $props();

	const trailSet = $derived(new Set(Object.values(trail).flat()));
	/** Persistent while a ship is trapped: display position on 14 + engine trap flag. */
	const blackHoleActive = $derived(
		players.some((p) => displayPositions[p.id] === 14 && p.inBlackHole),
	);

	function occupantsFor(index: number): Player[] {
		return players.filter((p) => displayPositions[p.id] === index);
	}
</script>

<div
	class="relative z-10 grid h-full w-full min-h-0 gap-1 p-1 sm:gap-1.5 sm:p-1.5 {enhanced
		? 'bg-[#05070f]/60'
		: 'bg-[#05070f]'}"
	style="grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr);"
	role="grid"
	aria-label="Space board"
>
	{#each SPACES as space (space.index)}
		{@const cell = gridCellForIndex(space.index)}
		<SpaceTile
			{space}
			occupants={occupantsFor(space.index)}
			tileInfo={tileInfo[space.index]}
			{activePlayerId}
			{state}
			col={cell.col + 1}
			row={cell.row + 1}
			{enhanced}
			{warpFx}
			{flyby}
			inTrail={trailSet.has(space.index)}
			{blackHoleActive}
		/>
	{/each}

	<div
		class="min-h-0 min-w-0 overflow-hidden"
		style="grid-column: {HUD_VOID.startCol} / {HUD_VOID.endCol}; grid-row: {HUD_VOID.startRow} / {HUD_VOID.endRow};"
	>
		{@render hud()}
	</div>
</div>
