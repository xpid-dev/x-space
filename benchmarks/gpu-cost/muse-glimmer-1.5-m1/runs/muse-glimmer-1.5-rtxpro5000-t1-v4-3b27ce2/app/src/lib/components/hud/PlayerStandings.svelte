<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import type { Player } from '$lib/engine/types';
	import ShipToken from '../board/ShipToken.svelte';

	let { players, currentPlayerIndex }: { players: Player[]; currentPlayerIndex: number } = $props();
</script>

<ul class="flex flex-col gap-1">
	{#each players as player (player.id)}
		<li
			class="flex min-h-[44px] items-center gap-2 rounded-md border px-2 py-1 {player.id === currentPlayerIndex
				? 'border-[var(--signal-ion)] bg-[color-mix(in_srgb,var(--signal-ion)_10%,transparent)]'
				: 'border-border bg-black/20'}"
			data-testid="standing-{player.id}"
		>
			<span class="h-6 w-6 shrink-0">
				<ShipToken {player} active={player.id === currentPlayerIndex} />
			</span>
			<span class="min-w-0 flex-1 truncate font-display text-xs font-semibold tracking-wide">
				{player.name}
			</span>
			{#if player.inBlackHole}
				<Badge variant="destructive" class="shrink-0 font-mono text-[10px]">EVENT HORIZON</Badge>
			{/if}
			<span class="shrink-0 font-mono text-xs text-[var(--signal-mint)] tabular-nums">
				{player.credits.toLocaleString()} CR
			</span>
		</li>
	{/each}
</ul>
