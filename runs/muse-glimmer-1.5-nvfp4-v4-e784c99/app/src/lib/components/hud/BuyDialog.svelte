<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { spaceAt } from "$lib/engine/board";
	import {
		GALAXY_RENT,
		RENT_ESCALATION_START_ROUND,
		rentMultiplier,
	} from "$lib/engine/economy";
	import { Button } from "$lib/components/ui/button";
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";

	let { store, spaceIndex }: { store: GameStore; spaceIndex: number } = $props();
	// Decision dialogs are forced-open: Escape must not dismiss them.
	let open = $state(true);
	const space = $derived(spaceAt(spaceIndex));
	const game = $derived(store.game);
	const player = $derived(game?.players[game.currentPlayerIndex]);
</script>

<Dialog bind:open onOpenChange={() => { open = true; }}>
	<DialogContent class="depth-dialog max-w-md" showClose={false}>
		<div class="depth-inner flex flex-col gap-4">
			<DialogHeader>
				<DialogTitle class="font-display tracking-widest">SECURE {space.name.toUpperCase()}</DialogTitle>
				<DialogDescription>
					{player?.name} · {player?.credits.toLocaleString()} CR available · Price {space.kind === "property" || space.kind === "galaxy" ? space.price : 0} CR
				</DialogDescription>
			</DialogHeader>
			{#if space.kind === "property"}
				<table class="w-full font-mono text-xs tabular-nums">
					<tbody>
						<tr><td>Base rent</td><td class="text-right">{space.rentTiers.base} CR</td></tr>
						<tr><td>System Bonus (pair)</td><td class="text-right">{space.rentTiers.systemBonus} CR</td></tr>
						<tr><td>Outposts 1–3</td><td class="text-right">{space.rentTiers.outposts.join(" / ")} CR</td></tr>
						<tr><td>Starbase</td><td class="text-right">{space.rentTiers.starbase} CR</td></tr>
					</tbody>
				</table>
			{:else if space.kind === "galaxy"}
				<p class="font-mono text-xs text-muted-foreground">Galaxy rent scales with galaxies owned: {#each GALAXY_RENT as rent, i (i)}{#if i > 0} · {/if}{i + 1} → {rent} CR{/each}.</p>
			{/if}
			{#if game && rentMultiplier(game.round) > 1}
				<p class="font-mono text-xs text-muted-foreground">
					Late-round escalation active: rent ×{rentMultiplier(game.round).toFixed(2)} at round {game.round}.
				</p>
			{:else}
				<p class="font-mono text-xs text-muted-foreground">
					Rent escalates from round {RENT_ESCALATION_START_ROUND} (see Flight Manual).
				</p>
			{/if}
			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1" data-testid="pass-property" onclick={() => store.pass(spaceIndex)}>PASS</Button>
				<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="buy-property" onclick={() => store.buy(spaceIndex)}>BUY</Button>
			</DialogFooter>
		</div>
	</DialogContent>
</Dialog>
