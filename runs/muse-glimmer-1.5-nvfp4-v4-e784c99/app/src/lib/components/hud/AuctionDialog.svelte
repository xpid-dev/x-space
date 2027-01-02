<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { spaceAt } from "$lib/engine/board";
	import { auctionMinBid, auctionStartingBid } from "$lib/engine/auction";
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
	const pending = $derived(game?.pendingAction?.kind === "auction" ? game.pendingAction : null);
	const space = $derived(pending ? spaceAt(pending.spaceIndex) : null);
	const price = $derived(space && (space.kind === "property" || space.kind === "galaxy") ? space.price : 0);
	const minBid = $derived(pending ? auctionMinBid(pending) : 0);
	const bidder = $derived(pending ? game?.players.find((p) => p.id === pending.currentBidderId) : undefined);
	const highBidder = $derived(
		pending?.highBidderId ? game?.players.find((p) => p.id === pending.highBidderId) : undefined,
	);
	const isMyBid = $derived(bidder?.controller === "human");
	let customBid = $state(0);
	const customValid = $derived(
		isMyBid &&
			Number.isInteger(customBid) &&
			customBid >= minBid &&
			(bidder?.credits ?? 0) >= customBid,
	);
</script>

{#if pending && space}
	<Dialog bind:open onOpenChange={() => { open = true; }}>
		<DialogContent class="depth-dialog max-w-md" showClose={false}>
			<div class="depth-inner flex flex-col gap-4">
				<DialogHeader>
					<DialogTitle class="font-display tracking-widest">ORBITAL AUCTION — {space.name.toUpperCase()}</DialogTitle>
					<DialogDescription>
						{#if highBidder}
							High bid: {pending.currentBid} CR by {highBidder.name}
						{:else}
							No bids yet · Opening bid {auctionStartingBid(price)} CR
						{/if}
						· List price {price} CR
					</DialogDescription>
				</DialogHeader>
				<ul class="flex flex-wrap gap-1.5" aria-label="Active bidders">
					{#each pending.participants as id (id)}
						{@const p = game?.players.find((pl) => pl.id === id)}
						{#if p}
							<li
								class="rounded border border-border px-2 py-1 font-mono text-[11px]"
								style:border-color={id === pending.highBidderId ? "var(--signal-amber)" : id === pending.currentBidderId ? "var(--signal-ion)" : undefined}
								style:background={id === pending.currentBidderId ? "var(--muted)" : undefined}
							>
								{p.name} · {p.credits.toLocaleString()} CR
							</li>
						{/if}
					{/each}
				</ul>
				{#if isMyBid && bidder}
					<p class="font-mono text-xs text-muted-foreground">
						Your bid · Minimum next bid {minBid} CR · You have {bidder.credits.toLocaleString()} CR
					</p>
					<div class="flex items-end gap-2">
						<label class="flex flex-1 flex-col gap-1 font-mono text-xs text-muted-foreground">
							Custom bid (CR)
							<input
								type="number"
								min={minBid}
								max={bidder.credits}
								step={10}
								bind:value={customBid}
								data-testid="auction-custom-bid"
								class="min-h-11 w-full rounded-md border border-border bg-background px-2 font-mono text-sm tabular-nums text-foreground"
							/>
						</label>
						<Button
							class="min-h-11 font-display font-bold tracking-widest"
							data-testid="auction-bid"
							disabled={!customValid}
							onclick={() => store.auctionBid(customBid)}
						>
							BID
						</Button>
					</div>
					<DialogFooter>
						<Button variant="outline" class="min-h-11 flex-1" data-testid="auction-drop" onclick={() => store.auctionDrop()}>DROP OUT</Button>
						<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="auction-quick-bid" onclick={() => store.auctionQuickBid()}>
							QUICK BID · {minBid} CR
						</Button>
					</DialogFooter>
				{:else if bidder}
					<p class="font-mono text-xs text-muted-foreground" aria-live="polite">
						{bidder.name} is deciding…
					</p>
				{/if}
			</div>
		</DialogContent>
	</Dialog>
{/if}
