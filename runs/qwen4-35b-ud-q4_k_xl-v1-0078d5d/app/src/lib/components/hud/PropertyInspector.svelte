<script lang="ts">
	import Banknote from '@lucide/svelte/icons/banknote';
	import Castle from '@lucide/svelte/icons/castle';
	import Flag from '@lucide/svelte/icons/flag';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { getSpace } from '$lib/engine/board';
	import {
		computeRent,
		MAX_OUTPOSTS,
		outpostCost,
		ownsPair,
		starbaseCost,
		SYSTEM_BONUS_MULTIPLIER,
	} from '$lib/engine/game';
	import type { ColorGroupId, PlayerColor } from '$lib/engine/types';
	import { closeInspector, gameState, inspectedSpace } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';

	const GROUP_LABEL: Record<ColorGroupId, string> = {
		'inner-rock': 'Inner Rock',
		'red-frontier': 'Red Frontier',
		'asteroid-belt': 'Asteroid Belt',
		jovian: 'Jovian System',
		ringed: 'Ringed Sector',
		'ice-giants': 'Ice Giants',
		'kuiper-edge': 'Kuiper Edge',
		'home-orbit': 'Home Orbit',
	};

	const OWNER_TEXT: Record<PlayerColor, string> = {
		cyan: 'text-cyan-300',
		amber: 'text-amber-300',
		fuchsia: 'text-fuchsia-300',
		emerald: 'text-emerald-300',
	};

	const state = $derived(gameState());
	const index = $derived(inspectedSpace());
	const open = $derived(index !== null);
	const space = $derived(index !== null ? getSpace(index) : null);
	const record = $derived(index !== null ? (state.ownership[index] ?? null) : null);
	const owner = $derived(record ? state.players[record.owner] : null);
	const property = $derived(space?.kind === 'property' ? space : null);
	const isBuyable = $derived(
		space !== null && (space.kind === 'property' || space.kind === 'galaxy')
	);
	const currentRent = $derived(index !== null && isBuyable ? computeRent(state, index) : 0);
	const systemBonus = $derived(
		property !== null && record !== null && ownsPair(state, record.owner, property.group)
	);

	const kindLabel = $derived.by(() => {
		if (space === null) return '';
		switch (space.kind) {
			case 'property':
				return `Planet · ${GROUP_LABEL[space.group]}`;
			case 'galaxy':
				return 'Galaxy — rent scales with Galaxies held';
			case 'card':
				return space.deck === 'anomaly' ? 'Cosmic Anomaly card space' : 'Subspace Transmission card space';
			case 'earth':
				return 'Home corner — Mission Grant';
			case 'wormhole':
				return 'Wormhole — warps 14 spaces forward';
			case 'blackhole':
				return 'Jail — the Event Horizon';
		}
	});

	/** Rows of the planet rent table with the active tier highlighted. */
	const rentRows = $derived.by(() => {
		if (property === null || record === null) return [];
		const mortgaged = record.mortgaged;
		const activeTier = record.starbase
			? 3
			: record.outposts > 0
				? record.outposts
				: 0;
		const labels = ['Base rent', '1 Outpost', '2 Outposts', 'Starbase'];
		return labels.map((label, tier) => ({
			label,
			rent: property.rents[tier],
			active: !mortgaged && tier === activeTier,
		}));
	});
</script>

