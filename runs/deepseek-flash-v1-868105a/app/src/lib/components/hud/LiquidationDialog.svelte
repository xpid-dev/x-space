<script lang="ts">
	import { AlertTriangle, Banknote, Building2, Coins, HandCoins, Hammer, TriangleAlert } from '@lucide/svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Content as DialogContent,
		Description as DialogDescription,
		Footer as DialogFooter,
		Header as DialogHeader,
		Root as DialogRoot,
		Title as DialogTitle
	} from '$lib/components/ui/dialog';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { getGroupLabel, getSpace } from '$lib/engine/board';
	import {
		getLiquidationCapacity,
		getMortgageValue,
		getOwnedSpaceIndices,
		getUpgradeLabel,
		getUpgradeSellValue,
		type PurchasableSpace
	} from '$lib/engine/economy';
	import type { GameState } from '$lib/engine/types';

	let {
		state,
		onSellUpgrade,
		onMortgage,
		onBankruptcy
	}: {
		state: GameState;
		onSellUpgrade: (spaceIndex: number) => void;
		onMortgage: (spaceIndex: number) => void;
		onBankruptcy: () => void;
	} = $props();

	let debt = $derived(state.pendingDebt);
	let debtor = $derived(debt ? (state.players[debt.debtorId] ?? null) : null);
	let creditor = $derived(
		debt && debt.creditorId !== null ? (state.players[debt.creditorId] ?? null) : null
	);
	let capacity = $derived(debt ? getLiquidationCapacity(state, debt.debtorId) : 0);
	let assets = $derived(
		debt
			? getOwnedSpaceIndices(state, debt.debtorId).map((index) => ({
					index,
					space: getSpace(index),
					ownership: state.ownership[index]
				}))
			: []
	);
	let stillShort = $derived(debt ? Math.max(debt.amount - (debtor?.credits ?? 0), 0) : 0);
</script>

