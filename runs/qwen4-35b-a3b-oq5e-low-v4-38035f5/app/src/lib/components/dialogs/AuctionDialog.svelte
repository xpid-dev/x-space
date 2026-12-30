<script lang="ts">
	/**
	 * Orbital Auction dialog (docs/8 §1) — opens when an unclaimed Planet/Galaxy goes
	 * to auction (pass on a claim, or an unaffordable landing) AND the acting bidder is
	 * a human commander. AI bidders are driven silently by the AiController; the dialog
	 * yields the gavel to them. Mandatory decision: Escape / outside-click never dismiss.
	 * Same 3D depth-settle motion language as the other dialogs (`.od-dialog`).
	 */
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import { minNextBid } from '$lib/engine/auction';
	import { spaceAt } from '$lib/engine/board';
	import { isPurchasable } from '$lib/engine/economy';
	import { game } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';

	let open = $state(false);

	// Open only for a human gavel: an AI acting bidder means the controller is mid-loop
	// and any human input would fight its beats.
	$effect(() => {
		const state = game.state;
		const auction = state?.auction ?? null;
		open =
			state !== null &&
			state.winnerId === null &&
			auction !== null &&
			!game.ai.aiActive &&
			game.aiSeatConfigs[auction.toActId]?.controller !== 'ai';
	});

	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);
	const auction = $derived(match?.auction ?? null);
	// Auctions only ever run on purchasable sectors — narrow so LIST renders safely.
	const space = $derived.by(() => {
		const current = auction ? spaceAt(auction.spaceIndex) : null;
		return current !== null && isPurchasable(current) ? current : null;
	});
	const actor = $derived(auction ? (match?.players[auction.toActId] ?? null) : null);
	const highBidder = $derived(
		auction?.highBidderId != null ? (match?.players[auction.highBidderId] ?? null) : null,
	);
	const nextBid = $derived(auction ? minNextBid(auction) : 0);
	const canQuickBid = $derived(actor !== null && actor.credits >= nextBid);

	// Custom bid entry (whole CR, ≥ minimum next bid, within credits).
	let custom = $state('');
	const customAmount = $derived(Number.parseInt(custom, 10));
	const customValid = $derived(
		actor !== null &&
			Number.isInteger(customAmount) &&
			customAmount >= nextBid &&
			customAmount <= actor.credits,
	);

	function preventDismiss(event: Event): void {
		event.preventDefault();
	}

	function quickBid(): void {
		if (canQuickBid) {
			game.m7.auctionBid(nextBid);
			custom = '';
		}
	}

	function customBid(): void {
		if (customValid) {
			game.m7.auctionBid(customAmount);
			custom = '';
		}
	}
</script>

