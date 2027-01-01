<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import { cn } from '$lib/utils';
	import Emblems from './Emblems.svelte';
	import ShipToken from './ShipToken.svelte';

	let {
		space,
		ships,
		highlighted = false,
		wormholeActive = false,
	}: {
		space: Space;
		ships: Player[];
		highlighted?: boolean;
		wormholeActive?: boolean;
	} = $props();

	const ribbon = $derived(
		space.kind === 'property'
			? `var(--sector-${space.sectorId})`
			: space.kind === 'galaxy'
				? 'var(--space-galaxy)'
				: space.kind === 'anomaly'
					? 'var(--space-anomaly)'
					: space.kind === 'subspace'
						? 'var(--space-subspace)'
						: space.kind === 'earth'
							? 'var(--corner-earth)'
							: space.kind === 'wormhole'
								? 'var(--corner-wormhole)'
								: 'var(--corner-blackhole)',
	);
	const price = $derived(space.kind === 'property' || space.kind === 'galaxy' ? space.price : undefined);
</script>

<div
	class={cn(
		'tile relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden border bg-[var(--surface-elevated)]',
		highlighted && 'tile-arrival',
		wormholeActive && 'tile-warp',
	)}
	style="border-color: var(--border-strong);"
	data-tile={space.index}
>
	<div class="flex items-center gap-1 px-1.5 py-0" style="background: {ribbon};">
		<span class="font-mono text-[9px] font-bold tabular-nums text-[#060a13] sm:text-[10px]">
			{String(space.index).padStart(2, '0')}
		</span>
		<span class="hidden min-w-0 flex-1 truncate text-[8px] font-semibold uppercase tracking-[0.12em] text-[#060a13] sm:block sm:text-[9px]">
			{space.kind === 'property' ? space.sector : space.kind}
		</span>
		{#if price !== undefined}
			<span class="font-mono text-[9px] font-bold tabular-nums text-[#060a13] sm:hidden">{price} CR</span>
		{/if}
	</div>
	<div class="flex min-h-0 flex-1 items-center gap-1 px-1.5 py-0.5">
		<div class="hidden h-5 w-5 shrink-0 sm:block">
			<Emblems {space} />
		</div>
		<div class="min-w-0 leading-tight">
			<p class="text-[9px] font-semibold leading-[1.15] tracking-wide text-foreground sm:text-xs sm:leading-tight">
				{space.name}
			</p>
			{#if price !== undefined}
				<p class="hidden font-mono text-[9px] tabular-nums text-muted-foreground sm:block sm:text-[10px]">
					{price} CR
				</p>
			{:else if space.kind === 'earth'}
				<p class="hidden font-mono text-[9px] tabular-nums text-[var(--signal-mint)] sm:block sm:text-[10px]">
					+200 CR
				</p>
			{:else if space.kind === 'wormhole'}
				<p class="hidden font-mono text-[9px] tabular-nums text-[var(--signal-violet)] sm:block sm:text-[10px]">
					↔ +14
				</p>
			{:else if space.kind === 'blackhole'}
				<p class="hidden font-mono text-[9px] tabular-nums text-[var(--signal-crimson)] sm:block sm:text-[10px]">
					TRAP
				</p>
			{/if}
		</div>
	</div>
	<div class="grid shrink-0 grid-cols-2 grid-rows-2 gap-0.5 border-t px-1 pb-1 pt-0.5" style="border-color: var(--border);">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const ship = ships.find((p) => p.id === slot)}
			<div class="flex h-4 items-center justify-center rounded-[3px] bg-black/30 p-[1px] sm:h-6 sm:p-[2px]">
				{#if ship}
					{#key `${ship.id}-${space.index}`}
						<span
							class="flex h-full w-full"
							data-player={ship.id}
							data-position={space.index}
						>
							<ShipToken playerId={ship.id} hopping={highlighted} />
						</span>
					{/key}
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.tile-arrival {
		animation: tile-arrival 220ms ease-out;
		box-shadow: inset 0 0 0 1px var(--signal-ion), 0 0 14px rgba(75, 225, 255, 0.35);
	}
	.tile-warp {
		animation: tile-warp 850ms ease-in-out;
		box-shadow: inset 0 0 0 1px var(--signal-violet), 0 0 18px rgba(143, 123, 255, 0.55);
	}
	@keyframes tile-arrival {
		0% {
			transform: translateZ(0) scale(1.04);
		}
		100% {
			transform: translateZ(0) scale(1);
		}
	}
	@keyframes tile-warp {
		0% {
			transform: scale(1);
		}
		50% {
			transform: scale(1.06);
		}
		100% {
			transform: scale(1);
		}
	}
</style>
