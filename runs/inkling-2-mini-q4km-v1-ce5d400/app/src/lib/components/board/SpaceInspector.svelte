<script lang="ts">
	import {
		Eclipse,
		Galaxy,
		Globe,
		House,
		Landmark,
		Tornado,
		Zap,
		Antenna,
	} from '@lucide/svelte';
	import { WORMHOLE_WARP, EARTH_PAYOUT } from '$lib/engine/board';
	import {
		buildCost,
		fullColorPair,
		isBuildable,
		mortgageRefund,
		galaxyCount,
		rentForGalaxy,
		rentForProperty,
		upgradeLabel,
	} from '$lib/engine/game';
	import {
		isCard,
		isCorner,
		isGalaxy,
		isProperty,
		type GameState,
		type Space,
	} from '$lib/engine/types';
	import type { Component } from 'svelte';
	import type { LucideProps } from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let {
		game,
		space,
	}: {
		game: GameState;
		space: Space;
	} = $props();

	/* ── derived ─────────────────────────────────────────────────────── */

	const ownership = $derived(game.properties[space.index] ?? null);
	const owner = $derived.by(() => {
		if (!ownership) return null;
		return game.players.find((p) => p.id === ownership.ownerId) ?? null;
	});

	const isPropertySpace = $derived(isProperty(space));
	const isGalaxySpace = $derived(isGalaxy(space));
	const groupColor = $derived(isProperty(space) ? space.groupColor : null);

	const currentTier = $derived(ownership && !ownership.mortgaged ? Math.min(ownership.upgrades, 4) : 0);

	const pairOwned = $derived(isProperty(space) && ownership && owner !== null ? fullColorPair(game, space, owner.id) : false);

	const nextTier = $derived(ownership && !ownership.mortgaged ? ownership.upgrades + 1 : null);
	const canBuild = $derived(
		isProperty(space) && ownership !== null && !ownership.mortgaged ? isBuildable(game, space, ownership) : false,
	);
	const nextCost = $derived(isProperty(space) && ownership !== null ? buildCost(game, space, ownership) : null);

	const rent = $derived.by(() => {
		if (!owner) return 0;
		if (isProperty(space)) return rentForProperty(game, space, owner.id);
		if (isGalaxy(space)) return rentForGalaxy(game, space, owner.id);
		return 0;
	});

	const currentRentLabel = $derived.by(() => {
		if (!owner) return null;
		if (ownership?.mortgaged) return null;
		return rent > 0 ? `${rent} CR` : null;
	});

	const starsLabel = $derived.by(() => {
		if (currentTier <= 0) return 'Undeveloped';
		return upgradeLabel(currentTier);
	});

	const galaxyMultiplier = $derived(owner ? 2 ** (Math.max(1, galaxyCount(game, owner.id)) - 1) : 1);

	const mortgageRefundAmount = $derived(isPropertySpace || isGalaxySpace ? mortgageRefund(space) : 0);

	const kindLabel = $derived.by(() => {
		if (isProperty(space)) return 'Planet';
		if (isGalaxy(space)) return 'Warp Gate';
		if (isCard(space)) return 'Card Space';
		return 'Corner';
	});

	const KindIcon = $derived.by((): Component<LucideProps> => {
		if (isProperty(space)) return House;
		if (isGalaxy(space)) return Galaxy;
		if (isCard(space)) return space.cardType === 'cosmic-anomaly' ? Zap : Antenna;
		if (isCorner(space)) {
			if (space.corner === 'earth') return Globe;
			if (space.corner === 'black-hole') return Eclipse;
			return Tornado;
		}
		return House;
	});

	const tierLabels = ['Undeveloped', 'Outpost 1', 'Outpost 2', 'Outpost 3', 'Starbase'] as const;

	const showBuildBlock = $derived(!!ownership && !ownership.mortgaged && isProperty(space));

	const buildNote = $derived.by(() => {
		if (!ownership || ownership.mortgaged || !isProperty(space)) return null;
		if (ownership.upgrades >= 4) return 'Fully built — nothing left to add.';
		if (!canBuild) {
			if (nextTier === 4 && !pairOwned) return `Starbase requires the full ${space.groupName} pair.`;
			return 'Fully built — nothing left to add.';
		}
		if (nextTier !== null && nextCost !== null) return `${upgradeLabel(nextTier)} · ${nextCost} CR`;
		return null;
	});
