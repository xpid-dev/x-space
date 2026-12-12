<script lang="ts">
	import { Eclipse, Galaxy, Globe, Tornado, Zap, Antenna, Landmark, Satellite, Star } from '@lucide/svelte';
	import {
		isCard,
		isCorner,
		isGalaxy,
		isProperty,
		type GameState,
		type Player,
		type PropertyOwnership,
		type Space,
	} from '$lib/engine/types';
	import SpaceInspector from '$lib/components/board/SpaceInspector.svelte';
	import { Popover, PopoverContent, PopoverTrigger } from '$lib/components/ui/popover';
	import { cn } from '$lib/utils';

	let {
		space,
		players,
		isActiveTile = false,
		isEarth = false,
		ownership = null,
		owner = null,
		game,
		inspected = false,
		onInspect,
		onClose,
	}: {
		space: Space;
		players: Player[];
		isActiveTile?: boolean;
		isEarth?: boolean;
		ownership?: PropertyOwnership | null;
		owner?: Player | null;
		game: GameState;
		inspected?: boolean;
		onInspect: () => void;
		onClose: () => void;
	} = $props();

	// Presentation-only short names so narrow tiles never break a word mid-word.
	const SHORT_NAMES: Record<string, string> = {
		'Subspace Transmission': 'Subspace',
	};
	const displayName = $derived(SHORT_NAMES[space.name] ?? space.name);

	const showTokens = $derived(players.length > 0);
	const owned = $derived(!!ownership);
	const isMortgaged = $derived(!!ownership?.mortgaged);
	const outposts = $derived(owned && !isMortgaged ? Math.min(ownership!.upgrades, 3) : 0);
	const hasStarbase = $derived(owned && !isMortgaged && !!ownership && ownership.upgrades >= 4);
</script>

