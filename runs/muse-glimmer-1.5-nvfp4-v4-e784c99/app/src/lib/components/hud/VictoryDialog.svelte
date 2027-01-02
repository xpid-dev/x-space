<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import ShipEmblem from "$lib/components/board/ShipEmblem.svelte";
	import { Button } from "$lib/components/ui/button";
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";

	let { store }: { store: GameStore } = $props();
	// Decision dialogs are forced-open: Escape must not dismiss them.
	let open = $state(true);
	const game = $derived(store.game);
	const winner = $derived(game?.players.find((p) => p.id === game.winnerId));
	const ranked = $derived(
		game ? [...game.players].sort((a, b) => Number(b.bankrupt) - Number(a.bankrupt) || b.credits - a.credits) : [],
	);
	const turnLimitWin = $derived(!!game?.modifiers.turnLimit);
</script>

<Dialog bind:open onOpenChange={() => { open = true; }}>
	<DialogContent class="depth-dialog max-w-md" showClose={false}>
		<div class="depth-inner flex flex-col gap-4">
			<DialogHeader>
				<DialogTitle class="font-display tracking-widest" style="color: var(--signal-mint)">MISSION COMPLETE</DialogTitle>
				<DialogDescription>{turnLimitWin ? "Turn Limit reached — highest net worth wins the debrief." : "Last commander standing — victory debrief."}</DialogDescription>
			</DialogHeader>
			{#if winner}
				<div class="flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2">
					<ShipEmblem hull={winner.hull} color={winner.color} size={40} />
					<div>
						<p class="font-display text-lg font-bold tracking-wide" style="color: {winner.color}">{winner.name}</p>
						<p class="font-mono text-xs tabular-nums text-muted-foreground">{winner.credits.toLocaleString()} CR · {Object.values(game?.ownership ?? {}).filter((o) => o.ownerId === winner.id).length} sectors held</p>
					</div>
				</div>
			{/if}
			<ul class="flex flex-col gap-1">
				{#each ranked as player (player.id)}
					<li class="flex items-center gap-2 font-mono text-xs tabular-nums">
						<ShipEmblem hull={player.hull} color={player.color} size={16} />
						<span style="color: {player.color}">{player.name}</span>
						<span class="ml-auto">{player.bankrupt ? "ELIMINATED" : `${player.credits.toLocaleString()} CR`}</span>
					</li>
				{/each}
			</ul>
			<DialogFooter>
				<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="new-mission" onclick={() => store.reset()}>
					LAUNCH NEW MISSION
				</Button>
			</DialogFooter>
		</div>
	</DialogContent>
</Dialog>
