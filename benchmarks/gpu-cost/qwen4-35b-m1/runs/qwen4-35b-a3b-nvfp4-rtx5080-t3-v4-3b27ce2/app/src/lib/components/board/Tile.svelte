<script lang="ts">
	import type { Space } from '../../engine/types';
	import { isCorner } from '../../engine/board';
	import { pad2, ringCell } from './geometry';
	import { accentVar, readoutFor, shortName } from './sectors';
	import DockingBay from './DockingBay.svelte';
	import Emblem from './Emblem.svelte';

	let { space, compact = false }: { space: Space; compact?: boolean } = $props();

	const cell = $derived(ringCell(space.index));
	const corner = $derived(isCorner(space.index));
	const accent = $derived(accentVar(space));
	const label = $derived(`${pad2(space.index)} ${space.name} — ${readoutFor(space)}`);
</script>

<article
	class="tile"
	class:corner
	class:compact
	style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1}; --accent: {accent};"
	aria-label={label}
	data-testid="tile-{pad2(space.index)}"
	data-index={space.index}
>
	<header class="ribbon">
		<span class="ribbon-index">{pad2(space.index)}</span>
		{#if corner}<span class="corner-tick"></span>{/if}
	</header>
	<div class="tile-body">
		<div class="emblem"><Emblem {space} /></div>
		<div class="tile-name">{shortName(space)}</div>
		<div class="tile-readout">{readoutFor(space)}</div>
	</div>
	<!-- Reserves the docking-bay zone so tile copy never collides with ship tokens. -->
	<div class="dock-space" aria-hidden="true"></div>
	<DockingBay />
</article>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		--ribbon-h: max(11px, calc(var(--tile-min, 60px) * 0.155));
		background: linear-gradient(165deg, var(--surface-elevated) 0%, var(--card) 72%);
		border: 1px solid var(--border);
		border-radius: 4px;
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			0 2px 6px rgba(0, 0, 0, 0.45);
	}

	.tile.corner {
		border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
		background: linear-gradient(165deg, color-mix(in srgb, var(--accent) 9%, var(--surface-elevated)) 0%, var(--card) 75%);
	}

	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: var(--ribbon-h);
		flex: none;
		padding: 0 0.35em;
		background: var(--accent);
		color: #060a13;
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: max(8.5px, calc(var(--tile-min, 60px) * 0.105));
		letter-spacing: 0.1em;
		font-variant-numeric: tabular-nums;
	}

	.corner-tick {
		width: calc(var(--tile-min, 60px) * 0.07);
		height: calc(var(--tile-min, 60px) * 0.07);
		border: 1.5px solid rgba(6, 10, 19, 0.75);
		border-radius: 1px;
		transform: rotate(45deg);
	}

	.tile-body {
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: calc(var(--tile-min, 60px) * 0.015);
		padding: 2px;
	}

	.dock-space {
		/* Mirrors the DockingBay zone (top 60% of the tile) so copy stays above tokens. */
		flex: none;
		height: 40%;
	}

	.emblem {
		width: calc(var(--tile-min, 60px) * 0.19);
		height: calc(var(--tile-min, 60px) * 0.19);
		color: var(--accent);
		flex: none;
	}

	.tile-name {
		max-width: 96%;
		text-align: center;
		font-size: max(7px, calc(var(--tile-min, 60px) * 0.1));
		font-weight: 600;
		letter-spacing: 0.05em;
		line-height: 1.12;
		color: var(--foreground);
	}

	.tile-readout {
		font-family: var(--font-mono);
		font-size: max(6.5px, calc(var(--tile-min, 60px) * 0.078));
		letter-spacing: 0.06em;
		line-height: 1.2;
		text-align: center;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}

	/* Narrow tiles (mobile): index ribbon + emblem only — sub-8px copy is noise. */
	.compact .tile-name,
	.compact .tile-readout {
		display: none;
	}

	.compact .emblem {
		width: calc(var(--tile-min, 60px) * 0.44);
		height: calc(var(--tile-min, 60px) * 0.44);
	}
</style>