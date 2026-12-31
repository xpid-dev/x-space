<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import { bayRect, type Rect } from './geometry';
	import { orbitLabel } from './fleet';
	import Emblem from './Emblem.svelte';

	let { space, rect }: { space: Space; rect: Rect } = $props();

	const CORNERS = new Set([0, 7, 14, 21]);

	const SECTOR_VARS: Record<string, string> = {
		'inner-rock': 'var(--sector-inner-rock)',
		'red-frontier': 'var(--sector-red-frontier)',
		'asteroid-belt': 'var(--sector-asteroid-belt)',
		'jovian-system': 'var(--sector-jovian-system)',
		'ringed-sector': 'var(--sector-ringed-sector)',
		'ice-giants': 'var(--sector-ice-giants)',
		'kuiper-edge': 'var(--sector-kuiper-edge)',
		'home-orbit': 'var(--sector-home-orbit)',
	};

	const sectorColor = $derived.by(() => {
		switch (space.kind) {
			case 'earth':
				return 'var(--corner-earth)';
			case 'wormhole':
				return 'var(--corner-wormhole)';
			case 'blackhole':
				return 'var(--corner-blackhole)';
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'card':
				return space.deck === 'anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)';
			case 'property':
				return SECTOR_VARS[space.group] ?? 'var(--border-strong)';
		}
	});

	const readout = $derived.by(() => {
		switch (space.kind) {
			case 'earth':
				return `+${space.grant} CR`;
			case 'wormhole':
				return `WARP → ${orbitLabel(space.destination)}`;
			case 'blackhole':
				return 'EVENT HORIZON';
			case 'galaxy':
				return `GATE · ${space.price} CR`;
			case 'card':
				return space.deck === 'anomaly' ? 'ANOMALY DECK' : 'SUBSPACE DECK';
			case 'property':
				return `${space.price} CR`;
		}
	});

	const isCorner = $derived(CORNERS.has(space.index));
	const bay = $derived(bayRect(rect));
	const bayPad = $derived(Math.max(2, rect.w * 0.05));
	const unit = $derived(Math.min(rect.w, rect.h));
	/**
	 * Tiering keeps names legible at every viewport: large and medium tiles
	 * carry the name + readout (the readout wraps, never ellipsizes), compact
	 * tiles (phones) show only the orbit index, emblem and docking bay.
	 */
	const tier = $derived(unit >= 96 ? 'large' : unit >= 64 ? 'medium' : 'compact');
</script>

<div
	class="tile"
	class:tile-corner={isCorner}
	class:tile-large={tier === 'large'}
	class:tile-medium={tier === 'medium'}
	class:tile-compact={tier === 'compact'}
	style="--u: {unit}px; --sector: {sectorColor}; --bayw: {bay.w + bayPad + 3}px;"
	data-tile={space.index}
>
	<div class="tile-ribbon">
		<span class="orbit-index">{orbitLabel(space.index)}</span>
		<span class="tile-emblem"><Emblem {space} /></span>
	</div>
	<div class="tile-body">
		<div class="tile-name">{space.name}</div>
		<div class="tile-readout">{readout}</div>
	</div>
	<div
		class="tile-bay"
		aria-hidden="true"
		style="right: {bayPad}px; bottom: {bayPad}px; width: {bay.w}px; height: {bay.h}px;"
	>
		<span class="bay-slot"></span>
		<span class="bay-slot"></span>
		<span class="bay-slot"></span>
		<span class="bay-slot"></span>
	</div>
</div>

<style>
	.tile {
		position: relative;
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.045), transparent 26%),
			var(--surface-elevated);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			0 2px 6px rgba(0, 0, 0, 0.45);
		overflow: hidden;
	}

	.tile-corner {
		border-color: var(--border-strong);
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.06), transparent 30%),
			linear-gradient(
				180deg,
				color-mix(in srgb, var(--sector) 9%, var(--surface-elevated)),
				var(--surface-elevated)
			);
	}

	.tile-ribbon {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		height: calc(var(--u) * 0.3);
		min-height: 11px;
		padding: 0 max(2px, calc(var(--u) * 0.06));
		background: color-mix(in srgb, var(--sector) 20%, var(--card));
		border-bottom: 1px solid color-mix(in srgb, var(--sector) 45%, transparent);
		color: var(--sector);
	}

	.orbit-index {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: max(6.5px, calc(var(--u) * 0.135));
		letter-spacing: 0.08em;
		color: color-mix(in srgb, var(--sector) 72%, var(--foreground));
	}

	.tile-emblem {
		width: max(9px, calc(var(--u) * 0.2));
		height: max(9px, calc(var(--u) * 0.2));
		flex: none;
	}

	/* Top-left name block; the docking bay owns the bottom-right corner, so
	   names get the full tile width instead of a reserved right column. */
	.tile-body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		gap: calc(var(--u) * 0.03);
		padding: max(2px, calc(var(--u) * 0.04));
	}

	.tile-compact .tile-body {
		display: none;
	}

	.tile-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: max(8px, calc(var(--u) * 0.145));
		line-height: 1.12;
		color: var(--foreground);
		hyphens: auto;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.tile-large .tile-name {
		font-size: max(9px, calc(var(--u) * 0.13));
	}

	.tile-readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: max(6px, min(calc(var(--u) * 0.07), 11px));
		line-height: 1.25;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
		/* Wrap instead of ellipsizing: every readout renders in full at every
		   tier; break-word is the safety net for extreme narrow bands. */
		overflow-wrap: break-word;
		/* Stop before the bottom-right docking bay so glyphs never paint
		   over the slot grid. */
		padding-right: var(--bayw);
	}

	.tile-bay {
		position: absolute;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 1px;
		pointer-events: none;
	}

	.bay-slot {
		border: 1px solid color-mix(in srgb, var(--border-strong) 70%, transparent);
		border-radius: 2px;
		background: rgba(6, 10, 19, 0.4);
		box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.5);
	}
</style>
