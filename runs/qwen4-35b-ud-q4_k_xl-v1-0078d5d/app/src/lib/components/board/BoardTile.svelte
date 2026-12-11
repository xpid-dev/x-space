<script lang="ts">
	import Banknote from '@lucide/svelte/icons/banknote';
	import Castle from '@lucide/svelte/icons/castle';
	import Flag from '@lucide/svelte/icons/flag';
	import Orbit from '@lucide/svelte/icons/orbit';
	import Radio from '@lucide/svelte/icons/radio';
	import Rocket from '@lucide/svelte/icons/rocket';
	import Siren from '@lucide/svelte/icons/siren';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Tornado from '@lucide/svelte/icons/tornado';
	import type {
		ColorGroupId,
		OwnedProperty,
		Player,
		PlayerColor,
		Space,
	} from '$lib/engine/types';
	import { cn } from '$lib/utils';

	let {
		space,
		occupants,
		highlight,
		owner,
		record,
		onInspect,
	}: {
		space: Space;
		occupants: Player[];
		/** True when the active player's ship sits on this space. */
		highlight: boolean;
		/** Owner of this space, or null when unclaimed. */
		owner: Player | null;
		/** Ownership record (outposts, starbase, mortgage), or null. */
		record: OwnedProperty | null;
		/** Open the Property Inspector for this tile. */
		onInspect: () => void;
	} = $props();

	const GROUP_STRIP: Record<ColorGroupId, string> = {
		'inner-rock': 'bg-orange-400',
		'red-frontier': 'bg-red-500',
		'asteroid-belt': 'bg-stone-400',
		jovian: 'bg-yellow-600',
		ringed: 'bg-amber-300',
		'ice-giants': 'bg-sky-400',
		'kuiper-edge': 'bg-indigo-400',
		'home-orbit': 'bg-violet-400',
	};

	const TOKEN_DOT: Record<PlayerColor, string> = {
		cyan: 'bg-cyan-400 shadow-cyan-400/50',
		amber: 'bg-amber-400 shadow-amber-400/50',
		fuchsia: 'bg-fuchsia-400 shadow-fuchsia-400/50',
		emerald: 'bg-emerald-400 shadow-emerald-400/50',
	};

	const OWNER_BORDER: Record<PlayerColor, string> = {
		cyan: 'border-cyan-400/80',
		amber: 'border-amber-400/80',
		fuchsia: 'border-fuchsia-400/80',
		emerald: 'border-emerald-400/80',
	};

	const isSpecial = $derived(space.kind !== 'property');
	const ICON_CLASS = 'size-3 shrink-0 text-muted-foreground sm:size-3.5';
	const UPGRADE_ICON_CLASS = 'size-2 sm:size-2.5';
	const title = $derived(
		space.kind === 'property'
			? `${space.name} — ${space.price}¢`
			: space.kind === 'galaxy'
				? `${space.name} — ${space.price}¢`
				: space.name
	);
	const fullTitle = $derived(
		owner && record
			? record.mortgaged
				? `${title} — owned by P${owner.id + 1} (mortgaged)`
				: record.starbase
					? `${title} — owned by P${owner.id + 1}, Starbase`
					: `${title} — owned by P${owner.id + 1}, ${record.outposts} Outpost${record.outposts === 1 ? '' : 's'}`
			: title
	);
</script>

<button
	type="button"
	class={cn(
		'relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-md border bg-card text-card-foreground',
		'transition-colors hover:border-ring/70 hover:bg-accent/40',
		'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
		isSpecial && 'bg-secondary/60',
		owner && record && !record.mortgaged && OWNER_BORDER[owner.color],
		owner && record?.mortgaged && 'border-dashed opacity-70',
		highlight && 'border-ring ring-1 ring-ring/60'
	)}
	style:grid-area="{space.row + 1} / {space.col + 1}"
	onclick={onInspect}
	data-space-index={space.index}
	data-space-name={space.name}
	data-players={occupants.map((o) => o.id).join(',')}
	data-in-black-hole={occupants.some((o) => o.inBlackHole) ? 'true' : undefined}
	data-owner={owner ? owner.id : ''}
	data-outposts={record?.outposts ?? 0}
	data-starbase={record?.starbase ? 'true' : 'false'}
	data-mortgaged={record?.mortgaged ? 'true' : 'false'}
	title={fullTitle}
	aria-label={fullTitle}
