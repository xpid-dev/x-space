<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import CelestialEmblem from './CelestialEmblem.svelte';
	import ShipToken from './ShipToken.svelte';

	const SECTOR_COLORS: Record<string, string> = {
		'inner-rock': 'var(--sector-inner-rock)',
		'red-frontier': 'var(--sector-red-frontier)',
		'asteroid-belt': 'var(--sector-asteroid-belt)',
		'jovian-system': 'var(--sector-jovian-system)',
		'ringed-sector': 'var(--sector-ringed-sector)',
		'ice-giants': 'var(--sector-ice-giants)',
		'kuiper-edge': 'var(--sector-kuiper-edge)',
		'home-orbit': 'var(--sector-home-orbit)',
	};

	let {
		density = 'full',
		space,
		occupants,
		flyingPlayerId,
		active = false,
		capture = false,
	}: {
		density?: 'full' | 'compact' | 'narrow';
		space: Space;
		occupants: Player[];
		flyingPlayerId: number | null;
		active?: boolean;
		capture?: boolean;
	} = $props();

	function ribbonFor(s: Space): string {
		switch (s.kind) {
			case 'property':
				return SECTOR_COLORS[s.group] as string;
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'anomaly':
				return 'var(--space-anomaly)';
			case 'subspace':
				return 'var(--space-subspace)';
			case 'corner':
				if (s.corner === 'earth') return 'var(--corner-earth)';
				if (s.corner === 'black-hole') return 'var(--corner-blackhole)';
				return 'var(--corner-wormhole)';
		}
	}
	function readoutFor(s: Space): string {
		if (s.kind === 'property') return `${s.price} CR`;
		if (s.kind === 'galaxy') return `${s.price} CR`;
		if (s.kind === 'corner') {
			if (s.corner === 'earth') return '+200 CR';
			if (s.corner === 'black-hole') return 'TRAP';
			return 'WARP +14';
		}
		return 'DRAW';
	}
	const ribbon = $derived(ribbonFor(space));
	const readout = $derived(readoutFor(space));
</script>

<section
	class="tile tile--{density} {active ? 'tile--active' : ''} {capture ? 'tile--capture' : ''}"
	data-testid="tile"
	data-space={space.index}
	style="--ribbon: {ribbon}"
	aria-label="Space {space.index} {space.name}"
>
	<header class="tile__head">
		<span class="tile__index">{String(space.index).padStart(2, '0')}</span>
		<span class="tile__readout">{readout}</span>
		<span class="tile__emblem"><CelestialEmblem {space} /></span>
	</header>
	<p class="tile__name">{space.name}</p>
	<div class="tile__dock" aria-hidden="false">
		{#each Array.from({ length: 4 }, (_, i) => i) as slot (slot)}
			<div class="tile__cell">
				{#if occupants[slot]}
					{#key occupants[slot].position}
						<ShipToken
							player={occupants[slot]}
							flying={flyingPlayerId === occupants[slot].id}
						/>
					{/key}
				{/if}
			</div>
		{/each}
	</div>
</section>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: 4px 6px 5px;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border);
		border-top: 3px solid var(--ribbon);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.55);
		overflow: hidden;
	}
	.tile--active {
		border-color: var(--signal-ion);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12), 0 0 0 1px var(--signal-ion),
			0 0 18px rgba(75, 225, 255, 0.35);
	}
	.tile--capture {
		animation: capture-flare 280ms ease-out;
	}
	@keyframes capture-flare {
		0% {
			box-shadow: 0 0 0 2px var(--signal-crimson), 0 0 26px rgba(255, 92, 119, 0.8);
		}
		100% {
			box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.55);
		}
	}
	.tile__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
	}
	.tile__index {
		flex: none;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--ribbon);
		font-variant-numeric: tabular-nums;
	}
	.tile__emblem {
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		color: var(--ribbon);
		flex: none;
	}
	.tile__name {
		margin-top: 2px;
		font-size: 0.5rem;
		font-weight: 600;
		line-height: 1.15;
		overflow-wrap: break-word;
	}
	.tile__readout {
		/* Never clip a readout: shrink the emblem/name instead (see density classes). */
		flex: none;
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 0.52rem;
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.tile--compact {
		padding: 3px 5px 4px;
	}
	.tile--compact .tile__name {
		font-size: 0.6rem;
	}
	.tile--compact .tile__emblem {
		width: 16px;
		height: 16px;
	}
	.tile--narrow {
		padding: 3px 4px 3px;
	}
	.tile--narrow .tile__head {
		gap: 3px;
	}
	.tile--narrow .tile__index {
		font-size: 0.58rem;
	}
	.tile--narrow .tile__readout {
		font-size: 0.48rem;
	}
	.tile--narrow .tile__name {
		font-size: 0.5rem;
	}
	.tile--narrow .tile__emblem {
		display: none;
	}
	.tile__dock {
		flex: 1;
		margin-top: auto;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		min-height: 0;
	}
	.tile__cell {
		display: grid;
		place-items: center;
		min-width: 0;
		min-height: 0;
		border: 1px solid var(--border);
		border-radius: 3px;
		background: rgba(6, 10, 19, 0.55);
		overflow: hidden;
	}
	/* Enlarged type only when the cell itself is large (Board passes density). */
	.tile--full {
		padding: 8px 10px 8px;
	}
	.tile--full .tile__name {
		font-size: 0.85rem;
	}
	.tile--full .tile__readout {
		font-size: 0.68rem;
	}
	.tile--full .tile__emblem {
		width: 30px;
		height: 30px;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile--capture {
			animation: none;
		}
	}
</style>
