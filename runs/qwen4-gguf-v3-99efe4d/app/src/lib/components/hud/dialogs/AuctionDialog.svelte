<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { minNextBid } from "$lib/engine/auction";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import { shipColor, shipIcon } from "$lib/components/board/visuals";
	import ActionDialog from "./ActionDialog.svelte";
	import type { AuctionState } from "$lib/engine/types";

	const game = $derived(gameStore.game);
	const auction = $derived(gameStore.auction);
	// M6: an AI bidder owns the beat — the gavel is visible but inert.
	const locked = $derived(aiController.aiActive);

	// Lags one step behind the live auction so the panel keeps its content
	// while the exit animation plays (the store nulls `auction` on settlement).
	let shown = $state<AuctionState | null>(null);
	$effect(() => {
		if (auction !== null) shown = auction;
	});

	const space = $derived(shown !== null ? BOARD[shown.index] : null);
	const actor = $derived.by(() => {
		const current = shown;
		if (current === null) return null;
		return game?.players.find((p) => p.id === current.turnPlayerId) ?? null;
	});
	const actorIsHuman = $derived(actor?.controller === "human");
	const canAct = $derived(shown !== null && actorIsHuman && !locked);

	// Legal bid chips: the minimum raise plus two concrete steps, capped by the
	// actor's balance (a bid can never exceed the bidder's credits).
	const minBid = $derived(shown !== null ? minNextBid(shown) : 0);
	const bidOptions = $derived.by(() => {
		if (actor === null) return [] as number[];
		const options: number[] = [];
		for (const bump of [0, 10, 20]) {
			const amount = minBid + bump;
			if (amount <= actor.credits && !options.includes(amount)) options.push(amount);
		}
		return options;
	});

	function fmt(value: number): string {
		return value.toLocaleString("en-US");
	}
</script>

<ActionDialog
	open={auction !== null}
	dismissible={false}
	testId="auction-dialog"
	kicker={shown !== null ? `Orbital Auction · list ${fmt(shown.listPrice)}₡` : "Orbital Auction"}
	title={space?.name ?? ""}
	description={
		space?.kind === "galaxy"
			? "Rent climbs with every galaxy its owner controls. The highest bid takes it."
			: "The highest bid takes the deed. Bids climb in 10₡ steps — no balance is ever overbid."
	}
>
	{#if shown && space}
		<div class="m7-auction">
			<div class="m7-auction-standing">
				<span class="m7-auction-standing-label">Standing bid</span>
				<span class="m7-auction-standing-value" data-testid="auction-current-bid">
					{shown.currentBid > 0 ? `${fmt(shown.currentBid)}₡` : "—"}
				</span>
				<span class="m7-auction-standing-min">opens at {fmt(shown.startBid)}₡</span>
			</div>

			<ul class="m7-auction-roster" role="list">
				{#each shown.activeBidders as id (id)}
					{@const bidder = game?.players.find((p) => p.id === id)}
					{@const Ship = bidder ? shipIcon(bidder.icon) : null}
					<li
						class="m7-auction-bidder"
						class:m7-auction-bidder--turn={id === shown.turnPlayerId}
						style="--ship: {bidder ? shipColor(bidder.color, bidder.id) : 'var(--muted)'}"
					>
						{#if Ship}
							<Ship class="m7-auction-bidder-icon" aria-hidden="true" />
						{/if}
						<span class="m7-auction-bidder-name">{bidder?.name ?? `Seat ${id}`}</span>
						<span class="m7-auction-bidder-credits" data-testid={`auction-credits-${id}`}>
							{bidder ? fmt(bidder.credits) : "—"}₡
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#snippet footer()}
		{#if canAct && actor}
			<div class="m7-auction-bids">
				{#each bidOptions as amount (amount)}
					<Button
						class="sm-action"
						variant={amount === minBid ? "default" : "outline"}
						onclick={() => gameStore.bidInAuction(amount)}
						data-testid={amount === minBid ? "auction-bid-min" : "auction-bid-raise"}
					>
						Bid {fmt(amount)}₡
					</Button>
				{/each}
			</div>
			<Button
				variant="destructive"
				class="sm-action"
				onclick={gameStore.dropFromAuction}
				data-testid="auction-drop"
			>
				Drop out
			</Button>
		{:else if actor}
			<p class="m7-auction-wait" data-testid="auction-wait">
				{actor.controller === "ai"
					? `${actor.name} is weighing a bid…`
					: `${actor.name} is at the gavel…`}
			</p>
		{/if}
	{/snippet}
</ActionDialog>