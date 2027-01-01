<script lang="ts">
	import { SECTOR_META } from '$lib/engine/board';
	import type { Player, Space } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';

	interface Occupant {
		player: Player;
		settled: boolean;
		flying: boolean;
	}

	let {
		space,
		occupants = [],
		active = false,
	}: { space: Space; occupants?: Occupant[]; active?: boolean } = $props();

	function ribbonFor(s: Space): string {
		switch (s.kind) {
			case 'property':
				return SECTOR_META[s.group].color;
			case 'galaxy':
				return '#58b8ff';
			case 'anomaly':
				return '#ff7a59';
			case 'subspace':
				return '#4be1ff';
			case 'corner':
				if (s.corner === 'earth') return '#4fe3a5';
				if (s.corner === 'black-hole') return '#ff5c77';
				return '#8f7bff';
		}
	}

	function readoutFor(s: Space): string {
		switch (s.kind) {
			case 'property':
			case 'galaxy':
				return `${s.price} CR`;
			case 'anomaly':
				return 'EVENT DECK';
			case 'subspace':
				return 'DIVIDEND DECK';
			case 'corner':
				if (s.corner === 'earth') return '+200 CR';
				if (s.corner === 'black-hole') return 'TRAP';
				return 'WARP +14';
		}
	}

	const ribbon = $derived(ribbonFor(space));
	const readout = $derived(readoutFor(space));
</script>

<div
	class="tile {active ? 'active' : ''}"
	style="background: linear-gradient(180deg, {ribbon} 0 6px, #0d1526 6px 100%)"
	data-tile={space.index}
	data-kind={space.kind}
>
	<div class="flex items-center justify-between px-1 pt-1.5">
		<span class="index">{String(space.index).padStart(2, '0')}</span>
		<svg viewBox="0 0 16 16" class="h-3.5 w-3.5 shrink-0" aria-hidden="true">
			{#if space.kind === 'galaxy'}
				<circle cx="8" cy="8" r="3" fill="none" stroke="#58b8ff" stroke-width="1.6" />
				<path d="M2 8a6 6 0 0 1 12 0" fill="none" stroke="#58b8ff" stroke-width="1.4" />
			{:else if space.kind === 'anomaly'}
				<path d="M8 1 L13 8 L8 15 L3 8 Z" fill="none" stroke="#ff7a59" stroke-width="1.6" />
			{:else if space.kind === 'subspace'}
				<path d="M2 12 L8 4 L14 12" fill="none" stroke="#4be1ff" stroke-width="1.6" />
				<circle cx="8" cy="12" r="1.6" fill="#4be1ff" />
			{:else if space.kind === 'corner' && space.corner === 'earth'}
				<circle cx="8" cy="8" r="6" fill="none" stroke="#4fe3a5" stroke-width="1.6" />
				<path d="M2 8h12M8 2v12" stroke="#4fe3a5" stroke-width="1" />
			{:else if space.kind === 'corner' && space.corner === 'black-hole'}
				<circle cx="8" cy="8" r="3" fill="#ff5c77" />
				<ellipse cx="8" cy="8" rx="7" ry="2.6" fill="none" stroke="#ffb84d" stroke-width="1.4" transform="rotate(-24 8 8)" />
			{:else if space.kind === 'corner'}
				<circle cx="8" cy="8" r="5.5" fill="none" stroke="#8f7bff" stroke-width="1.6" stroke-dasharray="3 2" />
				<circle cx="8" cy="8" r="1.8" fill="#8f7bff" />
			{:else}
				<circle cx="8" cy="8" r="5" fill={ribbon} opacity="0.85" />
				<circle cx="8" cy="8" r="2" fill="#060a13" />
			{/if}
		</svg>
	</div>
	<p class="name">{space.name}</p>
	<p class="readout">{readout}</p>
	<div class="dock" role="group" aria-label="Ship docking bay">
		{#each Array.from({ length: 4 }, (_, i) => i) as slot (slot)}
			{#if occupants[slot]}
				{@const occ = occupants[slot]}
				{#if occ}
					<ShipToken
						player={occ.player}
						displayPosition={space.index}
						settled={occ.settled}
						flying={occ.flying}
						trapped={occ.player.inBlackHole && occ.player.position === space.index}
					/>
				{/if}
			{:else}
				<span class="slot"></span>
			{/if}
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		padding-bottom: 3px;
	}
	.tile.active {
		border-color: var(--signal-ion);
		box-shadow:
			0 0 0 1px var(--signal-ion),
			0 0 14px rgba(75, 225, 255, 0.35);
	}
	.index {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.12em;
		font-variant-numeric: tabular-nums;
		color: var(--micro-foreground);
	}
	.name {
		padding: 2px 4px 0;
		font-size: clamp(8px, 1.4vw, 12px);
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: 0.02em;
		overflow-wrap: break-word;
	}
	.readout {
		padding: 0 4px;
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.2vw, 11px);
		font-variant-numeric: tabular-nums;
		color: var(--muted-foreground);
		line-height: 1.15;
		overflow-wrap: break-word;
	}
	.dock {
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
	}
	.dock > * {
		min-width: 0;
		min-height: 0;
	}
	.slot {
		border-top: 1px dashed rgba(132, 147, 173, 0.18);
	}
</style>