</script>

<div class="flex flex-col gap-3" data-testid="space-inspector" role="dialog" aria-label={`${space.name} details`}>
	<!-- Header -->
	<div class="flex items-start justify-between gap-2">
		<div class="flex min-w-0 items-center gap-2">
			<span
				class="flex size-9 shrink-0 items-center justify-center rounded-lg border"
				style={groupColor ? `border-color:${groupColor}55;background-color:${groupColor}1f` : 'border-border/60 bg-secondary/50'}
			>
				<KindIcon class="size-4" style={groupColor ? `color:${groupColor}` : 'color:var(--color-primary)'} aria-hidden="true" />
			</span>
			<div class="min-w-0">
				<p class="truncate text-sm font-bold tracking-wide text-foreground">{space.name}</p>
				<p class="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
					{kindLabel}
					{#if isProperty(space)}<span class="text-muted-foreground/70">· {space.groupName}</span>{/if}
				</p>
			</div>
		</div>
		{#if groupColor}
			<span class="mt-1 size-3 shrink-0 rounded-full ring-2 ring-black/30" style={`background-color:${groupColor}`} aria-hidden="true"></span>
		{/if}
	</div>

	<p class="text-xs leading-snug text-muted-foreground">{space.description}</p>

	<!-- Owner -->
	<div class="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-2 text-xs">
		<span class="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Owner</span>
		{#if ownership && owner}
			<span class="flex items-center gap-1.5 font-semibold" style={`color:${owner.color}`}>
				<span class="size-2.5 rounded-full ring-1 ring-black/40" style={`background-color:${owner.color}`}></span>
				{owner.name}
			</span>
		{:else}
			<span class="font-medium text-muted-foreground">Unowned</span>
		{/if}
	</div>

	{#if ownership?.mortgaged}
		<p class="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/10 px-2.5 py-2 text-[11px] font-semibold text-amber-300">
			<Landmark class="size-3.5 shrink-0" aria-hidden="true" />
			Mortgaged — collects no rent and cannot be upgraded.
		</p>
	{/if}

	{#if isProperty(space)}
		<!-- Price + tier -->
		<div class="grid grid-cols-2 gap-2 text-center">
			<div class="rounded-lg border border-border/60 bg-secondary/40 px-2 py-1.5">
				<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Price</p>
				<p class="font-bold text-foreground">{space.price} CR</p>
			</div>
			<div class="rounded-lg border border-border/60 bg-secondary/40 px-2 py-1.5">
				<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Tier</p>
				<p class="font-bold text-foreground">{starsLabel}</p>
			</div>
		</div>

		<!-- Rent table -->
		<div class="overflow-hidden rounded-lg border border-border/60">
			<table class="w-full text-left text-[11px]" data-testid="rent-table">
				<caption class="sr-only">Rent tiers for {space.name}</caption>
				<thead>
					<tr class="bg-secondary/60 text-[9px] uppercase tracking-widest text-muted-foreground">
						<th scope="col" class="px-2.5 py-1.5 font-semibold">Tier</th>
						<th scope="col" class="px-2.5 py-1.5 text-right font-semibold">Rent</th>
					</tr>
				</thead>
				<tbody>
					{#each space.rentTiers as tierRent, tierIndex (tierIndex)}
						{@const isCurrent = currentTier === tierIndex && !ownership?.mortgaged}
						<tr class={cn('border-t border-border/40', isCurrent ? 'bg-primary/15' : '')}>
							<td class="px-2.5 py-1.5 font-medium text-foreground">
								{tierLabels[tierIndex]}
								{#if isCurrent}<span class="ml-1 text-[9px] uppercase tracking-widest text-primary">current</span>{/if}
							</td>
							<td class={cn('px-2.5 py-1.5 text-right font-bold', isCurrent ? 'text-primary' : 'text-muted-foreground')}>{tierRent} CR</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<!-- Bonus note -->
		<p class="text-[11px] leading-snug text-muted-foreground">
			{#if pairOwned}
				<strong class="text-emerald-300">Full {space.groupName} pair owned</strong> — base rent is doubled.
			{:else}
				Owning both spaces in the <strong>{space.groupName}</strong> pair doubles the base rent and unlocks the Starbase tier.
			{/if}
		</p>

		<!-- Next build -->
		{#if showBuildBlock && buildNote}
			<div class="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-2 text-xs">
				<span class="text-muted-foreground">{ownership && ownership.upgrades >= 4 ? 'Status' : 'Next build'}</span>
				<span class="font-semibold text-foreground">{buildNote}</span>
			</div>
		{:else if !ownership}
			<p class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
				<Landmark class="size-3.5 shrink-0" aria-hidden="true" />
				Available for purchase — {space.price} CR.
			</p>
		{/if}

		<!-- Current rent -->
		{#if currentRentLabel && owner}
			<div class="flex items-center justify-between rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2 text-xs">
				<span class="text-[10px] font-semibold uppercase tracking-widest text-primary/90">Rent collected</span>
				<span class="font-bold text-foreground" data-testid="inspector-current-rent">{currentRentLabel}</span>
			</div>
		{/if}
	{:else if isGalaxy(space)}
		<div class="grid grid-cols-2 gap-2 text-center">
			<div class="rounded-lg border border-border/60 bg-secondary/40 px-2 py-1.5">
				<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Price</p>
				<p class="font-bold text-foreground">{space.price} CR</p>
			</div>
			<div class="rounded-lg border border-border/60 bg-secondary/40 px-2 py-1.5">
				<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Base rent</p>
				<p class="font-bold text-foreground">{space.baseRent} CR</p>
			</div>
		</div>
		<p class="text-[11px] leading-snug text-muted-foreground">
			Galaxy rent doubles for every additional Galaxy the owner holds
			{#if owner}<strong class="text-amber-300">(now {galaxyMultiplier}×)</strong>{/if}.
		</p>
		{#if currentRentLabel && owner}
			<div class="flex items-center justify-between rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2 text-xs">
				<span class="text-[10px] font-semibold uppercase tracking-widest text-primary/90">Rent collected</span>
				<span class="font-bold text-foreground" data-testid="inspector-current-rent">{currentRentLabel}</span>
			</div>
		{/if}
	{:else if isCard(space)}
		<p class="rounded-lg border border-dashed border-border/60 bg-secondary/30 px-2.5 py-2.5 text-xs text-muted-foreground">
			Landing here draws from the <strong class="text-foreground">{space.cardType === 'cosmic-anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'}</strong> deck and applies the card's effect.
		</p>
	{:else if isCorner(space)}
		{#if space.corner === 'earth'}
			<p class="rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-2 text-xs text-muted-foreground">
				Passing or landing here collects the <strong class="text-foreground">Mission Grant +{EARTH_PAYOUT} CR</strong>.
			</p>
		{:else if space.corner === 'wormhole-alpha' || space.corner === 'wormhole-beta'}
			<p class="rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-2 text-xs text-muted-foreground">
				Landing here warps your ship <strong class="text-foreground">forward {WORMHOLE_WARP} spaces</strong>
				{#if space.corner === 'wormhole-beta'}
					and collects the Mission Grant on the way back.
				{/if}
			</p>
		{:else if space.corner === 'black-hole'}
			<p class="rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-2 text-xs text-muted-foreground">
				Landing here traps your ship. Escape by rolling <strong class="text-foreground">doubles</strong>, paying <strong class="text-foreground">fuel</strong> or using a kept <strong class="text-foreground">Escape Thrusters</strong> card.
			</p>
		{/if}
	{/if}

	{#if mortgageRefundAmount > 0 && ownership && !ownership.mortgaged}
		<p class="text-[10px] text-muted-foreground/80">Mortgage refund: {mortgageRefundAmount} CR (50% of price).</p>
	{/if}
</div>
