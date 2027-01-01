<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';

	interface Occupant {
		id: number;
		name: string;
		color: string;
		active: boolean;
		inBlackHole: boolean;
	}
	interface Props {
		space: Space;
		column: number;
		row: number;
		occupants: Occupant[];
		hoppingPlayerId: number | null;
		highlighted: boolean;
	}
	let { space, column, row, occupants, hoppingPlayerId, highlighted }: Props = $props();

	const ribbon = $derived.by(() => {
		switch (space.kind) {
			case 'property':
				return `var(--sector-${space.colorGroup})`;
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'anomaly':
				return 'var(--space-anomaly)';
			case 'subspace':
				return 'var(--space-subspace)';
			case 'corner':
				if (space.corner === 'earth') return 'var(--corner-earth)';
				if (space.corner === 'black-hole') return 'var(--corner-blackhole)';
				return 'var(--corner-wormhole)';
		}
	});
	const detail = $derived.by(() => {
		if (space.kind === 'property' || space.kind === 'galaxy') return `${space.price} CR`;
		if (space.kind === 'corner') {
			if (space.corner === 'earth') return '+200 GRANT';
			if (space.corner === 'black-hole') return 'EVENT HORIZON';
			return 'WARP LINK';
		}
		return 'CARD DECK';
	});
</script>

<div
	class="tile"
	data-testid="tile-{space.index}"
	data-space-index={space.index}
	style="grid-column: {column}; grid-row: {row}; --ribbon: {ribbon};"
	class:highlighted
	aria-label="Sector {space.index}: {space.name}"
>
	<div class="tile-ribbon">
		<span class="tile-index font-mono">{String(space.index).padStart(2, '0')}</span>
		<svg class="tile-emblem" viewBox="0 0 20 20" aria-hidden="true">
			{#if space.kind === 'corner' && space.corner === 'black-hole'}
				<circle cx="10" cy="10" r="4" fill="var(--signal-crimson)" />
				<ellipse cx="10" cy="10" rx="8.5" ry="3" fill="none" stroke="var(--signal-amber)" stroke-width="1.4" transform="rotate(-20 10 10)" />
			{:else if space.kind === 'corner' && space.corner !== 'earth'}
				<circle cx="6" cy="10" r="3.4" fill="none" stroke="var(--signal-violet)" stroke-width="1.6" />
				<circle cx="14" cy="10" r="3.4" fill="none" stroke="var(--signal-ion)" stroke-width="1.6" />
			{:else if space.kind === 'corner'}
				<circle cx="10" cy="10" r="4.6" fill="none" stroke="var(--signal-mint)" stroke-width="1.6" />
				<circle cx="10" cy="10" r="1.8" fill="var(--signal-mint)" />
			{:else if space.kind === 'galaxy'}
				<circle cx="10" cy="10" r="2.4" fill="var(--space-galaxy)" />
				<path d="M3 10 Q10 4 17 10 Q10 16 3 10Z" fill="none" stroke="var(--space-galaxy)" stroke-width="1.3" />
			{:else if space.kind === 'anomaly'}
				<path d="M10 3 L13 10 L10 17 L7 10 Z" fill="var(--space-anomaly)" opacity="0.85" />
			{:else if space.kind === 'subspace'}
				<path d="M10 4 L13 12 L10 16 L7 12 Z" fill="none" stroke="var(--space-subspace)" stroke-width="1.6" />
				<circle cx="10" cy="10" r="1.6" fill="var(--space-subspace)" />
			{:else}
				<circle cx="10" cy="10" r="4.5" fill="none" stroke="var(--ribbon)" stroke-width="1.5" />
				<circle cx="10" cy="10" r="1.8" fill="var(--ribbon)" />
			{/if}
		</svg>
	</div>
	<p class="tile-name">{space.name}</p>
	<p class="tile-detail font-mono">{detail}</p>
	<div class="tile-dock" aria-hidden="true">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const occupant = occupants.find((o) => o.id === slot)}
			<div class="dock-slot">
				{#if occupant}
					<ShipToken
						id={occupant.id}
						name={occupant.name}
						color={occupant.color}
						position={space.index}
						active={occupant.active}
						inBlackHole={occupant.inBlackHole}
						hopping={hoppingPlayerId === occupant.id}
					/>
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border);
		border-top: 3px solid var(--ribbon);
		background: linear-gradient(180deg, var(--surface-elevated), var(--card) 55%);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.45);
		padding: 3px 4px;
	}
	.tile.highlighted {
		border-color: var(--signal-ion);
		box-shadow: 0 0 0 1px var(--signal-ion), 0 0 12px rgba(75, 225, 255, 0.45);
	}
	.tile-ribbon {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
	}
	.tile-index {
		font-size: clamp(9px, 1.2vw, 12px);
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--ribbon);
		font-variant-numeric: tabular-nums;
	}
	.tile-emblem {
		width: clamp(13px, 1.8vw, 18px);
		height: auto;
		flex: none;
	}
	.tile-name {
		flex: none;
		font-weight: 600;
		font-size: clamp(9px, 1.25vw, 13px);
		line-height: 1.15;
		white-space: normal;
		overflow-wrap: break-word;
		display: -webkit-box;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.tile-detail {
		flex: none;
		font-size: clamp(8px, 1vw, 11px);
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	/* The dock is the only flexible child: on short phone tiles (6×10, ~79px
	   rows) the name/ribbon/detail keep their full height and the 2×2 dock
	   scales down instead of crushing multi-word names to 2px. */
	.tile-dock {
		margin-top: auto;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		min-height: 0;
		flex: 1 1 0;
	}
	@media (max-width: 520px) {
		.tile {
			padding: 2px 3px;
		}
		.tile-index {
			font-size: 9px;
		}
		.tile-emblem {
			width: 13px;
		}
		.tile-name {
			/* 8px keeps the longest word ("Transmission") on one line in the
			   ~53px content width, so two-word names stay at exactly 2 lines. */
			font-size: 8px;
			line-height: 1.1;
		}
		.tile-detail {
			font-size: 8px;
		}
	}
	.dock-slot {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		border: 1px dashed rgba(132, 147, 173, 0.28);
		border-radius: 3px;
		perspective: 200px;
	}
</style>
