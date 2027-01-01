<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import CelestialEmblem from './CelestialEmblem.svelte';

	let {
		space,
		orientation,
		fx = null,
	}: { space: Space; orientation: 'bottom' | 'left' | 'top' | 'right'; fx?: string | null } =
		$props();

	const ribbon = $derived(
		space.kind === 'property'
			? `var(--sector-${space.groupId.replace(/-/g, '-')})`
			: space.kind === 'galaxy'
				? 'var(--space-galaxy)'
				: space.kind === 'card'
					? space.cardKind === 'anomaly'
						? 'var(--space-anomaly)'
						: 'var(--space-subspace)'
					: space.cornerKind === 'earth'
						? 'var(--corner-earth)'
						: space.cornerKind === 'black-hole'
							? 'var(--corner-blackhole)'
							: 'var(--corner-wormhole)',
	);
	const readout = $derived(
		space.kind === 'property' || space.kind === 'galaxy' ? `${space.price} CR` : null,
	);
	const fxClass = $derived(
		fx === 'warp' ? 'tile-warp' : fx === 'trap' ? 'tile-trap' : fx === 'earth' ? 'tile-earth' : '',
	);
</script>

<div
	data-testid="tile-{space.index}"
	data-orientation={orientation}
	role="group"
	aria-label="Sector {String(space.index).padStart(2, '0')} {space.name}"
	class="relative flex min-h-0 min-w-0 flex-col overflow-hidden border border-border bg-[var(--surface-elevated)] {fxClass}"
	style="--ribbon: {ribbon}"
>
	<!-- Sector header ribbon -->
	<div
		class="flex shrink-0 items-center justify-between gap-1 px-1.5 py-0.5 sm:px-2"
		style="background: color-mix(in srgb, var(--ribbon) 22%, transparent); box-shadow: inset 0 -1px 0 var(--ribbon);"
	>
		<span class="font-mono text-[9px] font-bold tracking-[0.14em] text-foreground tabular-nums sm:text-[11px]">
			{String(space.index).padStart(2, '0')}
		</span>
		<span
			class="h-1.5 w-1.5 shrink-0 rounded-full"
			style="background: var(--ribbon); box-shadow: 0 0 6px var(--ribbon)"
			aria-hidden="true"
		></span>
	</div>

	<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-px overflow-hidden px-0.5 py-0 sm:gap-1 sm:px-1 sm:py-0.5">
		<div class="h-2.5 w-2.5 shrink-0 sm:h-7 sm:w-7">
			<CelestialEmblem {space} />
		</div>
		<p
			class="line-clamp-3 break-words text-center font-display text-[7px] font-semibold leading-[1.15] tracking-wide text-foreground sm:line-clamp-2 sm:text-[11px] lg:text-xs"
		>
			{space.name}
		</p>
		{#if readout}
			<p class="font-mono text-[8px] tracking-[0.1em] text-muted-foreground tabular-nums sm:text-[10px]">
				{readout}
			</p>
		{:else if space.kind === 'corner' && space.cornerKind === 'earth'}
			<p class="font-mono text-[8px] tracking-[0.1em] text-[var(--signal-mint)] tabular-nums sm:text-[10px]">
				+200 CR
			</p>
		{/if}
	</div>

	<!-- 2×2 token docking bay (ships render in the board overlay layer) -->
	<div
		class="grid shrink-0 grid-cols-2 grid-rows-2 gap-px border-t border-border/70"
		aria-hidden="true"
	>
		{#each [0, 1, 2, 3] as slot (slot)}
			<span class="block h-1 w-full border border-dashed border-border/60 sm:h-3"></span>
		{/each}
	</div>
</div>

<style>
	.tile-warp {
		animation: warp-flash 800ms ease;
	}
	.tile-trap {
		animation: trap-flash 750ms ease;
	}
	.tile-earth {
		animation: earth-pulse 700ms ease;
	}
	@keyframes warp-flash {
		0%, 100% { box-shadow: inset 0 0 0 1px var(--border); }
		35% { box-shadow: inset 0 0 0 2px var(--signal-violet), 0 0 22px color-mix(in srgb, var(--signal-violet) 65%, transparent); }
	}
	@keyframes trap-flash {
		0%, 100% { box-shadow: inset 0 0 0 1px var(--border); }
		35% { box-shadow: inset 0 0 0 2px var(--signal-crimson), 0 0 22px color-mix(in srgb, var(--signal-crimson) 65%, transparent); }
	}
	@keyframes earth-pulse {
		0%, 100% { box-shadow: inset 0 0 0 1px var(--border); }
		35% { box-shadow: inset 0 0 0 2px var(--signal-mint), 0 0 22px color-mix(in srgb, var(--signal-mint) 60%, transparent); }
	}
	@media (prefers-reduced-motion: reduce) {
		.tile-warp, .tile-trap, .tile-earth { animation: none; }
	}
</style>
