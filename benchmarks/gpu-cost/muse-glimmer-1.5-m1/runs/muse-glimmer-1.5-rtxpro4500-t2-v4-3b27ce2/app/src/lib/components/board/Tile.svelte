<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import type { Player } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';

	interface Props {
		space: Space;
		col: number;
		row: number;
		occupants: Player[];
		displayPosition: (player: Player) => number;
		settled: boolean;
		currentPlayerId: number;
	}
	const { space, col, row, occupants, displayPosition, settled, currentPlayerId }: Props = $props();

	const sectorColor: Record<string, string> = {
		'inner-rock': 'var(--sector-inner-rock)',
		'red-frontier': 'var(--sector-red-frontier)',
		'asteroid-belt': 'var(--sector-asteroid-belt)',
		'jovian-system': 'var(--sector-jovian-system)',
		'ringed-sector': 'var(--sector-ringed-sector)',
		'ice-giants': 'var(--sector-ice-giants)',
		'kuiper-edge': 'var(--sector-kuiper-edge)',
		'home-orbit': 'var(--sector-home-orbit)'
	};

	function ribbonColor(s: Space): string {
		if (s.kind === 'property') return sectorColor[s.sectorId] ?? 'var(--border-strong)';
		if (s.kind === 'galaxy') return 'var(--space-galaxy)';
		if (s.kind === 'card') return s.deck === 'anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)';
		if (s.cornerId === 'earth') return 'var(--corner-earth)';
		if (s.cornerId === 'black-hole') return 'var(--corner-blackhole)';
		return 'var(--corner-wormhole)';
	}
	const readout = $derived(
		space.kind === 'property' || space.kind === 'galaxy'
			? `${space.price} CR`
			: space.kind === 'card'
				? space.deck === 'anomaly'
					? 'EVENT'
					: 'SIGNAL'
				: space.cornerId === 'earth'
					? '+200 CR'
					: space.cornerId === 'black-hole'
						? 'HORIZON'
						: 'WARP +14'
	);
</script>

<div
	data-testid="tile-{space.index}"
	class="tile {space.kind === 'corner' ? 'tile--corner' : ''}"
	style="--ribbon: {ribbonColor(space)}; grid-column: {col + 1}; grid-row: {row + 1}"
	aria-label="Sector {space.index} {space.name}"
>
	<div class="tile__ribbon">
		<span class="tile__index">{String(space.index).padStart(2, '0')}</span>
		<svg viewBox="0 0 24 24" class="tile__emblem" aria-hidden="true">
			{#if space.kind === 'property'}
				<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="2.5" fill="currentColor" />
			{:else if space.kind === 'galaxy'}
				<path d="M12 3 A9 9 0 1 1 3 12 A9 9 0 0 1 12 3 M12 3 A6 6 0 1 0 18 12" fill="none" stroke="currentColor" stroke-width="2" />
			{:else if space.kind === 'card'}
				<path d="M6 3 L18 3 L21 12 L18 21 L6 21 L3 12 Z" fill="none" stroke="currentColor" stroke-width="2" />
			{:else if space.cornerId === 'earth'}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="1.5" />
			{:else if space.cornerId === 'black-hole'}
				<circle cx="12" cy="12" r="4" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-25 12 12)" />
			{:else}
				<circle cx="8" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="16" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" />
			{/if}
		</svg>
	</div>
	<div class="tile__body">
		<span class="tile__name">{space.name}</span>
		<span class="tile__readout">{readout}</span>
	</div>
	<div class="tile__dock">
		{#each [...occupants].sort((a, b) => a.id - b.id) as player (player.id)}
			<div class="tile__slot">
				<ShipToken
					id={player.id}
					name={player.name}
					hull={player.hull}
					color={player.color}
					position={displayPosition(player)}
					{settled}
					active={player.id === currentPlayerId}
					trapped={player.inBlackHole}
				/>
			</div>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden;
		background: linear-gradient(160deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border); border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 4px 10px rgba(0, 0, 0, 0.5);
	}
	.tile--corner { border-color: var(--border-strong); }
	.tile__ribbon {
		display: flex; align-items: center; justify-content: space-between; gap: 4px;
		padding: 3px 5px; background: color-mix(in srgb, var(--ribbon) 22%, transparent);
		border-bottom: 2px solid var(--ribbon); color: var(--ribbon);
	}
	.tile__index { font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.1em; font-variant-numeric: tabular-nums; color: var(--foreground); }
	.tile__emblem { width: 16px; height: 16px; flex: none; }
	.tile__body { display: flex; flex-direction: column; gap: 1px; padding: 3px 5px; min-height: 0; }
	.tile__name { font-size: clamp(8px, 1.1vw, 12px); font-weight: 600; line-height: 1.15; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
	.tile__readout { font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.08em; color: var(--micro-foreground); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.tile__dock { flex: 1; display: grid; grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(2, 1fr); gap: 2px; padding: 3px; min-height: 28px; align-content: start; }
	.tile__slot { display: grid; place-items: center; min-width: 0; min-height: 0; }
	@media (max-width: 480px) {
		.tile__readout { font-size: 8px; }
		.tile__emblem { width: 13px; height: 13px; }
	}
</style>
