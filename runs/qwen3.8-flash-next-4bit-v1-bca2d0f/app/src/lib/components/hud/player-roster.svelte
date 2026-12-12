<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import type { GameState } from '$lib/engine/types';
	import { formatCredits, formatShort } from '$lib/format';

	let { state }: { state: GameState } = $props();

	const activeId = $derived(state.players[state.currentPlayerIndex]?.id);
</script>

<div class="flex shrink-0 flex-col gap-1" data-testid="roster">
	<h2 class="text-lg font-semibold uppercase tracking-[0.18em] text-muted-foreground">Crews</h2>
	<ol class="grid grid-cols-2 gap-x-1.5 gap-y-1 text-[0.6875rem] leading-tight">
		{#each state.players as ship (ship.id)}
			<li
				class="min-w-0 rounded-md border px-1.5 py-1"
				data-active={ship.id === activeId}
				data-crew={ship.id}
				aria-label={`${ship.id}, ${ship.name}, ${ship.role}, ${formatCredits(ship.credits)}${
					ship.bankrupt ? ', eliminated' : ''
				}${ship.inBlackHole ? ', trapped in the Event Horizon' : ''}`}
			>
				<p class="truncate font-semibold">{ship.id} · {ship.name}</p>
				<p class="flex items-center gap-1 overflow-hidden text-muted-foreground">
					<span class="truncate">{ship.role} · {formatShort(ship.credits)} CR</span>
					{#if ship.bankrupt}
						<Badge variant="destructive" class="shrink-0 px-1 py-0 text-[0.5rem]">Out</Badge>
					{:else if ship.inBlackHole}
						<Badge variant="destructive" class="shrink-0 px-1 py-0 text-[0.5rem]">Hole</Badge>
					{/if}
				</p>
			</li>
		{/each}
	</ol>
</div>
