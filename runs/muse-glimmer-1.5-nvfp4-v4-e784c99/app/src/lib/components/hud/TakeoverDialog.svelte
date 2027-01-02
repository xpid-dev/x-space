<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { spaceAt } from "$lib/engine/board";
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
	const pending = $derived(game?.pendingAction?.kind === "takeover" ? game.pendingAction : null);
	const space = $derived(pending ? spaceAt(pending.spaceIndex) : null);
	const player = $derived(game?.players[game.currentPlayerIndex]);
	const owner = $derived(pending ? game?.players.find((p) => p.id === pending.ownerId) : undefined);
	const cost = $derived(space && space.kind === "property" ? 2 * space.price : 0);
</script>

{#if pending && space && space.kind === "property"}
	<Dialog bind:open onOpenChange={() => { open = true; }}>
		<DialogContent class="depth-dialog max-w-md" showClose={false}>
			<div class="depth-inner flex flex-col gap-4">
				<DialogHeader>
					<DialogTitle class="font-display tracking-widest" style="color: var(--signal-amber)">HOSTILE TAKEOVER</DialogTitle>
					<DialogDescription>
						{player?.name} · {player?.credits.toLocaleString()} CR available · Declining charges no rent.
					</DialogDescription>
				</DialogHeader>
				<div class="flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2">
					{#if owner}<ShipEmblem hull={owner.hull} color={owner.color} size={32} />{/if}
					<div>
						<p class="font-display font-semibold tracking-wide">{space.name}</p>
						<p class="font-mono text-[11px] text-muted-foreground">
							Owned by {owner?.name} · un-upgraded · Seize for {cost} CR (2× {space.price} CR)
						</p>
					</div>
				</div>
				<DialogFooter>
					<Button variant="outline" class="min-h-11 flex-1" data-testid="decline-takeover" onclick={() => store.declineTakeover(pending.spaceIndex)}>DECLINE</Button>
					<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="accept-takeover" onclick={() => store.acceptTakeover(pending.spaceIndex)}>TAKE OVER · {cost} CR</Button>
				</DialogFooter>
			</div>
		</DialogContent>
	</Dialog>
{/if}
