<script lang="ts">
	import { onDestroy } from "svelte";
	import { Button } from "$lib/components/ui/button";
	import { AUCTION_INCREMENT, auctionOpeningBid } from "$lib/engine/auction";
	import { Gavel } from "@lucide/svelte";
	import { spaceAt } from "$lib/engine/game";
	import { auction } from "$lib/stores/auction.svelte";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/** Frozen view of a live auction — kept through the exit transition. */
	interface AuctionView {
		readonly spaceIndex: number;
		readonly spaceName: string;
		readonly price: number;
		readonly openingBid: number;
		readonly currentBid: number;
		readonly highBidderName: string | null;
		readonly cursorId: string;
		readonly cursorName: string;
		readonly cursorCredits: number;
		readonly cursorIsAi: boolean;
		readonly bidders: readonly {
			readonly id: string;
			readonly name: string;
			readonly credits: number;
			readonly dropped: boolean;
		}[];
	}

	let shown = $state<AuctionView | null>(null);
	/** Custom bid amount (null = ride the quick increment). */
	let customBid = $state<number | null>(null);
	/** Cursor+bid identity: changing it resets the custom amount to the new floor. */
	let bidKey = $state("");

	function buildView(): AuctionView | null {
		const state = game.state;
		const live = game.auction;
		if (!state || !live) return null;
		const space = spaceAt(live.spaceIndex);
		if (space.kind !== "property" && space.kind !== "galaxy") return null;
		const openingBid = auctionOpeningBid(space.price);
		const cursorId = live.order[live.cursor] ?? "";
		const cursor = state.players.find((p) => p.id === cursorId);
		return {
			spaceIndex: live.spaceIndex,
			spaceName: space.name,
			price: space.price,
			openingBid,
			currentBid: live.currentBid,
			highBidderName: live.highBidderId
				? (state.players.find((p) => p.id === live.highBidderId)?.name ?? null)
				: null,
			cursorId,
			cursorName: cursor?.name ?? "A rival",
			cursorCredits: cursor?.credits ?? 0,
			cursorIsAi: cursor?.controller === "ai",
			bidders: live.order.map((id) => {
				const player = state.players.find((p) => p.id === id);
				return {
					id,
					name: player?.name ?? id,
					credits: player?.credits ?? 0,
					dropped: live.dropped.includes(id),
				};
			}),
		};
	}

	// Snapshot while the auction lives; the last snapshot carries the exit animation.
	$effect.pre(() => {
		const view = buildView();
		if (!view) {
			// The auction closed (won/failed): untrack it so the NEXT auction —
			// even on the same space — starts from an empty feed (REV-4).
			auction.endAuction();
			return;
		}
		shown = view;
		auction.beginAuction(view.spaceIndex);
		const key = `${view.cursorId}:${view.currentBid}`;
		if (key !== bidKey) {
			bidKey = key;
			customBid = null;
		}
	});

	// The auction store outlives this dialog (module singleton): untracking on
	// destroy guarantees a fresh match never inherits a previous match's feed.
	onDestroy(() => auction.endAuction());

	const open = $derived(game.auction !== null);
	/** The next quick-increment bid: the engine's opening floor, then one increment per raise. */
	const quickBid = $derived(
		shown
			? shown.currentBid === 0
				? shown.openingBid
				: shown.currentBid + AUCTION_INCREMENT
			: 0,
	);
	const bidAmount = $derived(customBid ?? quickBid);
	const canBid = $derived(
		shown !== null && !shown.cursorIsAi && bidAmount >= quickBid && bidAmount <= shown.cursorCredits,
	);

	function bump(): void {
		customBid = bidAmount + AUCTION_INCREMENT;
	}

	function submitBid(): void {
		if (!canBid) return;
		auction.bid(bidAmount);
		customBid = null;
	}
</script>

{#if shown}
	<ActionDialog
		open={open}
		title="Orbital Auction"
		description={`${shown.spaceName} changed hands without a buyer — the ring is open. List price ${shown.price} cr.`}
		testId="auction-dialog"
	>
		<div class="dialog-body auction-body">
			<div class="dialog-facts">
				<div class="dialog-fact">
					<span class="dialog-fact-label">Standing bid</span>
					<span class="dialog-fact-value tabular-nums">
						{shown.currentBid === 0 ? `opening ${shown.openingBid} cr` : `${shown.currentBid} cr`}
					</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">High bidder</span>
					<span class="dialog-fact-value">{shown.highBidderName ?? "—"}</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">To act</span>
					<span class="dialog-fact-value">
						{shown.cursorName}{shown.cursorIsAi ? " (AI Pilot)" : ""}
					</span>
				</div>
			</div>

			<ul class="auction-bidders" aria-label="Bidders">
				{#each shown.bidders as bidder (bidder.id)}
					<li
						class="auction-bidder"
						class:auction-bidder--out={bidder.dropped}
						class:auction-bidder--cursor={bidder.id === shown.cursorId && !bidder.dropped}
					>
						<span class="auction-bidder-name">{bidder.name}</span>
						<span class="auction-bidder-credits tabular-nums">
							{bidder.dropped ? "OUT" : `${bidder.credits} cr`}
						</span>
					</li>
				{/each}
			</ul>

			{#if auction.history.length > 0}
				<ul class="auction-feed" aria-label="Bid history" data-testid="auction-feed">
					{#each auction.history.slice(-4) as entry (entry)}
						<li class="auction-feed-line">
							{game.state?.players.find((p) => p.id === entry.playerId)?.name ??
								entry.playerId}
							bids {entry.amount} cr
						</li>
					{/each}
				</ul>
			{/if}

			{#if shown.cursorIsAi}
				<p class="dialog-hint auction-waiting" data-testid="auction-ai-waiting">
					<Gavel class="auction-gavel" aria-hidden="true" />
					{shown.cursorName} (AI Pilot) is weighing the bid…
				</p>
			{:else}
				<div class="auction-controls">
					<label class="auction-amount-label" for="auction-amount">Your bid</label>
					<div class="auction-amount-row">
						<input
							id="auction-amount"
							class="auction-amount"
							type="number"
							data-testid="auction-amount"
							min={quickBid}
							max={shown.cursorCredits}
							step="1"
							value={bidAmount}
							oninput={(e) => {
								customBid = Number(e.currentTarget.value);
							}}
						/>
						<Button
							class="auction-bump"
							variant="outline"
							data-testid="auction-bump"
							onclick={bump}
						>
							+{AUCTION_INCREMENT}
						</Button>
					</div>
					<div class="dialog-actions-row">
						<Button
							class="dialog-btn dialog-btn--grow"
							data-testid="auction-bid"
							disabled={!canBid}
							onclick={submitBid}
						>
							Bid · {bidAmount} cr
						</Button>
						<Button
							class="dialog-btn dialog-btn--grow"
							variant="outline"
							data-testid="auction-drop"
							onclick={() => auction.drop()}
						>
							Drop Out
						</Button>
					</div>
				</div>
				<p class="dialog-hint">
					<span class="hint-fine">Bids must beat the standing bid and stay within your credits</span>
					<span class="hint-coarse">Drop Out and the world may stay unclaimed</span>
				</p>
			{/if}
		</div>
	</ActionDialog>
{/if}