<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import CelestialIcon from './CelestialIcon.svelte';
	import ShipToken from './ShipToken.svelte';

	let {
		space,
		tokens,
		activePlayerId,
		fx = null,
		row,
		col,
	}: {
		space: Space;
		tokens: Player[];
		activePlayerId: number;
		fx?: 'warp' | 'capture' | 'earth' | null;
		row: number;
		col: number;
	} = $props();

	const readout = $derived(
		space.kind === 'property'
			? `${space.price} CR`
			: space.kind === 'corner'
				? space.corner === 'earth'
					? '+200 CR'
					: space.corner === 'black-hole'
						? 'TRAP'
						: 'WARP 14'
				: space.kind === 'galaxy'
					? 'GATE'
					: 'DRAW',
	);
</script>

<div
	class="tile flex flex-col overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface-elevated)] shadow-[0_3px_0_rgba(0,0,0,0.55),inset_0_1px_0_rgba(233,238,251,0.08)]"
	class:tile-active={tokens.some((t) => t.id === activePlayerId)}
	class:tile-warp={fx === 'warp'}
	class:tile-capture={fx === 'capture'}
	class:tile-earth={fx === 'earth'}
	style="grid-row: {row}; grid-column: {col};"
	data-space={space.index}
	data-kind={space.kind}
>
	<!-- Readout shares the index row so small tiles keep a real docking bay:
	     a separate readout row + wrapping name starved the dock to ~11px on
	     mobile (390px), leaving ship tokens no room to render. -->
	<div class="flex items-center gap-1 px-1 pt-0.5 sm:pt-1" style="color: {space.color}">
		<span class="font-mono text-[9px] font-semibold leading-none tabular-nums sm:text-[11px]">
			{String(space.index).padStart(2, '0')}
		</span>
		<span class="h-[3px] min-w-0 flex-1 rounded" style="background: {space.color}"></span>
		<span class="font-mono text-[8px] leading-none tabular-nums text-[var(--muted-foreground)] sm:text-[10px]">
			{readout}
		</span>
	</div>
	<div class="flex min-h-0 items-center gap-1 px-1">
		<!-- Icon only on wide tiles: on tablet/mobile it steals ~28px from
		     the name, forcing truncation of long names (QA-2). -->
		<div class="tile-icon hidden h-6 w-6 shrink-0">
			<CelestialIcon {space} />
		</div>
		<!-- Never truncate: names wrap at word boundaries, and the font
		     scales with the tile itself (cqw) so the longest word
		     ("Transmission") always fits the available width. -->
		<p class="tile-name min-w-0 font-display font-semibold">
			{space.name}
		</p>
	</div>
	<div
		class="mt-auto grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden p-0.5"
		role="group"
		aria-label="Ship docking bay"
	>
		{#each tokens as token (token.id)}
			<ShipToken
				id={token.id}
				hull={token.hull}
				color={token.color}
				name={token.name}
				position={token.position}
				trapped={token.inBlackHole}
				active={token.id === activePlayerId}
			/>
		{/each}
	</div>
</div>

<style>
	.tile {
		min-width: 0;
		min-height: 0;
		/* Query container so the name scales with the tile, not the
		   viewport breakpoint — tile width varies with the ring aspect. */
		container-type: inline-size;
	}
	.tile-name {
		/* Longest word (~7em) must fit: 8.5cqw keeps it inside the name
		   column with the icon shown (≥120px tiles) or without it. */
		font-size: clamp(7px, 8.5cqw, 12px);
		line-height: 1.15;
		overflow-wrap: normal;
	}
	@container (min-width: 120px) {
		.tile-icon {
			display: block;
		}
	}
	.tile-active {
		border-color: var(--signal-ion);
		box-shadow:
			0 0 0 1px var(--signal-ion),
			0 3px 0 rgba(0, 0, 0, 0.55),
			0 0 14px rgba(75, 225, 255, 0.35);
	}
	.tile-warp {
		animation: fx-ring 650ms ease-out;
		border-color: var(--signal-violet);
	}
	.tile-capture {
		animation: fx-ring 800ms ease-out;
		border-color: var(--signal-crimson);
	}
	.tile-earth {
		animation: fx-ring 650ms ease-out;
		border-color: var(--signal-mint);
	}
	@keyframes fx-ring {
		0% {
			box-shadow: 0 0 0 0 rgba(75, 225, 255, 0.65);
		}
		100% {
			box-shadow: 0 0 0 10px rgba(75, 225, 255, 0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile-warp,
		.tile-capture,
		.tile-earth {
			animation: none;
		}
	}
</style>
