<script lang="ts">
	/**
	 * M7 Orbital Auction dialog (docs/8-milestone-trading-auctions.md §1):
	 * the live bid ladder over an unclaimed sector. Human cursor seats get
	 * custom + quick-increment bids and the drop-out exit; the final seat
	 * standing gets the claim/drop decision; AI cursor seats render as a
	 * spectator readout while the controller commits. Escape is blocked —
	 * the auction must resolve before play resumes.
	 */
	import { auctionBidCap, auctionMinNextBid, auctionOpeningBid } from "$lib/engine/auction";
	import { getSpace } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "../ui/button";
	import DialogFrame from "./DialogFrame.svelte";

	const game = $derived(gameStore.game);
	const auction = $derived(game?.auction ?? null);
	const open = $derived(game?.phase === "awaitingAuction" && auction !== null);
	const cursor = $derived(gameStore.auctionCursor);
	const tile = $derived(auction?.tile ?? -1);
	const space = $derived(tile >= 0 ? getSpace(tile) : null);
	const price = $derived(space !== null && "price" in space ? space.price : 0);
	const isFinalSeat = $derived(auction !== null && auction.order.length === 1);
	const aiDeciding = $derived(cursor?.controller === "ai");

	/** The cursor seat's bid field: a writable derived that re-anchors to the
	 *  minimum raise whenever the ladder moves — typed overrides are transient
	 *  and reset on the next bid/drop/seat change (no $effect malpractice). */
	const minimum = $derived(auction !== null ? auctionMinNextBid(auction) : 0);
	let bidInput = $derived(minimum);

	const cap = $derived(cursor !== null && game !== null ? auctionBidCap(game, cursor.id) : 0);
	const claimPrice = $derived(
		auction !== null ? Math.max(auction.currentBid, auctionOpeningBid(price)) : 0,
	);
	const bidValid = $derived(
		Number.isInteger(bidInput) && bidInput >= minimum && bidInput <= cap,
	);

	function nudge(delta: number): void {
		bidInput = Math.min(cap, Math.max(minimum, bidInput + delta));
	}

	/** Roster rows: every solvent seat — in the ladder or dropped out. */
	const roster = $derived.by(() => {
		if (auction === null || game === null) return [];
		return game.players
			.filter((p) => !p.bankrupt)
			.map((player) => {
				const index = auction.order.indexOf(player.id);
				return {
					id: player.id,
					name: player.name,
					livery: player.livery,
					credits: player.credits,
					high: auction.highBidderId === player.id,
					turn: index >= 0 && index === auction.cursor,
					out: index < 0,
				};
			});
	});
</script>

