<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Gavel } from "@lucide/svelte";
	import { currentBidderId, nextBidFor } from "$lib/engine/auction";
	import { getSpace } from "$lib/engine/board";
	import { game } from "$lib/stores/game.svelte";
	import { auctionBid, auctionDrop } from "$lib/stores/negotiation.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Orbital Auction (Milestone 7). Opens the moment a pilot passes on (or
	 * cannot afford) an unclaimed Planet/Galaxy, and owns the turn until it
	 * settles. Bidding runs clockwise after the passer; the passer is eligible
	 * too, so two-player crews can auction. While an AI Pilot holds the pointer
	 * this is a spectator view — the controller dispatches its bid/drop.
	 */
	const auction = $derived(game.state?.auction ?? null);
	const open = $derived(auction !== null && game.state?.phase === "playing");

	const info = $derived.by(() => {
		if (auction === null) return null;
		const space = getSpace(auction.spaceIndex);
		if (space.kind === "property" || space.kind === "galaxy") {
			return { name: space.name, price: space.price };
		}
		return null;
	});

	const bidderId = $derived(
		game.state !== null && game.state.auction !== null ? currentBidderId(game.state) : null,
	);
	const bidder = $derived(bidderId !== null ? (game.state?.players[bidderId] ?? null) : null);
	const bidderIsHuman = $derived(bidder !== null && game.controllerOf(bidder.id) === "human");
	// Locked whenever the pointer is on an AI pilot (or nobody sane).
	const locked = $derived(auction !== null && !bidderIsHuman);
	const nextBid = $derived(auction !== null ? nextBidFor(auction) : 0);

	/** Custom bid amount — parsed lazily; the quick Bid covers the increment. */
	let custom = $state("");
	const customValue = $derived.by(() => {
		const parsed = Number.parseInt(custom, 10);
		return Number.isFinite(parsed) ? parsed : null;
	});
	const customValid = $derived(
		customValue !== null &&
		auction !== null &&
		customValue >= nextBidFor(auction) &&
		customValue <= (bidder?.credits ?? 0),
	);

	function bid(amount?: number): void {
		if (bidderId === null) return;
		auctionBid(game, bidderId, amount);
		custom = "";
	}

	function drop(): void {
		if (bidderId === null) return;
		auctionDrop(game, bidderId);
	}

	function onCustomKeydown(event: KeyboardEvent): void {
		if (event.key === "Enter" && customValid) bid(customValue ?? undefined);
	}
</script>

<ActionDialog
	open={open}
	title={info ? `Orbital Auction — ${info.name}` : "Orbital Auction"}
	description={info && auction !== null
		? `Unclaimed. List price ${info.price} CR · opens at ${auction.minBid} CR. Bidding runs clockwise after the passer.`
		: ""}
	locked={locked}
	lockedNote="AI Pilot is bidding…"
	testid="auction-dialog"
>
	<div class="auction-headline">
		<span class="auction-bid-row" style="flex: 1">
			{#if auction !== null && auction.highBid > 0}
				<span class="auction-bid-amount" data-testid="auction-high-bid">
					{auction.highBid} CR
				</span>
				<span class="auction-bid-leader">
					{game.state?.players[auction.highBidderId ?? 0]?.name ?? "—"} leads
				</span>
			{:else}
				<span class="auction-bid-amount" data-testid="auction-high-bid">No bids yet</span>
				<span class="auction-bid-leader">opens at {auction?.minBid ?? 0} CR</span>
			{/if}
		</span>
	</div>

	<div class="auction-bidders" data-testid="auction-bidders">
		{#each game.state?.players ?? [] as player (player.id)}
			<span
				class="auction-bidder"
				class:auction-bidder--active={auction?.eligible.includes(player.id) === true &&
					player.id === bidderId}
				class:auction-bidder--out={auction !== null && !auction.eligible.includes(player.id)}
			>
				{player.name}
				{#if auction?.eligible.includes(player.id) === true && player.id === bidderId}
					<span class="auction-bidder-turn">to bid</span>
				{/if}
				<span class="auction-bidder-credits">{player.credits} CR</span>
			</span>
		{/each}
	</div>

	{#if bidderIsHuman && auction !== null}
		<div class="auction-controls">
			<div class="dialog-actions">
				<Button variant="outline" onclick={() => drop()} data-testid="auction-drop">
					Drop Out
				</Button>
				<Button onclick={() => bid()} data-testid="auction-bid">
					<Gavel class="btn-icon" aria-hidden="true" /> Bid {nextBid} CR
				</Button>
			</div>
			<div class="auction-custom">
				<input
					type="number"
					min={nextBid}
					max={bidder?.credits ?? 0}
					placeholder={`Custom bid ≥ ${nextBid} CR`}
					bind:value={custom}
					onkeydown={onCustomKeydown}
					aria-label="Custom bid amount"
					data-testid="auction-custom-input"
				/>
				<Button
					variant="secondary"
					disabled={!customValid}
					onclick={() => bid(customValue ?? undefined)}
					data-testid="auction-custom-bid"
				>
					Bid
				</Button>
			</div>
			<p class="auction-hint">
				Dropping voids your bid and leaves the auction; a winner must actually bid — if
				everyone drops, the world stays unowned.
			</p>
		</div>
	{/if}
</ActionDialog>