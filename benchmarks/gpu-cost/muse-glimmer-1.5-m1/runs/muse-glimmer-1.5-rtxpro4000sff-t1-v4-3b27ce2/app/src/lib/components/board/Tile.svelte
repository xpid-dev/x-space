<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';
	import SpaceEmblem from './SpaceEmblem.svelte';

	let {
		space,
		tokens,
		activePlayerId,
		row,
		col,
		fx = null,
	}: {
		space: Space;
		tokens: Player[];
		activePlayerId: number;
		row: number;
		col: number;
		fx: 'warp' | 'capture' | null;
	} = $props();

	function ribbonColor(): string {
		switch (space.kind) {
			case 'property':
				return `var(--sector-${space.colorGroup})`;
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'anomaly':
				return 'var(--space-anomaly)';
			case 'subspace':
				return 'var(--space-subspace)';
			case 'earth':
				return 'var(--corner-earth)';
			case 'wormhole':
				return 'var(--corner-wormhole)';
			case 'blackhole':
				return 'var(--corner-blackhole)';
		}
	}

	function readout(): string {
		switch (space.kind) {
			case 'property':
			case 'galaxy':
				return `${space.basePrice} CR`;
			case 'earth':
				return '+200 CR';
			case 'wormhole':
				return `→ ${space.warpTarget}`;
			case 'blackhole':
				return 'TRAP';
			case 'anomaly':
			case 'subspace':
				return 'DRAW';
		}
	}

	const pad = $derived(String(space.index).padStart(2, '0'));
</script>

<div
	data-testid="tile-{space.index}"
	class="tile relative flex min-h-0 min-w-0 flex-col overflow-hidden border border-border bg-[var(--surface-elevated)]"
	style="grid-row: {row + 1}; grid-column: {col + 1};"
>
	<div
		class="tile-header flex shrink-0 items-center justify-between px-1 pt-0.5"
		style="color: {ribbonColor()}"
	>
		<span
			class="font-mono font-bold tracking-[0.14em]"
			style="font-size: clamp(8px, 14cqw, 10px)"
			>{pad}</span
		>
		<SpaceEmblem {space} />
	</div>
	<p
		data-tile-name
		class="tile-name shrink-0 px-1 font-display font-semibold leading-[1.15]"
		style="font-size: clamp(7px, 12.5cqw, 12px)"
		title={space.name}
	>
		{space.name}
	</p>
	<p
		class="shrink-0 px-1 font-mono tracking-wider text-[var(--muted-foreground)]"
		style="font-size: clamp(7.5px, 13cqw, 10px)"
	>
		{readout()}
	</p>
	<div
		class="dock grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-0.5 border-t border-border p-1"
		style="border-top-color: {ribbonColor()}"
	>
		{#each Array.from({ length: 4 }, (_, slot) => slot) as slot (slot)}
			<div class="flex min-h-0 min-w-0 items-center justify-center">
				{#each tokens.filter((p) => p.id === slot) as player (player.id)}
					{#key `${player.id}-${space.index}`}
						<ShipToken
							playerId={player.id}
							hull={player.hull}
							color={player.color}
							space={space.index}
							active={player.id === activePlayerId}
							board
						/>
					{/key}
				{/each}
			</div>
		{/each}
	</div>
	{#if fx === 'warp'}
		<div class="fx-ring warp" aria-hidden="true"></div>
	{:else if fx === 'capture'}
		<div class="fx-ring capture" aria-hidden="true"></div>
	{/if}
</div>

<style>
	/* Tile text scales with the tile itself (cqw), not the viewport: a 65px
	   mobile tile must wrap its name, never ellipsize it. The dock (flex-1,
	   min-h-0) absorbs the extra line height, not the name. */
	.tile {
		container-type: inline-size;
	}
	.tile-header :global(svg) {
		width: clamp(14px, 22cqw, 24px);
		height: auto;
	}
	.tile-name {
		text-wrap: balance;
		overflow-wrap: break-word;
	}
	.fx-ring {
		position: absolute;
		inset: -20%;
		pointer-events: none;
		border-radius: 999px;
	}
	.fx-ring.warp {
		border: 2px solid var(--signal-violet);
		box-shadow: 0 0 24px rgba(143, 123, 255, 0.8);
		animation: fx-ring 850ms ease-out forwards;
	}
	.fx-ring.capture {
		border: 2px solid var(--corner-blackhole);
		box-shadow: 0 0 24px rgba(255, 92, 119, 0.8);
		animation: fx-ring 800ms ease-out forwards;
	}
	@keyframes fx-ring {
		from { transform: scale(0.4); opacity: 1; }
		to { transform: scale(1.15); opacity: 0; }
	}
	@media (prefers-reduced-motion: reduce) {
		.fx-ring { animation: none; opacity: 0; }
	}
</style>
