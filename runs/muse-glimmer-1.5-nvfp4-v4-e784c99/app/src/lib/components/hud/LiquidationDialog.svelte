<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { spaceAt } from "$lib/engine/board";
	import { mortgageValue, sellValue, tierName } from "$lib/engine/economy";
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
	const player = $derived(game?.players[game.currentPlayerIndex]);
	const pending = $derived(game?.pendingAction?.kind === "liquidation" ? game.pendingAction : null);
	const creditor = $derived(pending ? game?.players.find((p) => p.id === pending.creditorId) : undefined);
	const assets = $derived(
		game && player
			? Object.entries(game.ownership)
					.filter(([, o]) => o.ownerId === player.id)
					.map(([key]) => Number(key))
					.sort((a, b) => a - b)
			: [],
	);
</script>

<Dialog bind:open onOpenChange={() => { open = true; }}>
	<DialogContent class="depth-dialog max-w-md" showClose={false}>
		<div class="depth-inner flex flex-col gap-4">
			<DialogHeader>
				<DialogTitle class="font-display tracking-widest" style="color: var(--signal-crimson)">LIQUIDATION REQUIRED</DialogTitle>
				<DialogDescription>
					{player?.name} owes {pending?.amount ?? 0} CR {creditor ? `to ${creditor.name}` : "to the void (card debt)"} and holds {player?.credits.toLocaleString() ?? 0} CR.
					Sell upgrades for 50% or mortgage a property to cover the debt.
				</DialogDescription>
			</DialogHeader>
			<ul class="flex flex-col gap-2">
				{#each assets as index (index)}
					{@const ownership = game?.ownership[index]}
					{#if ownership}
						<li class="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-2">
							<span class="font-display text-sm font-semibold">{spaceAt(index).name}</span>
							<span class="font-mono text-[11px] text-muted-foreground">
								{ownership.upgradeLevel > 0 ? tierName(ownership.upgradeLevel) : "No structures"}{ownership.mortgaged ? " · MORTGAGED" : ""}
							</span>
							<span class="ml-auto flex gap-2">
								{#if ownership.upgradeLevel > 0}
									<Button variant="secondary" size="sm" class="min-h-11" data-testid="sell-{index}" onclick={() => store.sell(index)}>
										SELL · {sellValue(index)} CR
									</Button>
								{/if}
								{#if ownership.upgradeLevel === 0 && !ownership.mortgaged}
									<Button variant="secondary" size="sm" class="min-h-11" data-testid="mortgage-{index}" onclick={() => store.mortgageProperty(index)}>
										MORTGAGE · {mortgageValue(index)} CR
									</Button>
								{/if}
							</span>
						</li>
					{/if}
				{/each}
			</ul>
			{#if assets.length === 0}
				<p class="font-mono text-xs text-muted-foreground">No assets to liquidate.</p>
			{/if}
			<DialogFooter>
				<Button variant="destructive" class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="declare-bankruptcy" onclick={() => store.bankrupt()}>
					DECLARE BANKRUPTCY
				</Button>
			</DialogFooter>
		</div>
	</DialogContent>
</Dialog>
