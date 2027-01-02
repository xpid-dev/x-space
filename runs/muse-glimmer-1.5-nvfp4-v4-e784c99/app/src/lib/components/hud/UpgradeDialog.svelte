<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { spaceAt } from "$lib/engine/board";
	import { calculateRent, nextUpgradeLevel, tierName, upgradeCost } from "$lib/engine/economy";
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
	const game = $derived(store.game);
	const player = $derived(game?.players[game.currentPlayerIndex]);
	const nextLevel = $derived(game ? nextUpgradeLevel(game, spaceIndex) : null);
	const cost = $derived(upgradeCost(spaceIndex));
	const projectedRent = $derived.by(() => {
		if (!game || !nextLevel) return 0;
		const ownership = game.ownership[spaceIndex];
		if (!ownership) return 0;
		return calculateRent(
			{ ...game, ownership: { ...game.ownership, [spaceIndex]: { ...ownership, upgradeLevel: nextLevel } } },
			spaceIndex,
		);
	});
</script>

<Dialog bind:open onOpenChange={() => { open = true; }}>
	<DialogContent class="depth-dialog max-w-md" showClose={false}>
		<div class="depth-inner flex flex-col gap-4">
			<DialogHeader>
				<DialogTitle class="font-display tracking-widest">UPGRADE {spaceAt(spaceIndex).name.toUpperCase()}</DialogTitle>
				<DialogDescription>
					{player?.name} · Build {nextLevel ? tierName(nextLevel) : "structure"} for {cost} CR · Rent escalates to {projectedRent} CR.
				</DialogDescription>
			</DialogHeader>
			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1" data-testid="decline-upgrade" onclick={() => store.decline(spaceIndex)}>DECLINE</Button>
				<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="build-upgrade" onclick={() => store.build(spaceIndex)}>BUILD</Button>
			</DialogFooter>
		</div>
	</DialogContent>
</Dialog>