<Popover open={inspected} onOpenChange={(value) => (value ? onInspect() : onClose())}>
	<PopoverTrigger
		class={cn(
				'relative flex aspect-square w-full cursor-pointer flex-col items-center justify-between overflow-hidden rounded-[3px] border border-border/40 p-[2px] text-center transition-all hover:-translate-y-[1px] hover:border-primary/60 hover:shadow-[0_0_12px_rgba(34,211,238,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
				isProperty(space) && 'bg-card/80',
				isGalaxy(space) && 'bg-muted/60',
				isCard(space) && 'bg-muted/40 border-dashed',
				isCorner(space) && 'bg-secondary/50',
				isActiveTile && 'ring-2 ring-primary/80 z-10',
				isEarth && 'ring-1 ring-primary/60',
				isMortgaged && 'border-dashed border-amber-400/60 bg-amber-500/5',
			)}
			style={[
				isProperty(space) ? `--group:${space.groupColor}` : '',
				owned && owner ? `box-shadow: inset 0 0 0 1.5px ${owner.color}, 0 0 8px ${owner.color}33` : '',
			]
				.filter(Boolean)
				.join('; ')}
			data-space={space.index}
			data-kind={space.kind}
			data-owned={owned ? 'true' : 'false'}
			data-active={isActiveTile ? 'true' : 'false'}
			title={space.name}
			aria-label={`${space.name} — click for details`}
		>
			{#if isProperty(space)}
				<!-- thin group-colored accent bar -->
				<div class="absolute inset-x-0 top-0 h-[3px]" style={`background-color:${space.groupColor}`}></div>
			{/if}

			<!-- owner badge -->
			{#if owned && owner}
				<span
					class="absolute right-[2px] top-[2px] z-10 flex size-[clamp(9px,1.2vw,14px)] items-center justify-center rounded-full font-bold leading-none text-black/85 ring-1 ring-black/40"
					style={`background-color:${owner.color}`}
					title={`${space.name} owned by ${owner.name}`}
					data-owner-badge={owner.id}
				>
					<span class="text-[clamp(5px,0.85vw,8px)]">{owner.id}</span>
				</span>
			{/if}

			<div class="flex w-full flex-col items-center gap-[2px] pt-[3px]">
				{#if isCorner(space) && space.corner === 'earth'}
					<Globe class="size-[clamp(10px,1.6vw,17px)] text-primary" aria-hidden="true" />
				{:else if isCorner(space) && space.corner === 'black-hole'}
					<Eclipse class="size-[clamp(10px,1.6vw,17px)] text-fuchsia-300" aria-hidden="true" />
				{:else if isCorner(space) && space.corner === 'wormhole-alpha'}
					<Tornado class="size-[clamp(10px,1.6vw,17px)] text-violet-300" aria-hidden="true" />
				{:else if isCorner(space) && space.corner === 'wormhole-beta'}
					<Tornado class="size-[clamp(10px,1.6vw,17px)] text-violet-300" aria-hidden="true" />
				{:else if isGalaxy(space)}
					<Galaxy class="size-[clamp(8px,1.3vw,13px)] text-amber-300" aria-hidden="true" />
				{:else if isCard(space) && space.cardType === 'cosmic-anomaly'}
					<Zap class="size-[clamp(8px,1.3vw,13px)] text-orange-300" aria-hidden="true" />
				{:else if isCard(space)}
					<Antenna class="size-[clamp(8px,1.3vw,13px)] text-emerald-300" aria-hidden="true" />
				{:else}
					<span
						class="mx-auto block rounded-full size-[clamp(5px,0.8vw,8px)]"
						style={isProperty(space) ? `background-color:${space.groupColor}` : undefined}
					></span>
				{/if}

				<p class="w-full px-0.5 text-[clamp(5.5px,1.05vw,9px)] leading-[1.15] font-semibold uppercase tracking-wide text-foreground/90 line-clamp-2">
					{displayName}
				</p>

				{#if isProperty(space)}
					<p class="text-[clamp(5px,0.9vw,8px)] font-medium text-muted-foreground">
						{space.price} CR
					</p>
				{:else if isCorner(space) && space.corner === 'earth'}
					<span
						class="rounded bg-primary/20 px-1 py-[1px] text-[clamp(4.5px,0.85vw,7px)] font-bold uppercase tracking-widest text-primary"
					>GO</span>
				{:else if isCard(space)}
					<p class="text-[clamp(4.5px,0.85vw,7px)] uppercase tracking-wide text-muted-foreground">event</p>
				{:else if isGalaxy(space)}
					<p class="text-[clamp(4.5px,0.85vw,7px)] uppercase tracking-wide text-muted-foreground">warp gate</p>
				{:else if isCorner(space)}
					<p class="text-[clamp(4.5px,0.85vw,7px)] uppercase tracking-wide text-muted-foreground">
						{space.corner === 'black-hole' ? 'jail' : 'special'}
					</p>
				{/if}

				<!-- build indicator row -->
				{#if owned}
					{#if isMortgaged}
						<span class="inline-flex items-center gap-[2px] rounded bg-amber-500/15 px-1 py-[1px] text-[clamp(4.5px,0.8vw,7px)] font-bold uppercase tracking-wide text-amber-300">
							<Landmark class="size-[clamp(6px,0.9vw,9px)]" aria-hidden="true" />
							mortgaged
						</span>
					{:else if outposts > 0 || hasStarbase}
						<span
							class="inline-flex items-center gap-[2px] text-cyan-300"
							data-testid={`tile-upgrades-${space.index}`}
							data-upgrades={ownership?.upgrades ?? 0}
						>
							{#each Array.from({ length: outposts }) as _, i (i)}
								<Satellite class="size-[clamp(6px,0.9vw,9px)]" aria-hidden="true" />
							{/each}
							{#if hasStarbase}
								<Star class="size-[clamp(6px,0.9vw,9px)] fill-amber-300 text-amber-300" aria-hidden="true" />
							{/if}
						</span>
					{/if}
				{/if}
			</div>

			<!-- 2x2 token sub-grid: up to 4 players without overlap -->
			<div
				class={cn(
					'grid w-full h-[21%] min-h-[11px] grid-cols-2 grid-rows-2 gap-[2px] pb-[3px] transition-opacity',
					showTokens ? 'opacity-100' : 'opacity-0',
				)}
				aria-hidden="true"
			>
				{#each [0, 1, 2, 3] as i (i)}
					{#if players[i]}
						<span class="flex items-center justify-center">
							<span
								class="player-token flex size-[clamp(8px,1.15vw,13px)] items-center justify-center rounded-full ring-1 ring-black/50 shadow-sm transition-opacity duration-200"
								data-token-player={players[i].id}
								style={`background-color:${players[i].color};box-shadow:0 0 6px ${players[i].color}66`}
								title={players[i].name}
							>
								<span class="text-[clamp(5px,0.85vw,7px)] font-bold leading-none text-black/80">
									{players[i].id}
								</span>
							</span>
						</span>
					{:else}
						<span></span>
					{/if}
				{/each}
			</div>
	</PopoverTrigger>
	<PopoverContent
		class="w-72 max-h-[min(72vh,560px)] overflow-y-auto border-border/70 bg-popover/95 p-3 shadow-2xl backdrop-blur-md sm:w-80"
		align="center"
		sideOffset={8}
	>
		<SpaceInspector {game} {space} />
	</PopoverContent>
</Popover>
