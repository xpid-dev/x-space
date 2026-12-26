<script lang="ts">
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Badge } from "$lib/components/ui/badge";
	import { auctionIncrement, openingBid, type AuctionState } from "$lib/engine/auction";
	import { spaceAt } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import { Gavel } from "@lucide/svelte";

	interface Props {
		auction: AuctionState | null;
		game: GameState;
		onBid: (amount: number) => void;
		onDrop: () => void;
	}

	let { auction, game, onBid, onDrop }: Props = $props();
	let customAmount = $state(0);

	const currentBidderId = $derived(
		auction ? auction.participants[auction.currentBidderIndex] : undefined,
	);
	const currentBidder = $derived(
		currentBidderId === undefined ? undefined : game.players[currentBidderId],
	);
	const isAiBidder = $derived(currentBidder?.controller === "ai");
	const space = $derived(auction ? spaceAt(auction.spaceIndex) : spaceAt(0));
	const nextBid = $derived(
		!auction ? 0 : auction.currentBid === 0 ? openingBid(auction.listPrice) : auction.currentBid + auctionIncrement(auction.currentBid),
	);
	const canBid = $derived(
		!!auction && !isAiBidder && !!currentBidder && !currentBidder.bankrupt && currentBidder.credits >= nextBid,
	);
	const canCustom = $derived(!!auction && !isAiBidder && customAmount > auction.currentBid && customAmount >= nextBid && customAmount <= (currentBidder?.credits ?? 0));

	function bidQuick() {
		if (canBid) onBid(nextBid);
	}
	function bidCustom() {
		if (canCustom) onBid(customAmount);
	}
</script>

<Dialog open={auction !== null}>
	<DialogContent
		showClose={false}
		class="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto"
		escapeKeydownBehavior="ignore"
		interactOutsideBehavior="ignore"
		aria-label="Orbital Auction"
	>
		<DialogHeader>
			<DialogTitle class="flex items-center gap-2">
				<Gavel class="h-5 w-5 text-amber-300" /> Orbital Auction — {space.name}
			</DialogTitle>
			<DialogDescription>
				{#if auction}
					List price ¢{auction.listPrice}. {currentBidder ? `${currentBidder.name} is bidding` : "Auction"}.
					Bid at least ¢{nextBid} or drop out. The last bidder standing wins.
				{/if}
			</DialogDescription>
		</DialogHeader>

		{#if auction}
			<div class="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
				<span>Current bid</span>
				<span class="font-mono text-lg font-bold">{auction.currentBid > 0 ? `¢${auction.currentBid}` : "No bids yet"}</span>
			</div>
			<div class="flex flex-wrap gap-1.5" aria-label="Participants">
				{#each auction.participants as id (id)}
					{@const player = game.players[id]}
					<Badge
						variant={id === auction.highBidderId ? "default" : "secondary"}
						class={id === currentBidderId ? "ring-2 ring-white/50" : ""}
						style={id === currentBidderId && player ? `background-color: ${player.color}; color: #000;` : ""}
					>
						{player?.name ?? `Player ${id}`}
						{auction.dropped.includes(id) ? " · dropped" : id === auction.highBidderId ? " · high bid" : ""}
					</Badge>
				{/each}
			</div>
			{#if isAiBidder}
				<p class="text-sm text-muted-foreground" aria-live="polite">🤖 {currentBidder?.name} (AI Pilot) is deciding…</p>
			{/if}
		{/if}

		<DialogFooter>
			<div class="flex w-full flex-wrap items-center gap-2">
				<input
					data-testid="auction-bid-amount"
					type="number"
					min={nextBid}
					value={customAmount || ""}
					placeholder={String(nextBid)}
					oninput={(e) => (customAmount = Number(e.currentTarget.value))}
					disabled={isAiBidder}
					class="min-h-11 w-28 rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
					aria-label="Custom bid amount"
				/>
				<Button data-testid="auction-bid" class="min-h-11 flex-1" onclick={bidQuick} disabled={!canBid}>
					Bid ¢{nextBid}
				</Button>
				<Button data-testid="auction-bid-custom" variant="secondary" class="min-h-11 flex-1" onclick={bidCustom} disabled={!canCustom}>
					Custom Bid
				</Button>
				<Button data-testid="auction-drop" variant="outline" class="min-h-11 flex-1" onclick={onDrop} disabled={isAiBidder}>
					Drop Out
				</Button>
			</div>
		</DialogFooter>
	</DialogContent>
</Dialog>
