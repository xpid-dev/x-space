<script lang="ts">
	import type { Player, Space } from '$lib/engine/types.js';
	import ShipToken from './ShipToken.svelte';

	export interface Occupant {
		player: Player;
	}

	let {
		space,
		occupants = [],
		activePlayerId = null,
	}: { space: Space; occupants?: Occupant[]; activePlayerId?: string | null } = $props();

	const ribbon = $derived(
		space.kind === 'property'
			? `var(${space.sectorColor})`
			: space.kind === 'corner'
				? space.cornerId === 'earth'
					? 'var(--corner-earth)'
					: space.cornerId === 'black-hole'
						? 'var(--corner-blackhole)'
						: 'var(--corner-wormhole)'
				: space.kind === 'galaxy'
					? 'var(--space-galaxy)'
					: space.deck === 'anomaly'
						? 'var(--space-anomaly)'
						: 'var(--space-subspace)',
	);
	const readout = $derived(
		space.kind === 'property'
			? `${space.price} CR`
			: space.kind === 'galaxy'
				? 'RENT 40–200'
				: space.kind === 'corner'
					? space.cornerId === 'earth'
						? '+200 CR'
						: space.cornerId === 'black-hole'
							? 'TRAP'
							: 'WARP ±14'
					: space.deck === 'anomaly'
						? 'EVENT DECK'
						: 'GRANT DECK',
	);
</script>

<div
	class="tile flex min-h-0 flex-col overflow-hidden border border-border bg-[var(--surface-elevated)]"
	style="border-color: var(--border-strong); box-shadow: inset 0 1px 0 rgba(233,238,251,0.08), 0 4px 10px rgba(0,0,0,0.55);"
	data-space={space.index}
>
	<div class="flex shrink-0 items-center justify-between gap-1 px-1.5 py-[3px]" style="background: {ribbon};">
		<span class="font-mono text-[10px] font-bold tabular-nums text-[#060a13] sm:text-xs">
			{String(space.index).padStart(2, '0')}
		</span>
		<svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true">
			{#if space.kind === 'corner' && space.cornerId === 'earth'}
				<circle cx="12" cy="12" r="5" fill="#060a13" /><ellipse cx="12" cy="12" rx="10" ry="3.5" fill="none" stroke="#060a13" stroke-width="1.6" />
			{:else if space.kind === 'corner' && space.cornerId === 'black-hole'}
				<circle cx="12" cy="12" r="4" fill="#060a13" /><ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="#060a13" stroke-width="1.6" transform="rotate(-20 12 12)" />
			{:else if space.kind === 'corner'}
				<path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="#060a13" stroke-width="2" stroke-linecap="round" />
				<circle cx="12" cy="12" r="3" fill="#060a13" />
			{:else if space.kind === 'galaxy'}
				<path d="M12 12c3-5 8-5 8-1 0 5-6 8-12 6M12 12c-3 5-8 5-8 1 0-5 6-8 12-6" fill="none" stroke="#060a13" stroke-width="1.6" stroke-linecap="round" />
			{:else if space.kind === 'anomaly'}
				<polygon points="12,2 14,9 21,9 15.5,13.5 17.5,21 12,16.5 6.5,21 8.5,13.5 3,9 10,9" fill="#060a13" />
			{:else if space.kind === 'subspace'}
				<path d="M4 16a8 8 0 0 1 16 0" fill="none" stroke="#060a13" stroke-width="2" /><line x1="12" y1="16" x2="20" y2="8" stroke="#060a13" stroke-width="2" /><circle cx="12" cy="16" r="2" fill="#060a13" />
			{:else if space.name === 'Saturn'}
				<circle cx="12" cy="12" r="5" fill="#060a13" /><ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="#060a13" stroke-width="1.6" />
			{:else if space.name === 'The Moon'}
				<path d="M15 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" fill="#060a13" />
			{:else}
				<circle cx="12" cy="12" r="6" fill="#060a13" /><circle cx="9.5" cy="9.5" r="1.6" fill="#fff" opacity="0.7" />
			{/if}
		</svg>
	</div>
	<div class="flex min-h-0 flex-1 flex-col px-1.5 py-1">
		<p class="break-words font-display text-[9px] font-semibold leading-tight sm:text-[11px] lg:text-xs">
			{space.name}
		</p>
		<p class="font-mono text-[8px] tabular-nums text-[var(--muted-foreground)] sm:text-[10px]">
			{readout}
		</p>
		<div class="mt-auto grid grid-cols-2 gap-0.5 pt-1">
			{#each [0, 1, 2, 3] as slot (slot)}
				<div class="flex min-h-4 items-center justify-center rounded-sm border border-dashed border-border sm:min-h-8">
					{#if occupants[slot]}
						<ShipToken player={occupants[slot].player} space={space.index} active={occupants[slot].player.id === activePlayerId} />
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>