<Dialog bind:open>
	{#if match && auction && space && actor}
		<DialogContent
			class="od-dialog w-[min(92vw,440px)] gap-3 p-[clamp(14px,3vw,22px)]"
			showClose={false}
			onEscapeKeydown={preventDismiss}
			onInteractOutside={preventDismiss}
			data-testid="auction-dialog"
		>
			<header class="dlg-head">
				<span class="dlg-kind">ORBITAL AUCTION</span>
				<h2 class="dlg-title" data-testid="dialog-space">{space.name}</h2>
				<span class="dlg-accent" style:--accent={space.ribbonVar}></span>
			</header>
			<p class="dlg-copy">
				{space.kind === 'galaxy'
					? 'An uncharted warp gate — the fleet opens bidding at 10% of list.'
					: 'This sector flies no colors — the fleet opens bidding at 10% of list.'}
			</p>

			<div class="dlg-stats font-mono">
				<span class="stat"><span class="stat-label">LIST</span>{space.price} CR</span>
				<span class="stat" data-testid="auction-current-bid">
					<span class="stat-label">CURRENT</span>
					{auction.currentBid > 0 ? `${auction.currentBid} CR` : 'NO BIDS'}
				</span>
				<span class="stat"><span class="stat-label">YOUR CREDITS</span>{actor.credits} CR</span>
			</div>

			<ul class="bidders" aria-label="Bidders in the running" data-testid="auction-bidders">
				{#each auction.activeBidders as bidderId (bidderId)}
					{@const bidder = match.players[bidderId]}
					<li
						class={cn(
							'bidder',
							bidderId === auction.toActId && 'bidder-acting',
							bidderId === auction.highBidderId && 'bidder-high',
						)}
						style:--livery={bidder?.livery}
					>
						<span class="bidder-name">{bidder?.name ?? `SEAT ${bidderId}`}</span>
						{#if bidderId === auction.highBidderId}
							<Badge class="bidder-tag" variant="secondary">HIGH BID</Badge>
						{/if}
						{#if bidderId === auction.toActId}
							<Badge class="bidder-tag" variant="outline">ON THE GAVEL</Badge>
						{/if}
					</li>
				{/each}
			</ul>

			{#if highBidder !== null}
				<p class="dlg-copy dlg-muted" data-testid="auction-high-bidder">
					{highBidder.name} stands high at {auction.currentBid} CR — {actor.name}, raise or drop.
				</p>
			{/if}

			<div class="custom-row">
				<label class="custom-label font-mono" for="auction-custom-input">CUSTOM BID</label>
				<input
					id="auction-custom-input"
					class="custom-input font-mono"
					type="number"
					inputmode="numeric"
					min={nextBid}
					max={actor.credits}
					placeholder={`${nextBid}`}
					bind:value={custom}
					data-testid="auction-custom-input"
				/>
				<span class="custom-unit">CR</span>
			</div>

			<footer class="dlg-actions">
				<Button
					variant="destructive"
					class="min-h-11 flex-1 tracking-[0.1em]"
					data-testid="auction-drop"
					onclick={() => game.m7.auctionDrop()}
				>
					DROP OUT
				</Button>
				<Button
					variant="outline"
					class="min-h-11 flex-1 tracking-[0.1em]"
					disabled={!customValid}
					data-testid="auction-custom-bid"
					onclick={customBid}
				>
					BID {customValid ? customAmount : '—'}
				</Button>
				<Button
					class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_16px_rgba(75,225,255,0.35)]"
					disabled={!canQuickBid}
					data-testid="auction-bid"
					onclick={quickBid}
				>
					BID · {nextBid} CR
				</Button>
			</footer>
		</DialogContent>
	{/if}
</Dialog>

<style>
	.dlg-head {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-right: 18px;
	}

	.dlg-kind {
		font-family: var(--font-mono);
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.3em;
		color: var(--signal-amber);
	}

	.dlg-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(17px, 4.4vw, 24px);
		letter-spacing: 0.05em;
		color: var(--foreground);
		line-height: 1.1;
	}

	.dlg-accent {
		display: block;
		height: 2px;
		margin-top: 6px;
		background: linear-gradient(90deg, var(--accent, var(--signal-ion)), transparent 85%);
	}

	.dlg-copy {
		margin: 0;
		font-size: clamp(11px, 2.8vw, 13px);
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.dlg-muted {
		color: var(--micro-foreground);
		font-style: italic;
	}

	.dlg-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.stat {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.7);
		font-size: clamp(10px, 2.5vw, 12px);
		font-weight: 600;
		color: var(--foreground);
	}

	.stat-label {
		font-size: 0.82em;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.bidders {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.bidder {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.55);
		font-size: clamp(10px, 2.5vw, 12px);
		color: var(--muted-foreground);
	}

	.bidder-acting {
		border-color: color-mix(in srgb, var(--signal-ion) 60%, var(--border));
		color: var(--foreground);
	}

	.bidder-high {
		border-color: color-mix(in srgb, var(--signal-mint) 55%, var(--border));
	}

	.bidder-tag {
		flex: none;
		padding: 0 4px;
		font-size: 8px;
		letter-spacing: 0.1em;
	}

	.custom-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.custom-label {
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.custom-input {
		width: 96px;
		min-height: 44px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.7);
		color: var(--foreground);
		font-size: clamp(12px, 2.8vw, 14px);
	}

	.custom-input:focus-visible {
		outline: 2px solid var(--signal-ion);
		outline-offset: 1px;
	}

	.custom-unit {
		font-family: var(--font-mono);
		font-size: clamp(10px, 2.5vw, 12px);
		color: var(--micro-foreground);
	}

	.dlg-actions {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}
</style>