<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { getSpace } from '$lib/engine/board';
	import type { AuctionResolution, GameState } from '$lib/engine/types';
	import type { ActionRequest } from './action-types';

	let {
		game,
		resolution,
		playerName,
		onAction,
		actionsLocked = false,
		viewerId,
	}: {
		game: GameState;
		resolution: AuctionResolution;
		playerName: (id: number) => string;
		onAction: (request: ActionRequest) => void;
		actionsLocked?: boolean;
		viewerId: number;
	} = $props();
	let minimum = $derived(resolution.currentBid + resolution.increment);
	let customBid = $state(0);
	let bidder = $derived(game.players.find((player) => player.id === resolution.currentBidderId));
	let space = $derived(getSpace(resolution.space));
	let customValid = $derived(
		Number.isSafeInteger(customBid) && customBid >= minimum && customBid <= (bidder?.credits ?? 0),
	);
	let canAct = $derived(viewerId === resolution.currentBidderId && !actionsLocked);
</script>

<div class="auction-panel" data-auction-panel data-current-bidder={resolution.currentBidderId} data-current-bid={resolution.currentBid} data-viewer={viewerId}>
	<div class="sector-dossier" style={`--sector: ${space.accent};`}>
		<div><span>SECTOR {String(space.index).padStart(2, '0')} · AUCTION</span><strong>{space.name}</strong></div>
		<div class="price-readout"><strong>{resolution.currentBid}</strong><span>CR HIGH BID</span></div>
	</div>
	<div class="telemetry-grid">
		<span>NEXT BID <b>{minimum} CR</b></span>
		<span>{playerName(resolution.currentBidderId)} RESERVE <b>{bidder?.credits.toLocaleString() ?? 0} CR</b></span>
	</div>
	<p class="dialog-note">{resolution.reason === 'unaffordable' ? `${playerName(resolution.originPlayerId)} could not afford this sector; the auction has started.` : `${playerName(resolution.originPlayerId)} passed; the auction has started.`} The passer is excluded. Bid at least the increment or drop out; dropped pilots cannot re-enter.</p>
	<div class="bidder-list" aria-label="Auction bidders">
		{#each resolution.bidders as id (id)}
			<div class:current={id === resolution.currentBidderId}>
				<span>{playerName(id)}{id === resolution.highBidderId ? ' · LEADER' : ''}</span>
				<strong>{id === resolution.highBidderId ? `${resolution.currentBid} CR` : 'ACTIVE'}</strong>
			</div>
		{/each}
		{#each resolution.droppedPlayerIds as id (id)}
			<div class="dropped"><span>{playerName(id)}</span><strong>DROPPED</strong></div>
		{/each}
	</div>
	<div class="custom-bid">
		<label for="auction-custom-bid">CUSTOM BID · MIN {minimum} CR</label>
		<input id="auction-custom-bid" type="number" min={minimum} max={bidder?.credits ?? 0} step="1" bind:value={customBid} disabled={!canAct} />
	</div>
	<div class="dialog-actions">
		<Button variant="outline" disabled={!canAct} onclick={() => onAction({ type: 'auction-drop' })}>DROP OUT</Button>
		<Button variant="outline" disabled={!canAct || bidder === undefined || minimum > bidder.credits} onclick={() => onAction({ type: 'auction-bid', amount: minimum })}>QUICK BID · {minimum} CR</Button>
		<Button disabled={!canAct || !customValid} onclick={() => onAction({ type: 'auction-bid', amount: customBid })}>PLACE CUSTOM BID</Button>
	</div>
</div>

<style>
	.auction-panel { display: flex; flex-direction: column; gap: 12px; }
	.sector-dossier { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 13px; border: 1px solid color-mix(in srgb, var(--sector) 55%, var(--border)); border-left: 3px solid var(--sector); background: rgb(6 10 19 / 55%); }
	.sector-dossier div { display: flex; flex-direction: column; gap: 4px; }
	.sector-dossier span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.sector-dossier strong { font-size: 19px; }
	.sector-dossier .price-readout { align-items: flex-end; text-align: right; }
	.price-readout strong { color: var(--signal-amber); font-family: var(--font-mono); font-size: 22px; }
	.telemetry-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.telemetry-grid span { display: flex; flex-direction: column; gap: 4px; padding: 8px; border: 1px solid var(--border); color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	.telemetry-grid b { color: var(--foreground); font-size: 13px; font-variant-numeric: tabular-nums; }
	.dialog-note { margin: 0; color: var(--muted-foreground); font-size: 12px; line-height: 1.45; }
	.bidder-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
	.bidder-list > div { display: flex; justify-content: space-between; gap: 6px; padding: 8px; border: 1px solid var(--border); color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	.bidder-list > div.current { border-color: var(--signal-amber); color: var(--foreground); }
	.bidder-list > div.dropped { opacity: .55; }
	.bidder-list strong { font-size: 8px; }
	.custom-bid { display: flex; flex-direction: column; gap: 6px; }
	.custom-bid label { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.custom-bid input { min-height: 44px; padding: 0 10px; border: 1px solid var(--border-strong); border-radius: 4px; background: var(--background); color: var(--foreground); font: 14px var(--font-mono); }
	.dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
	.dialog-actions :global(button) { min-height: 44px; padding: 0 12px; font-size: 10px; }
	@media (max-width: 639px) {
		.sector-dossier { padding: 10px; }
		.sector-dossier strong { font-size: 16px; }
		.bidder-list { grid-template-columns: 1fr; }
		.dialog-actions { display: grid; grid-template-columns: 1fr; }
		.dialog-actions :global(button) { width: 100%; }
	}
</style>