<DialogRoot open={true}>
	<DialogContent
		class="sector-dialog liquidation-dialog"
		showClose={false}
		data-testid="liquidation-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		{#if debt && debtor}
			<DialogHeader class="sector-dialog-header">
				<div class="dialog-kicker kicker-danger">
					<AlertTriangle size={13} strokeWidth={2.4} aria-hidden="true" />
					Liquidation required
				</div>
				<DialogTitle class="dialog-title">Debt of {debt.amount} CR</DialogTitle>
				<DialogDescription class="dialog-description">
					{debtor.name} owes {creditor ? creditor.name : 'Mission Control'} for {debt.reason}.
					Sell upgrades or mortgage sectors to cover the balance.
				</DialogDescription>
			</DialogHeader>

			<div class="debt-banner">
				<div class="debt-cell">
					<span class="stat-label">Bankroll</span>
					<span class="stat-value" data-testid="liquidation-credits">{debtor.credits} CR</span>
				</div>
				<div class="debt-cell">
					<span class="stat-label">Still short</span>
					<span class="stat-value stat-value-danger" data-testid="liquidation-shortfall">
						{stillShort} CR
					</span>
				</div>
				<div class="debt-cell">
					<span class="stat-label">Raisable</span>
					<span class="stat-value stat-value-safe">{capacity} CR</span>
				</div>
			</div>

			{#if capacity < stillShort}
				<p class="debt-warning">
					<TriangleAlert size={14} strokeWidth={2} aria-hidden="true" />
					Even selling everything will not cover this debt. Bankruptcy is the only route.
				</p>
			{/if}

			<div class="asset-head">
				<span>Assets</span>
				<Badge variant="outline" class="dialog-badge">{assets.length} sectors</Badge>
			</div>

			<ScrollArea class="asset-scroll">
				<ul class="asset-list">
					{#each assets as asset (asset.index)}
						{@const propertySpace = asset.space.kind === 'property' ? asset.space : null}
						{@const upgrades = asset.ownership?.upgrades ?? 0}
						<li class="asset" data-testid={`asset-${asset.index}`}>
							<div class="asset-copy">
								<span class="asset-name">{asset.space.name}</span>
								<span class="asset-meta">
									{#if asset.space.kind === 'property'}
										{getGroupLabel(asset.space.group)} · {getUpgradeLabel(upgrades)}
									{:else if asset.space.kind === 'galaxy'}
										Warp Gate
									{/if}
									{#if asset.ownership?.mortgaged}
										· Mortgaged
									{/if}
								</span>
							</div>
							<div class="asset-actions">
								{#if propertySpace && upgrades > 0}
									<Button
										size="sm"
										variant="secondary"
										class="asset-button"
										onclick={() => onSellUpgrade(asset.index)}
										data-testid={`sell-upgrade-${asset.index}`}
									>
										<Hammer size={12} strokeWidth={2.2} aria-hidden="true" />
										+{getUpgradeSellValue(propertySpace)}
									</Button>
								{/if}
								{#if !asset.ownership?.mortgaged}
									<Button
										size="sm"
										variant="outline"
										class="asset-button"
										onclick={() => onMortgage(asset.index)}
										data-testid={`mortgage-${asset.index}`}
									>
										<Banknote size={12} strokeWidth={2.2} aria-hidden="true" />
										+{getMortgageValue(asset.space as PurchasableSpace)}
									</Button>
								{:else}
									<span class="asset-locked">Seized</span>
								{/if}
							</div>
						</li>
					{:else}
						<li class="asset-empty">
							<Building2 size={16} strokeWidth={1.8} aria-hidden="true" />
							No sectors remain to liquidate.
						</li>
					{/each}
				</ul>
			</ScrollArea>

			<p class="debt-rule">
				<HandCoins size={13} strokeWidth={2} aria-hidden="true" />
				Upgrades sell for 50% of build cost. Mortgaged sectors collect no rent.
			</p>

			<DialogFooter class="sector-actions">
				<Button
					variant="destructive"
					class="bankruptcy-button"
					onclick={onBankruptcy}
					data-testid="declare-bankruptcy-button"
				>
					<Coins size={15} strokeWidth={2} aria-hidden="true" />
					Declare Bankruptcy
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</DialogRoot>

<style>
	:global(.sector-dialog) {
		display: flex;
		width: min(92vw, 27rem);
		max-height: min(88dvh, 40rem);
		flex-direction: column;
		gap: 0.85rem;
		overflow: auto;
		border: 1px solid rgb(56 189 248 / 0.26);
		border-radius: 1.1rem;
		background:
			radial-gradient(ellipse at 15% 0%, rgb(34 211 238 / 0.14), transparent 46%),
			linear-gradient(160deg, #0b1628, #060b16 72%);
		padding: 1.15rem 1.25rem 1.1rem;
		color: #e2e8f0;
		box-shadow:
			0 34px 90px -22px rgb(0 0 0 / 0.92),
			inset 0 1px 0 rgb(255 255 255 / 0.07);
	}

	:global(.liquidation-dialog) {
		border-color: rgb(248 113 113 / 0.34);
		background:
			radial-gradient(ellipse at 15% 0%, rgb(248 113 113 / 0.14), transparent 46%),
			linear-gradient(160deg, #1a0f18, #060b16 72%);
	}

	:global(.sector-dialog-header) {
		gap: 0.35rem;
		text-align: left;
	}

	.dialog-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: #67e8f9;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		text-transform: uppercase;
	}

	.kicker-danger {
		color: #fca5a5;
	}

	:global(.dialog-badge) {
		margin-left: auto;
		border-color: rgb(148 163 184 / 0.24);
		color: #cbd5e1;
		font-size: 0.55rem;
		letter-spacing: 0.06em;
	}

	:global(.dialog-title) {
		color: #f8fafc;
		font-size: clamp(1.35rem, 3.2vw, 1.8rem);
		font-weight: 750;
		line-height: 1;
		letter-spacing: -0.035em;
	}

	:global(.dialog-description) {
		color: #94a3b8;
		font-size: 0.76rem;
		line-height: 1.4;
	}

	.debt-banner {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.4rem;
	}

	.debt-cell {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 0.18rem;
		padding: 0.5rem 0.55rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.55rem;
		background: rgb(2 6 23 / 0.5);
	}

	.stat-label {
		color: #64748b;
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.stat-value {
		overflow: hidden;
		color: #e2e8f0;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.86rem;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.stat-value-danger {
		color: #fca5a5;
	}

	.stat-value-safe {
		color: #86efac;
	}

	.debt-warning {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
		margin: 0;
		padding: 0.5rem 0.6rem;
		border: 1px solid rgb(248 113 113 / 0.28);
		border-radius: 0.55rem;
		background: rgb(69 10 10 / 0.4);
		color: #fecaca;
		font-size: 0.64rem;
		line-height: 1.35;
	}

	.debt-warning :global(svg) {
		flex: none;
		margin-top: 0.06rem;
	}

	.asset-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: #64748b;
		font-size: 0.52rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}

	:global(.asset-scroll) {
		max-height: 12.5rem;
		padding-right: 0.35rem;
	}

	.asset-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.asset {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.42rem 0.5rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.55rem;
		background: rgb(2 6 23 / 0.45);
	}

	.asset-copy {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 0.08rem;
	}

	.asset-name {
		overflow: hidden;
		color: #f1f5f9;
		font-size: 0.72rem;
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.asset-meta {
		overflow: hidden;
		color: #64748b;
		font-size: 0.55rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.asset-actions {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.25rem;
	}

	:global(.asset-button) {
		height: 1.6rem;
		gap: 0.2rem;
		padding: 0 0.4rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.6rem;
	}

	.asset-locked {
		color: #7f1d1d;
		font-size: 0.55rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.asset-empty {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.75rem 0.6rem;
		border: 1px dashed rgb(148 163 184 / 0.2);
		border-radius: 0.55rem;
		color: #64748b;
		font-size: 0.66rem;
	}

	.debt-rule {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		margin: 0;
		color: #64748b;
		font-size: 0.58rem;
		line-height: 1.35;
	}

	.debt-rule :global(svg) {
		flex: none;
		margin-top: 0.05rem;
	}

	:global(.sector-actions) {
		flex-direction: row;
		justify-content: flex-end;
		gap: 0.45rem;
	}

	:global(.bankruptcy-button) {
		width: 100%;
		font-weight: 700;
		letter-spacing: 0.01em;
	}
</style>
