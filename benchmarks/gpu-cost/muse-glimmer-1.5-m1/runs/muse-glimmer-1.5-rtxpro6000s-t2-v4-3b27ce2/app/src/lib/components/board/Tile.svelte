<script lang="ts">
	import type { Player, Space } from '$lib/engine/types.js';
	import ShipToken from './ShipToken.svelte';

	export interface Occupant {
		player: Player;
		playerIndex: number;
	}

	let {
		space,
		row,
		col,
		occupants,
		activePlayerId,
		hoppingPlayerId,
	}: {
		space: Space;
		row: number;
		col: number;
		occupants: Occupant[];
		activePlayerId: string;
		hoppingPlayerId: string | null;
	} = $props();

	const GROUP_COLORS: Record<string, string> = {
		'inner-rock': 'var(--sector-inner-rock)',
		'red-frontier': 'var(--sector-red-frontier)',
		'asteroid-belt': 'var(--sector-asteroid-belt)',
		'jovian-system': 'var(--sector-jovian-system)',
		'ringed-sector': 'var(--sector-ringed-sector)',
		'ice-giants': 'var(--sector-ice-giants)',
		'kuiper-edge': 'var(--sector-kuiper-edge)',
		'home-orbit': 'var(--sector-home-orbit)',
	};

	function accent(space: Space): string {
		switch (space.kind) {
			case 'property':
				return GROUP_COLORS[space.group] as string;
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'card':
				return space.deck === 'anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)';
			case 'corner':
				if (space.corner === 'earth') return 'var(--corner-earth)';
				if (space.corner === 'black-hole') return 'var(--corner-blackhole)';
				return 'var(--corner-wormhole)';
		}
	}

	function priceLabel(space: Space): string {
		switch (space.kind) {
			case 'property':
			case 'galaxy':
				return `${space.price} CR`;
			case 'card':
				return space.deck === 'anomaly' ? 'EVENT DECK' : 'GRANT DECK';
			case 'corner':
				if (space.corner === 'earth') return '+200 CR';
				if (space.corner === 'black-hole') return 'TRAP';
				return 'WARP +14';
		}
	}
</script>

<div
	class="tile"
	style="grid-row:{row + 1}; grid-column:{col + 1}; --accent:{accent(space)}"
	data-testid="tile-{space.index}"
	data-space={space.index}
>
	<div class="ribbon">
		<span class="index">{String(space.index).padStart(2, '0')}</span>
		<svg class="emblem" viewBox="0 0 24 24" aria-hidden="true">
			{#if space.kind === 'property'}
				<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="2" fill="currentColor" />
			{:else if space.kind === 'galaxy'}
				<path d="M12 3 a9 9 0 1 0 9 9" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="3" fill="currentColor" />
			{:else if space.kind === 'card'}
				<rect x="6" y="3" width="12" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
				<path d="M9 8 h6 M9 12 h6 M9 16 h4" stroke="currentColor" stroke-width="2" />
			{:else if space.corner === 'earth'}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="1.5" />
			{:else if space.corner === 'black-hole'}
				<circle cx="12" cy="12" r="4" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="10" ry="3.5" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-20 12 12)" />
			{:else}
				<circle cx="8" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="16" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" />
			{/if}
		</svg>
	</div>
	<div class="name">{space.name}</div>
	<div class="price">{priceLabel(space)}</div>
	<div class="dock" role="group" aria-label="Ship dock">
		{#each occupants as occ (occ.player.id)}
			<span
				class="dock-slot"
				style="grid-row:{Math.floor(occ.playerIndex / 2) + 1}; grid-column:{(occ.playerIndex % 2) + 1}"
				data-testid="ship-{occ.player.id}"
				data-position={space.index}
			>
				<ShipToken
					hull={occ.player.hull}
					color={occ.player.color}
					label={occ.player.callsign}
					active={occ.player.id === activePlayerId}
					hopping={occ.player.id === hoppingPlayerId}
				/>
			</span>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		color: var(--foreground);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		padding: 0.2rem 0.4rem;
		background: var(--accent);
		color: #060a13;
		min-height: 1.3rem;
	}
	.index {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.emblem {
		width: 0.95rem;
		height: 0.95rem;
		flex: none;
	}
	.name {
		font-family: var(--font-display);
		font-size: clamp(0.6rem, 1.4vw, 0.85rem);
		font-weight: 600;
		line-height: 1.15;
		padding: 0.3rem 0.4rem 0.1rem;
	}
	@media (max-width: 560px) {
		.name {
			font-size: 0.5rem;
			padding: 0.15rem 0.2rem 0.05rem;
		}
		.price {
			font-size: 0.5rem;
			padding: 0 0.2rem;
			line-height: 1.1;
			/* Narrow tiles (~48px) cannot fit "WARP +14" on one line; wrap instead of clipping. */
			white-space: normal;
		}
		.ribbon {
			padding: 0.15rem 0.3rem;
			min-height: 1.1rem;
		}
		.index {
			font-size: 0.55rem;
		}
		.emblem {
			width: 0.75rem;
			height: 0.75rem;
		}
		.dock {
			margin: 0.2rem;
		}
	}
	.price {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(0.55rem, 1.2vw, 0.75rem);
		color: var(--muted-foreground);
		padding: 0 0.4rem;
	}
	.dock {
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		flex: 1 1 2.25rem;
		min-height: 0;
		margin: 0.3rem;
	}
	.dock-slot {
		display: block;
		min-height: 0;
		min-width: 0;
	}
</style>
