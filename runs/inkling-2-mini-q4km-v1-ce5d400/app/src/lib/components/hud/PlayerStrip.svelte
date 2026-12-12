<script lang="ts">
	import ShipIcon from '$lib/components/ShipIcon.svelte';
	import type { GameState } from '$lib/engine/types';
	import { Skull, Satellite, Star, ShieldCheck } from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let { game }: { game: GameState } = $props();

	function upgradesOwned(playerId: number): number {
		let total = 0;
		for (const own of Object.values(game.properties)) {
			if (own.ownerId === playerId) total += own.upgrades;
		}
		return total;
	}

	function spaceCount(playerId: number): number {
		let total = 0;
		for (const own of Object.values(game.properties)) {
			if (own.ownerId === playerId && !own.mortgaged) total += 1;
		}
		return total;
	}

	function hasStarbase(playerId: number): boolean {
		for (const own of Object.values(game.properties)) {
			if (own.ownerId === playerId && own.upgrades >= 4) return true;
		}
		return false;
	}
</script>

<div class="flex flex-wrap items-center gap-2" data-testid="player-strip">
	{#each game.players as player (player.id)}
		{@const isCurrent = player.id === game.players[game.currentPlayerIndex].id}
		<div
			class={cn(
				'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-all',
				player.eliminated
					? 'border-border/30 bg-card/30 opacity-50 grayscale'
					: isCurrent
						? 'border-primary/60 bg-primary/10 shadow-[0_0_16px_rgba(34,211,238,0.15)]'
						: 'border-border/50 bg-card/50 opacity-80',
			)}
			data-player={player.id}
			data-active={isCurrent && !player.eliminated ? 'true' : 'false'}
			data-eliminated={player.eliminated ? 'true' : 'false'}
		>
			<span
				class="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-black/80 ring-1 ring-black/30"
				style={`background-color:${player.color}`}
			>
				{player.id}
			</span>
			<div class="leading-tight">
				<p class="flex items-center gap-1.5 font-semibold text-foreground">
					<ShipIcon icon={player.icon} class="size-3 text-muted-foreground" aria-hidden="true" />
					{player.name}
					{#if player.keptCards.length > 0}
						<ShieldCheck class="size-3 text-emerald-300" aria-hidden="true" />
					{/if}
					{#if hasStarbase(player.id)}
						<Star class="size-3 fill-amber-300 text-amber-300" aria-hidden="true" />
					{/if}
				</p>
				{#if player.eliminated}
					<p class="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-destructive">
						<Skull class="size-3" aria-hidden="true" /> Eliminated
					</p>
				{:else}
					<p class="text-[10px] text-muted-foreground">
						{player.credits} CR · Space {player.position}
						{#if upgradesOwned(player.id) > 0}
							· <span class="inline-flex items-center gap-1"><Satellite class="size-3" aria-hidden="true" />{upgradesOwned(player.id)}</span>
						{/if}
						· {spaceCount(player.id)} spaces
					</p>
				{/if}
			</div>
		</div>
	{/each}
</div>