<!-- Read-only tile dossier — never mutates the game state or turn order. -->
<Dialog {open} onOpenChange={(next) => { if (!next) closeInspector(); }}>
	{#if space !== null}
		<Content
			class="max-w-sm border-ring/40"
			data-testid="property-inspector"
			data-space-index={space.index}
		>
			<Header>
				<Title class="text-lg tracking-tight uppercase">{space.name}</Title>
				<Description class="text-xs tracking-wide text-muted-foreground uppercase">
					{kindLabel}
				</Description>
			</Header>

			<div class="flex flex-col gap-3 text-sm">
				<!-- Owner & status -->
				<div class="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/50 px-3 py-2">
					<span class="text-xs tracking-wide text-muted-foreground uppercase">Owner</span>
					{#if owner}
						<span class={cn('flex items-center gap-1.5 font-semibold', OWNER_TEXT[owner.color])}>
							{owner.name}
							{#if record?.mortgaged}
								<Badge variant="destructive" class="gap-1">
									<Banknote class="size-3" /> Mortgaged
								</Badge>
							{/if}
							{#if record && record.outposts > 0}
								<Badge class="gap-1">
									<Flag class="size-3" /> {record.outposts}/{MAX_OUTPOSTS}
								</Badge>
							{/if}
							{#if record?.starbase}
								<Badge class="gap-1 text-primary">
									<Castle class="size-3" /> Starbase
								</Badge>
							{/if}
						</span>
					{:else if isBuyable}
						<span class="text-xs text-muted-foreground">Unclaimed — for sale</span>
					{:else}
						<span class="text-xs text-muted-foreground">—</span>
					{/if}
				</div>

				{#if space.kind === 'property'}
					<!-- Full rent table -->
					<div class="rounded-lg border border-border/60 bg-background/50 p-3">
						<p class="mb-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
							Rent table
						</p>
						<ul class="flex flex-col gap-1" data-testid="rent-table">
							{#each rentRows as row (row.label)}
								<li
									class={cn(
										'flex items-center justify-between rounded px-2 py-1 text-xs',
										row.active
											? 'bg-primary/15 font-semibold text-primary ring-1 ring-primary/40'
											: 'text-muted-foreground'
									)}
									data-rent-tier={row.label}
									data-active={row.active ? 'true' : 'false'}
								>
									<span>{row.label}</span>
									<span class="tabular-nums">{row.rent}¢</span>
								</li>
							{/each}
						</ul>
						{#if systemBonus}
							<p class="mt-2 text-[11px] text-primary">
								System Bonus active — full pair owned, base rent ×{SYSTEM_BONUS_MULTIPLIER}.
							</p>
						{/if}
					</div>

					<!-- Build costs -->
					<div class="grid grid-cols-2 gap-2" data-testid="upgrade-costs">
						<div class="rounded-lg border border-border/60 bg-background/50 px-3 py-2">
							<p class="text-[10px] tracking-widest text-muted-foreground uppercase">Outpost</p>
							<p class="text-sm font-semibold tabular-nums">{outpostCost(space)}¢</p>
						</div>
						<div class="rounded-lg border border-border/60 bg-background/50 px-3 py-2">
							<p class="text-[10px] tracking-widest text-muted-foreground uppercase">Starbase</p>
							<p class="text-sm font-semibold tabular-nums">{starbaseCost(space)}¢</p>
						</div>
					</div>

					<div class="flex items-center justify-between rounded-lg border border-ring/40 bg-primary/10 px-3 py-2">
						<span class="text-xs tracking-wide text-muted-foreground uppercase">Price · current rent</span>
						<span class="font-semibold tabular-nums" data-testid="inspector-rent">
							{space.price}¢ · {currentRent}¢
						</span>
					</div>
				{:else if space.kind === 'galaxy'}
					<div class="flex items-center justify-between rounded-lg border border-border/60 bg-background/50 px-3 py-2">
						<span class="text-xs tracking-wide text-muted-foreground uppercase">Price · base rent</span>
						<span class="font-semibold tabular-nums">{space.price}¢ · {space.baseRent}¢</span>
					</div>
					<div class="flex items-center justify-between rounded-lg border border-ring/40 bg-primary/10 px-3 py-2">
						<span class="text-xs tracking-wide text-muted-foreground uppercase">Current rent</span>
						<span class="font-semibold tabular-nums" data-testid="inspector-rent">{currentRent}¢</span>
					</div>
				{:else if space.kind === 'earth'}
					<Description>
						Collect a <span class="font-semibold text-primary">+{space.grant}¢ Mission Grant</span>
						whenever a ship passes or lands on Earth.
					</Description>
				{:else if space.kind === 'wormhole'}
					<Description>
						Landing here warps your ship 14 spaces forward to
						<span class="font-semibold text-foreground">{getSpace(space.target).name}</span>.
					</Description>
				{:else if space.kind === 'blackhole'}
					<Description>
						Ships caught here are trapped in the Event Horizon — escape by rolling doubles,
						paying fuel, or firing Escape Thrusters.
					</Description>
				{:else}
					<Description>
						Draw a card from the {space.deck === 'anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'}
						deck when you land here.
					</Description>
				{/if}
			</div>

			<Footer class="sm:justify-end">
				<Button variant="outline" onclick={closeInspector} data-testid="inspector-close-button">
					Close
				</Button>
			</Footer>
		</Content>
	{/if}
</Dialog>