>
	{#if space.kind === 'property'}
		<div class={cn('h-1 w-full shrink-0', GROUP_STRIP[space.group])}></div>
	{/if}

	{#if owner && record}
		<!-- Ownership badge -->
		<span
			class={cn(
				'absolute top-0.5 right-0.5 z-10 flex size-2.5 items-center justify-center rounded-full text-[6px] font-bold text-background sm:size-3 sm:text-[7px]',
				TOKEN_DOT[owner.color]
			)}
			data-owner-badge={owner.id}
			aria-hidden="true"
		>
			{owner.id + 1}
		</span>
	{/if}

	<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 pt-0.5 text-center">
		{#if space.kind === 'earth'}
			<Rocket class={ICON_CLASS} />
		{:else if space.kind === 'wormhole'}
			<Orbit class={ICON_CLASS} />
		{:else if space.kind === 'blackhole'}
			<Tornado class={ICON_CLASS} />
		{:else if space.kind === 'galaxy'}
			<Sparkles class={ICON_CLASS} />
		{:else if space.kind === 'card'}
			{#if space.deck === 'anomaly'}
				<Siren class={ICON_CLASS} />
			{:else}
				<Radio class={ICON_CLASS} />
			{/if}
		{/if}
		<span class="line-clamp-2 text-[7px] leading-[1.15] font-medium tracking-tight text-foreground/90 sm:text-[9px]">
			{space.name}
		</span>
		{#if space.kind === 'property'}
			<span class="text-[7px] leading-none text-muted-foreground tabular-nums sm:text-[8px]">{space.price}¢</span>
		{/if}
		{#if space.kind === 'earth'}
			<span class="text-[7px] leading-none font-semibold text-primary sm:text-[8px]">+{space.grant}¢</span>
		{/if}
		{#if record && (record.outposts > 0 || record.starbase || record.mortgaged)}
			<!-- Built upgrades / mortgage status -->
			<span class="flex items-center justify-center gap-px" data-upgrade-row>
				{#if record.mortgaged}
					<Banknote class={cn(UPGRADE_ICON_CLASS, 'text-muted-foreground')} data-mortgage-icon="true" />
				{/if}
				{#if record.outposts > 0}
					{#each Array.from({ length: record.outposts }, (_, i) => i) as i (i)}
						<Flag class={cn(UPGRADE_ICON_CLASS, 'text-foreground')} data-outpost-icon="true" />
					{/each}
				{/if}
				{#if record.starbase}
					<Castle class={cn(UPGRADE_ICON_CLASS, 'text-primary')} data-starbase-icon="true" />
				{/if}
			</span>
		{/if}
	</div>

	<!-- 2×2 token sub-grid so up to 4 ships can share a space -->
	<div class="grid shrink-0 grid-cols-2 grid-rows-2 gap-px p-px" aria-hidden="true">
		{#each [0, 1, 2, 3] as cellId (cellId)}
			{@const occupant = occupants.find((o) => o.id === cellId)}
			<div class="flex size-2 items-center justify-center sm:size-2.5">
				{#if occupant}
					<span
						class={cn(
							'size-1.5 rounded-full shadow sm:size-2',
							TOKEN_DOT[occupant.color],
							occupant.inBlackHole && 'opacity-40'
						)}
						data-token-player={occupant.id}
					></span>
				{/if}
			</div>
		{/each}
	</div>
</button>