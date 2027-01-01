<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';

	let {
		space,
		playersHere,
		activePlayerId,
		hoppingPlayerId = -1,
		warpFlash = false,
		captureFlash = false,
	}: {
		space: Space;
		playersHere: Player[];
		activePlayerId: number;
		hoppingPlayerId?: number;
		warpFlash?: boolean;
		captureFlash?: boolean;
	} = $props();

	const SECTOR_VAR: Record<string, string> = {
		'inner-rock': 'var(--sector-inner-rock)',
		'red-frontier': 'var(--sector-red-frontier)',
		'asteroid-belt': 'var(--sector-asteroid-belt)',
		'jovian-system': 'var(--sector-jovian-system)',
		'ringed-sector': 'var(--sector-ringed-sector)',
		'ice-giants': 'var(--sector-ice-giants)',
		'kuiper-edge': 'var(--sector-kuiper-edge)',
		'home-orbit': 'var(--sector-home-orbit)',
	};

	const ribbon = $derived(
		space.kind === 'property'
			? (SECTOR_VAR[space.group] ?? 'var(--signal-ion)')
			: space.kind === 'galaxy'
				? 'var(--space-galaxy)'
				: space.kind === 'card'
					? space.cardKind === 'anomaly'
						? 'var(--space-anomaly)'
						: 'var(--space-subspace)'
					: space.kind === 'earth'
						? 'var(--corner-earth)'
						: space.kind === 'black-hole'
							? 'var(--corner-blackhole)'
							: 'var(--corner-wormhole)',
	);

	const readout = $derived(
		space.kind === 'property'
			? `${space.price} CR`
			: space.kind === 'galaxy'
				? `RENT ${space.baseRent} CR`
				: space.kind === 'card'
					? space.cardKind === 'anomaly'
							? 'EVENT DECK'
							: 'DATA DECK'
					: space.kind === 'earth'
						? '+200 CR'
						: space.kind === 'wormhole-alpha' || space.kind === 'wormhole-beta'
							? 'WARP ±14'
							: 'TRAP',
	);
</script>

<div
	data-space-index={space.index}
	class="tile {warpFlash ? 'tile--warp' : ''} {captureFlash ? 'tile--capture' : ''}"
	style="--ribbon: {ribbon}"
>
	<div class="tile-ribbon">
		<span class="tile-index">{String(space.index).padStart(2, '0')}</span>
		<svg viewBox="0 0 24 24" class="tile-emblem" aria-hidden="true">
			{#if space.kind === 'earth'}
				<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="11" ry="3.5" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(-18 12 12)" />
			{:else if space.kind === 'wormhole-alpha' || space.kind === 'wormhole-beta'}
				<circle cx="12" cy="12" r="3" fill="currentColor" />
				<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 3" />
			{:else if space.kind === 'black-hole'}
				<circle cx="12" cy="12" r="4.5" fill="#060a13" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="10.5" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.4" />
			{:else if space.kind === 'galaxy'}
				<path d="M12 3 A9 9 0 1 1 3 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
				<circle cx="12" cy="12" r="2.6" fill="currentColor" />
				<path d="M12 12 Q17 7 20 8" fill="none" stroke="currentColor" stroke-width="1.4" />
			{:else if space.kind === 'card'}
				{#if space.cardKind === 'anomaly'}
					<path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="currentColor" />
				{:else}
					<path d="M4 17 Q12 4 20 17" fill="none" stroke="currentColor" stroke-width="2" />
					<circle cx="12" cy="17" r="2.4" fill="currentColor" />
					<path d="M12 19.5 V22" stroke="currentColor" stroke-width="2" />
				{/if}
			{:else}
				<circle cx="12" cy="12" r="6" fill="currentColor" opacity="0.85" />
				<circle cx="10" cy="10" r="1.6" fill="#060a13" opacity="0.35" />
				<circle cx="14.5" cy="14" r="1.1" fill="#060a13" opacity="0.35" />
			{/if}
		</svg>
	</div>
	<p class="tile-name" title={space.name}>{space.name}</p>
	<p class="tile-readout">{readout}</p>
	<div class="tile-dock" aria-hidden="false">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const occupant = playersHere.find((p) => p.id === slot)}
			<div class="tile-dock-cell">
				{#if occupant}
					<ShipToken
						hull={occupant.hull}
						livery={occupant.livery}
						playerId={occupant.id}
						space={space.index}
						active={occupant.id === activePlayerId}
						hopping={occupant.id === hoppingPlayerId}
						trapped={occupant.inBlackHole}
					/>
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: linear-gradient(160deg, var(--surface-elevated), #0b1220);
		border: 1px solid var(--border);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.5);
		padding: 3px 4px;
		color: var(--ribbon);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		background: var(--ribbon);
		color: #060a13;
		padding: 1px 4px;
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.1vw, 11px);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.tile-emblem {
		width: clamp(12px, 1.6vw, 18px);
		height: clamp(12px, 1.6vw, 18px);
		flex: none;
	}
	.tile-name {
		font-family: var(--font-display);
		font-size: clamp(9px, 1.35vw, 14px);
		font-weight: 600;
		line-height: 1.15;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		padding-top: 3px;
	}
	.tile-readout {
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.1vw, 11px);
		letter-spacing: 0.06em;
		color: var(--micro-foreground);
		font-variant-numeric: tabular-nums;
	}
	.tile-dock {
		margin-top: auto;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		height: clamp(28px, 4.2vw, 52px);
	}
	.tile-dock-cell {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
	}
	.tile--warp {
		animation: tile-warp 550ms ease-out;
	}
	.tile--capture {
		animation: tile-capture 500ms ease-out;
	}
	@keyframes tile-warp {
		0% {
			box-shadow: 0 0 0 2px var(--signal-violet), 0 0 18px var(--signal-violet);
		}
		100% {
			box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.5);
		}
	}
	@keyframes tile-capture {
		0% {
			box-shadow: 0 0 0 2px var(--signal-crimson), 0 0 18px var(--signal-crimson);
		}
		100% {
			box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.5);
		}
	}
	@media (max-width: 1023px) {
		.tile-name {
			white-space: normal;
			overflow: visible;
			text-overflow: clip;
			font-size: 9px;
			line-height: 1.1;
		}
		.tile-readout {
			font-size: 8px;
		}
		.tile-dock {
			height: 22px;
		}
	}
	@media (max-width: 480px) {
		/* Row height is tightest here: drop the readout (index + name remain)
		 * so name and the 2x2 dock always fit inside the tile. */
		.tile {
			padding: 2px 3px;
		}
		.tile-name {
			font-size: 8px;
			padding-top: 2px;
		}
		.tile-readout {
			display: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile--warp,
		.tile--capture {
			animation: none;
		}
	}
</style>
