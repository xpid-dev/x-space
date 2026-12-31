<script lang="ts">
	import { spaceAt } from '$lib/engine/board';
	import type { SectorId } from '$lib/engine/types';
	import type { TileRect } from './ring-geometry';
	import SpaceEmblem from './SpaceEmblem.svelte';

	let { rect }: { rect: TileRect } = $props();

	const space = $derived(spaceAt(rect.index));
	const compact = $derived(rect.w < 84 || rect.h < 64);

	function accent(): string {
		switch (space.kind) {
			case 'earth':
				return 'var(--corner-earth)';
			case 'wormhole':
				return 'var(--corner-wormhole)';
			case 'blackhole':
				return 'var(--corner-blackhole)';
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'anomaly':
				return 'var(--space-anomaly)';
			case 'subspace':
				return 'var(--space-subspace)';
			case 'property':
				return `var(--sector-${space.sector})`;
		}
	}

	function sectorOf(): SectorId | undefined {
		return space.kind === 'property' ? space.sector : undefined;
	}

	const label = $derived(
		space.kind === 'property'
			? `${space.name}, Sector ${String(space.index).padStart(2, '0')}, ${space.price} CR`
			: `${space.name}, Sector ${String(space.index).padStart(2, '0')}`
	);
</script>

<div
	class="tile"
	class:compact
	class:corner={space.kind === 'earth' || space.kind === 'wormhole' || space.kind === 'blackhole'}
	style="left:{rect.x}px;top:{rect.y}px;width:{rect.w}px;height:{rect.h}px;--tile-accent:{accent()}"
	data-tile={space.index}
	role="img"
	aria-label={label}
	title={label}
>
	<!-- Sector header ribbon: orbital index + emblem -->
	<div class="ribbon">
		<span class="idx">{String(space.index).padStart(2, '0')}</span>
		<span class="emblem">
			<SpaceEmblem kind={space.kind} sector={sectorOf()} />
		</span>
	</div>

	{#if !compact}
		<div class="name">{space.name}</div>
		{#if space.kind === 'property'}
			<div class="readout">{space.price} CR</div>
		{:else if space.kind === 'earth'}
			<div class="readout mint">+200 CR</div>
		{:else if space.kind === 'wormhole'}
			<div class="readout violet">WARP +14</div>
		{:else if space.kind === 'blackhole'}
			<div class="readout crimson">EVENT HORIZON</div>
		{/if}
	{/if}

	<!-- 2×2 ship docking bay guides -->
	<div class="dock" aria-hidden="true">
		<span></span><span></span><span></span><span></span>
	</div>
</div>

<style>
	.tile {
		position: absolute;
		display: flex;
		flex-direction: column;
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.05), rgba(233, 238, 251, 0) 30%),
			var(--card);
		border: 1px solid var(--border);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 2px 6px rgba(0, 0, 0, 0.45);
		overflow: hidden;
	}

	.tile.corner {
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.06), rgba(233, 238, 251, 0) 34%),
			var(--surface-elevated);
		border-color: var(--border-strong);
	}

	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		padding: 2px 4px;
		background: color-mix(in srgb, var(--tile-accent) 16%, transparent);
		border-bottom: 2px solid var(--tile-accent);
		min-height: 0;
		flex: 0 0 auto;
	}

	.idx {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--tile-accent);
	}

	.emblem {
		width: 16px;
		height: 16px;
		flex: 0 0 auto;
	}

	.emblem :global(svg) {
		width: 100%;
		height: 100%;
	}

	.compact .emblem {
		width: 13px;
		height: 13px;
	}

	.name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 11px;
		line-height: 1.15;
		padding: 3px 4px 0;
		color: var(--foreground);
		overflow-wrap: break-word;
	}

	.readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
		padding: 2px 4px 0;
	}

	.readout.mint {
		color: var(--signal-mint);
	}
	.readout.violet {
		color: var(--signal-violet);
	}
	.readout.crimson {
		color: var(--signal-crimson);
	}

	/* 2×2 docking-bay quadrant guides (tokens overlay on top) */
	.dock {
		position: absolute;
		inset: auto 0 0 0;
		height: 46%;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		opacity: 0.5;
		pointer-events: none;
	}

	.dock span {
		border: 1px dashed rgba(132, 147, 173, 0.18);
		margin: -0.5px;
	}

	.compact .dock {
		display: none;
	}
</style>