<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import { cellForIndex, ribbonColor, tileReadout } from './geometry';
	import ShipToken from './ShipToken.svelte';

	let {
		space,
		ships,
		activeShipId,
		settled,
	}: { space: Space; ships: { player: Player; displayPos: number }[]; activeShipId: number; settled: boolean } = $props();

	const cell = $derived(cellForIndex(space.index));
	const onTile = $derived(ships.filter((s) => s.displayPos === space.index));

function emblem(): string {
		if (space.kind === 'corner') {
			if (space.corner === 'earth') return 'globe';
			if (space.corner === 'black-hole') return 'accretion';
			return 'vortex';
		}
		if (space.kind === 'galaxy') return 'spiral';
		if (space.kind === 'card') return space.deck === 'anomaly' ? 'flare' : 'dish';
		return 'orb';
	}
</script>

<section
	class="tile"
	style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1};"
	data-space={space.index}
	aria-label="Sector {space.index}: {space.name}"
>
	<div class="tile-ribbon" style="background: {ribbonColor(space)}">
		<span class="tile-index">{String(space.index).padStart(2, '0')}</span>
		<svg viewBox="0 0 24 24" class="tile-emblem" aria-hidden="true">
			{#if emblem() === 'globe'}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="4" ry="8" fill="none" stroke="currentColor" stroke-width="1.5" />
				<line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" stroke-width="1.5" />
			{:else if emblem() === 'accretion'}
				<circle cx="12" cy="12" r="3" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-25 12 12)" />
			{:else if emblem() === 'vortex'}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3" />
				<circle cx="12" cy="12" r="3.5" fill="currentColor" />
			{:else if emblem() === 'spiral'}
				<path d="M12 12 m-1 0 a1 1 0 0 1 1 1 a2.5 2.5 0 0 1 -2.5 2.5 a5 5 0 0 1 -5 -5 a8 8 0 0 1 8 -8" fill="none" stroke="currentColor" stroke-width="2" />
			{:else if emblem() === 'flare'}
				<polygon points="12,3 14,10 21,12 14,14 12,21 10,14 3,12 10,10" fill="currentColor" />
			{:else if emblem() === 'dish'}
				<path d="M4 16 A9 9 0 0 1 20 8" fill="none" stroke="currentColor" stroke-width="2" />
				<line x1="20" y1="8" x2="12" y2="16" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="16" r="2" fill="currentColor" />
			{:else}
				<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-20 12 12)" />
			{/if}
		</svg>
	</div>
	<div class="tile-body">
		<p class="tile-name">{space.name === 'Subspace Transmission' ? 'Subspace' : space.name}</p>
		<p class="tile-readout">{tileReadout(space)}</p>
	</div>
	<div class="tile-dock" aria-hidden="false">
		{#each [0, 1, 2, 3] as slot (slot)}
			{#if onTile[slot]}
				{#key `${onTile[slot].player.id}-${onTile[slot].displayPos}`}
					<ShipToken
						hull={onTile[slot].player.hull}
						color={onTile[slot].player.color}
						name={onTile[slot].player.name}
						space={space.index}
						settled={settled}
						active={onTile[slot].player.id === activeShipId}
					/>
				{/key}
			{:else}
				<span class="dock-cell"></span>
			{/if}
		{/each}
	</div>
</section>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 0.08);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		padding: 0.15rem 0.3rem;
		color: #060a13;
		flex: none;
	}
	.tile-index {
		font-family: var(--font-mono);
		font-size: clamp(0.5rem, 1.2vw, 0.7rem);
		font-weight: 700;
		letter-spacing: 0.12em;
		font-variant-numeric: tabular-nums;
	}
	.tile-emblem {
		width: clamp(0.8rem, 2vw, 1.1rem);
		height: clamp(0.8rem, 2vw, 1.1rem);
		flex: none;
	}
	.tile-body {
		padding: 0.15rem 0.3rem 0;
		flex: none;
	}
	.tile-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: clamp(0.55rem, 1.4vw, 0.8rem);
		line-height: 1.05;
		white-space: normal;
		overflow-wrap: break-word;
	}
	.tile-readout {
		font-family: var(--font-mono);
		font-size: clamp(0.5rem, 1.3vw, 0.7rem);
		letter-spacing: 0.1em;
		line-height: 1.05;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.tile-dock {
		/* Absorbs all slack/shortfall: ribbon + readout never shrink, the
		   dock (and its scaling tokens) give way instead. */
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
		gap: 2px;
		margin: auto 0.25rem 0.25rem;
		padding: 2px;
		background: var(--border-strong);
		border: 1px solid var(--border);
		border-radius: 4px;
		flex: 1 1 auto;
		min-height: 0;
	}
	.dock-cell {
		display: block;
		background: #05080f;
	}
	@media (max-width: 520px) {
		/* Narrow tiles (~45px wide): keep the full name + a compact readout
		   visible. Wrap long single words onto a second line instead of
		   clipping them, and cut padding so the text fits the tile. */
		.tile-ribbon {
			padding: 2px 3px;
		}
		.tile-index {
			font-size: 0.55rem;
		}
		.tile-body {
			padding: 2px 1px 0;
		}
		.tile-name {
			/* Sized so the longest single word (Triangulum) fits one line;
			   multi-word names wrap on word boundaries. */
			font-size: 0.48rem;
			line-height: 1.05;
			overflow-wrap: break-word;
		}
		.tile-readout {
			font-size: 0.45rem;
			letter-spacing: 0.02em;
		}
		.tile-emblem {
			width: 0.65rem;
			height: 0.65rem;
		}
		.tile-dock {
			margin: auto 0.2rem 0.2rem;
		}
	}
	@media (prefers-reduced-motion: no-preference) {
		.tile:hover {
			transform: translateZ(4px);
		}
	}
</style>