{#if open && auction !== null && space !== null && cursor !== null}
	<DialogFrame
		{open}
		kicker="ORBITAL AUCTION · UNCHARTERED SECTOR"
		title={space.name.toUpperCase()}
		accent="var(--signal-amber)"
		escapeAction={null}
		aiDeciding={aiDeciding}
	>
		<p class="auction-note" data-dialog="auction">
			{#if isFinalSeat}
				You are the final seat standing — claim {space.name} at the standing bid,
				or drop and leave the sector unclaimed.
			{:else}
				Rapid-fire ladder over {space.name}. Raise the standing bid or drop out;
				the last seat standing pays and claims the sector.
			{/if}
		</p>

		<dl class="stat-grid" aria-label="Auction terms">
			<div class="stat"><dt>LIST PRICE</dt><dd data-auction-price={price}>{price} CR</dd></div>
			<div class="stat">
				<dt>STANDING BID</dt>
				<dd data-auction-bid={auction.currentBid}>
					{auction.currentBid > 0 ? `${auction.currentBid} CR` : "OPENING PENDING"}
				</dd>
			</div>
			{#if cursor.credits <= 0 || cap < minimum}
				<div class="stat stat-wide">
					<dt>HARD CAP · {cursor.name.toUpperCase()}</dt>
					<dd data-auction-cap={cap}>{cap} CR — CANNOT RAISE</dd>
				</div>
			{:else}
				<div class="stat"><dt>HARD CAP</dt><dd data-auction-cap={cap}>{cap} CR</dd></div>
			{/if}
		</dl>

		<ul class="roster" aria-label="Bidders">
			{#each roster as seat (seat.id)}
				<li
					class="roster-row"
					class:roster-turn={seat.turn}
					class:roster-high={seat.high}
					class:roster-out={seat.out}
					style="--livery: {seat.livery}"
					data-roster-seat={seat.id}
				>
					<span class="roster-name">{seat.name}</span>
					<!-- QA-10: labelled so the balance can never be misread as the
					     standing bid in the same visual band. -->
					<span class="roster-credits">BAL {seat.credits} CR</span>
					<span class="roster-state">
						{#if seat.out}
							OUT OF LADDER
						{:else if seat.high && seat.turn}
							HIGH BIDDER · ON THE CLOCK
						{:else if seat.high}
							HIGH BIDDER
						{:else if seat.turn}
							ON THE CLOCK
						{:else}
							WAITING
						{/if}
					</span>
				</li>
			{/each}
		</ul>

		{#if aiDeciding}
			<p class="auction-note" role="status" data-auction-ai-turn="1">
				{cursor.name} weighs the ladder — the AI pilot commits within the pacing
				budget.
			</p>
		{:else}
			{#if isFinalSeat}
				<div class="dialog-actions">
					<Button
						class="dialog-claim"
						data-action="claim"
						onclick={() => gameStore.claimAuction()}
					>
						CLAIM — {claimPrice} CR
					</Button>
					<Button
						class="dialog-drop"
						variant="secondary"
						data-action="drop-out"
						onclick={() => gameStore.auctionDrop()}
					>
						DROP OUT — LEAVE UNCLAIMED
					</Button>
				</div>
			{:else}
				<div class="bid-row">
					<label class="bid-label" for="auction-bid">BID (CR)</label>
					<div class="bid-controls">
						<Button
							class="bid-step"
							variant="secondary"
							aria-label="Lower bid"
							onclick={() => nudge(-10)}
						>
							−
						</Button>
						<input
							id="auction-bid"
							type="number"
							class="bid-input"
							data-auction-input="1"
							min={minimum}
							max={cap}
							step="10"
							bind:value={bidInput}
						/>
						<Button
							class="bid-step"
							variant="secondary"
							aria-label="Raise bid"
							onclick={() => nudge(10)}
						>
							+
						</Button>
					</div>
				</div>
				<div class="quick-row" aria-label="Quick bids">
					<Button class="quick" variant="secondary" data-action="bid-min" onclick={() => (bidInput = minimum)}>
						MIN {minimum}
					</Button>
					<Button class="quick" variant="secondary" data-action="bid-mid" onclick={() => (bidInput = Math.min(cap, minimum + 30))}>
						+30
					</Button>
					<Button class="quick" variant="secondary" data-action="bid-cap" onclick={() => (bidInput = cap)}>
						CAP {cap}
					</Button>
				</div>
				<div class="dialog-actions">
					<Button
						class="dialog-bid"
						data-action="bid"
						disabled={!bidValid}
						onclick={() => gameStore.bid(bidInput)}
					>
						BID — {bidInput} CR
					</Button>
					<Button
						class="dialog-drop"
						variant="secondary"
						data-action="drop-out"
						onclick={() => gameStore.auctionDrop()}
					>
						DROP OUT
					</Button>
				</div>
			{/if}
		{/if}
	</DialogFrame>
{/if}

<style>
	.auction-note {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 1.5;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 6px;
		margin: 0;
	}

	/* QA-10: phone-width frames fit the three terms on one row instead of a
	   2+1 wrap that leaves an empty cell beside HARD CAP. */
	@media (max-width: 480px) {
		.stat-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	.stat {
		display: grid;
		gap: 2px;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	.stat-wide {
		grid-column: 1 / -1;
	}

	.stat dt {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.stat dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		color: var(--signal-amber);
		font-variant-numeric: tabular-nums;
	}

	.roster {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.roster-row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
		font-family: var(--font-mono);
		font-size: 11px;
	}

	.roster-turn {
		border-color: var(--signal-amber);
		background: var(--surface-elevated);
	}

	.roster-high .roster-name {
		color: var(--signal-mint);
	}

	.roster-out .roster-name {
		color: var(--micro-foreground);
		text-decoration: line-through;
	}

	.roster-name {
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--livery);
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.roster-credits {
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
	}

	.roster-state {
		margin-left: auto;
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		text-align: right;
	}

	.bid-row {
		display: grid;
		gap: 4px;
	}

	.bid-label {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.bid-controls {
		display: flex;
		gap: 6px;
		align-items: stretch;
	}

	/* Classes passed to the Button child land on its root at runtime —
	   :global() keeps the scoped-style analyzer happy (CommandDeck pattern). */
	:global(.bid-step) {
		flex: 0 0 44px;
		font-size: 16px;
	}

	.bid-input {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 44px;
		padding: 0 10px;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface-elevated);
		color: var(--foreground);
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		/* QA-9: the bespoke −/+ steppers are the only spinners — suppress the
		   native ones (type="number" semantics stay for a11y/validation). */
		-moz-appearance: textfield;
		appearance: textfield;
	}

	.bid-input:focus-visible {
		outline: 2px solid var(--signal-amber);
		outline-offset: 1px;
	}

	/* Chromium keeps the spinner pseudo-elements even with appearance:textfield. */
	.bid-input::-webkit-inner-spin-button,
	.bid-input::-webkit-outer-spin-button {
		-webkit-appearance: none;
		margin: 0;
	}

	.quick-row {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}

	:global(.quick) {
		flex: 1 1 90px;
		font-size: 11px;
		letter-spacing: 0.1em;
		border-color: var(--signal-amber);
		color: var(--signal-amber);
	}

	.dialog-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	:global(.dialog-bid) {
		flex: 1 1 180px;
		background: var(--signal-amber);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(255, 184, 77, 0.3),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	:global(.dialog-claim) {
		flex: 1 1 180px;
		background: var(--signal-mint);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(79, 227, 165, 0.3),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	:global(.dialog-drop) {
		flex: 1 1 140px;
		color: var(--muted-foreground);
	}
</style>
