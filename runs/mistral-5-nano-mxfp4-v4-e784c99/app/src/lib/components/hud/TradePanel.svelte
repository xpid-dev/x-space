<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import type { GameState, TradeResolution } from '$lib/engine/types';
	import type { ActionRequest } from './action-types';
	import { tradeAssetDetail, tradeAssetLabel } from './trade-utils';

	let {
		game,
		resolution,
		playerName,
		onAction,
		actionsLocked = false,
		viewerId,
	}: {
		game: GameState;
		resolution: TradeResolution;
		playerName: (id: number) => string;
		onAction: (request: ActionRequest) => void;
		actionsLocked?: boolean;
		viewerId: number;
	} = $props();
	let viewerIsRecipient = $derived(viewerId === resolution.recipientId);
	let receivedAssets = $derived(viewerIsRecipient ? resolution.give : resolution.receive);
	let givenAssets = $derived(viewerIsRecipient ? resolution.receive : resolution.give);
	let counterpartyId = $derived(viewerIsRecipient ? resolution.proposerId : resolution.recipientId);
	let canDecide = $derived(viewerIsRecipient && !actionsLocked);
</script>

<div class="trade-panel" data-trade-panel data-proposer={resolution.proposerId} data-recipient={resolution.recipientId} data-viewer={viewerId}>
	<div class="trade-parties">
		<div><span>PROPOSER</span><strong>{playerName(resolution.proposerId)}</strong></div>
		<span class="trade-arrow" aria-hidden="true">⇄</span>
		<div><span>{viewerIsRecipient ? 'RECIPIENT · YOUR DECISION' : 'RECIPIENT'}</span><strong>{playerName(resolution.recipientId)}</strong></div>
	</div>
	<div class="trade-columns">
		<section>
			<h3>YOU RECEIVE</h3>
			<p>{playerName(counterpartyId)} gives</p>
			{#each receivedAssets as asset, index (`${asset.kind}-${index}`)}
				<div class="trade-asset" data-trade-asset={asset.kind}>
					<strong>{tradeAssetLabel(asset)}</strong><span>{tradeAssetDetail(asset, game)}</span>
				</div>
			{/each}
		</section>
		<section>
			<h3>YOU GIVE</h3>
			<p>{playerName(viewerId)} gives</p>
			{#each givenAssets as asset, index (`${asset.kind}-${index}`)}
				<div class="trade-asset" data-trade-asset={asset.kind}>
					<strong>{tradeAssetLabel(asset)}</strong><span>{tradeAssetDetail(asset, game)}</span>
				</div>
			{/each}
		</section>
	</div>
	<p class="dialog-note">Accept transfers every listed asset and credit atomically. Pair rent, Galaxy tiers, Starbase eligibility, and net worth update from the new holdings. Decline leaves the mission unchanged.</p>
	<div class="dialog-actions">
		<Button variant="outline" disabled={!canDecide} onclick={() => onAction({ type: 'trade-decline' })}>DECLINE</Button>
		<Button disabled={!canDecide} onclick={() => onAction({ type: 'trade-accept' })}>ACCEPT TRADE</Button>
	</div>
</div>

<style>
	.trade-panel { display: flex; flex-direction: column; gap: 14px; }
	.trade-parties { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; padding: 12px; border: 1px solid var(--border-strong); background: rgb(6 10 19 / 55%); }
	.trade-parties > div { display: flex; flex-direction: column; gap: 4px; }
	.trade-parties > div:last-child { text-align: right; }
	.trade-parties span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	.trade-parties strong { font-size: 15px; }
	.trade-parties .trade-arrow { color: var(--signal-ion); font-size: 22px; }
	.trade-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	.trade-columns section { min-width: 0; padding: 10px; border: 1px solid var(--border); }
	.trade-columns h3 { margin: 0; color: var(--signal-ion); font-family: var(--font-mono); font-size: 10px; letter-spacing: .12em; }
	.trade-columns p { margin: 4px 0 10px; color: var(--muted-foreground); font-size: 11px; }
	.trade-asset { display: flex; flex-direction: column; gap: 3px; padding: 8px 0; border-top: 1px solid var(--border); }
	.trade-asset strong { font-size: 13px; }
	.trade-asset span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; }
	.dialog-note { margin: 0; color: var(--muted-foreground); font-size: 12px; line-height: 1.45; }
	.dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
	.dialog-actions :global(button) { min-height: 44px; padding: 0 14px; font-size: 11px; }
	@media (max-width: 639px) {
		.trade-columns { grid-template-columns: 1fr; }
		.trade-parties { grid-template-columns: 1fr; text-align: left; }
		.trade-parties > div:last-child { text-align: left; }
		.trade-parties .trade-arrow { display: none; }
		.dialog-actions { display: grid; grid-template-columns: 1fr; }
		.dialog-actions :global(button) { width: 100%; }
	}
</style>
