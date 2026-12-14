<script lang="ts">
	import { CircleCheck, Coins, Gavel, Lock, TriangleExclamationPoint } from "@lucide/svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Button } from "$lib/components/ui/button";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { COLOR_GROUP_BY_ID, getSpace } from "$lib/engine/board";
	import { type OwnedAsset, ownedAssets, upgradeTierName } from "$lib/engine/economy";
	import type { GameState, PendingDebt } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	let {
		open,
		pending,
		game,
		onSell,
		onMortgage,
		onPayDebt,
		onBankrupt,
	}: {
		open: boolean;
		pending: PendingDebt | null;
		game: GameState;
		onSell: (spaceIndex: number) => void;
		onMortgage: (spaceIndex: number) => void;
		onPayDebt: () => void;
		onBankrupt: () => void;
	} = $props();

	const debtor = $derived(pending ? (game.players[pending.playerId] ?? null) : null);
	const creditor = $derived(
		pending && pending.creditorId !== null
			? (game.players[pending.creditorId] ?? null)
			: null,
	);
	const assets = $derived(pending ? ownedAssets(game, pending.playerId) : []);
	const canPay = $derived(
		pending !== null && debtor !== null && debtor.credits >= pending.amount,
	);
	const shortfall = $derived(
		pending && debtor ? Math.max(0, pending.amount - debtor.credits) : 0,
	);
	const progress = $derived.by(() => {
		if (!pending || !debtor) return 0;
		return Math.min(100, Math.round((debtor.credits / Math.max(1, pending.amount)) * 100));
	});
	const creditorName = $derived(creditor?.name ?? "the relay bank");
	const title = $derived.by(() => {
		if (!debtor) return "Liquidation Required";
		return `${debtor.name} · Debt Settlement`;
	});
	const description = $derived.by(() => {
		if (!pending || !debtor) return "";
		const obligation = pending.reason === "rent" ? "rent" : "fee";
		return `${debtor.name} owes ${pending.amount} CR ${obligation} to ${creditorName}. Sell upgrades at 50% or mortgage holdings for 50% to cover it — or declare bankruptcy.`;
	});

	function assetAccent(asset: OwnedAsset): string {
		const space = getSpace(asset.spaceIndex);
		if (space.kind === "property") {
			return COLOR_GROUP_BY_ID[space.group]?.color ?? "#38bdf8";
		}
		return "#fbbf24";
	}

	function assetStatus(asset: OwnedAsset): string {
		if (asset.mortgaged) return "MORTGAGED · NO RENT";
		if (asset.upgrades >= 4) return "STARBASE";
		if (asset.upgrades > 0) return upgradeTierName(asset.upgrades);
		return asset.kind === "galaxy" ? "WARP GATE" : "UNDEVELOPED";
	}
</script>

{#snippet icon()}
	<TriangleExclamationPoint />
{/snippet}

{#snippet footer()}
	<Button
		type="button"
		class="dialog-btn dialog-btn--pay"
		data-testid="pay-debt-button"
		disabled={!canPay}
		onclick={onPayDebt}
	>
		<CircleCheck size={15} />
		Pay {pending?.amount ?? 0} CR &amp; Settle
	</Button>
	<Button
		type="button"
		class="dialog-btn dialog-btn--danger"
		data-testid="declare-bankruptcy-button"
		onclick={onBankrupt}
	>
		<Gavel size={14} />
		Declare Bankruptcy
	</Button>
{/snippet}

<ActionDialog
	{open}
	eyebrow="DEBT SETTLEMENT"
	{title}
	{description}
	tone="rose"
	testId="liquidation-dialog"
	dismissible={false}
	icon={icon}
	footer={footer}
>
	{#if pending && debtor}
		<div class="debt-party">
			{#if creditor}
				<span class="party">
					<span class="party-token">
						<ShipToken playerId={debtor.id} colorIndex={debtor.colorIndex} shipIcon={debtor.shipIcon} />
					</span>
					<span class="party-copy">
						<span class="party-role">DEBTOR</span>
						<span class="party-name">{debtor.name}</span>
					</span>
				</span>
				<span class="party-arrow" aria-hidden="true">→</span>
				<span class="party">
					<span class="party-token">
						<ShipToken
							playerId={creditor.id}
							colorIndex={creditor.colorIndex}
							shipIcon={creditor.shipIcon}
						/>
					</span>
					<span class="party-copy">
						<span class="party-role">CREDITOR</span>
						<span class="party-name">{creditor.name}</span>
					</span>
				</span>
			{:else}
				<span class="party">
					<span class="party-token">
						<ShipToken playerId={debtor.id} colorIndex={debtor.colorIndex} shipIcon={debtor.shipIcon} />
					</span>
					<span class="party-copy">
						<span class="party-role">DEBTOR</span>
						<span class="party-name">{debtor.name}</span>
					</span>
				</span>
				<span class="party-arrow" aria-hidden="true">→</span>
				<span class="party party--bank">
					<span class="bank-mark" aria-hidden="true"><Coins size={15} /></span>
					<span class="party-copy">
						<span class="party-role">CREDITOR</span>
						<span class="party-name">Relay Bank</span>
					</span>
				</span>
			{/if}
		</div>

		<div class="debt-summary" class:debt-summary--ready={canPay}>
			<div class="debt-numbers">
				<div class="debt-figure">
					<span class="debt-label">AMOUNT DUE</span>
					<span class="debt-value debt-value--due">{pending.amount} CR</span>
				</div>
				<div class="debt-figure">
					<span class="debt-label">CREDITS ON HAND</span>
					<span class="debt-value" data-testid="debtor-credits">
						{debtor.credits.toLocaleString("en-US")} CR
					</span>
				</div>
				<div class="debt-figure debt-figure--status">
					<span class="debt-label">STATUS</span>
					<span class="debt-value" class:debt-value--short={!canPay}>
						{canPay ? "READY TO SETTLE" : `SHORT ${shortfall} CR`}
					</span>
				</div>
			</div>
			<div
				class="debt-meter"
				role="progressbar"
				aria-label="Credits toward debt"
				aria-valuemin="0"
				aria-valuemax={pending.amount}
				aria-valuenow={Math.min(debtor.credits, pending.amount)}
			>
				<span class="debt-meter-fill" style:width={`${progress}%`}></span>
			</div>
		</div>

		<div class="assets-head">
			<span class="assets-title">LIQUIDATION ASSETS</span>
			<span class="assets-count">{assets.length} HOLDING{assets.length === 1 ? "" : "S"}</span>
		</div>

		{#if assets.length > 0}
			<ScrollArea class="asset-scroll">
				<ul class="asset-list" data-testid="liquidation-assets">
					{#each assets as asset (asset.spaceIndex)}
						<li class="asset-row" style:--asset-accent={assetAccent(asset)}>
							<span class="asset-main">
								<span class="asset-dot"></span>
								<span class="asset-copy">
									<span class="asset-name">{asset.name}</span>
									<span class="asset-status">{assetStatus(asset)}</span>
								</span>
							</span>
							<span class="asset-actions">
								{#if asset.sellRefund !== null}
									<Button
										type="button"
										variant="outline"
										size="sm"
										class="asset-action"
										data-testid={`sell-upgrade-${asset.spaceIndex}`}
										onclick={() => onSell(asset.spaceIndex)}
									>
										Sell {upgradeTierName(asset.upgrades)} +{asset.sellRefund} CR
									</Button>
								{/if}
								{#if asset.mortgageAdvance !== null}
									<Button
										type="button"
										variant="outline"
										size="sm"
										class="asset-action"
										data-testid={`mortgage-${asset.spaceIndex}`}
										onclick={() => onMortgage(asset.spaceIndex)}
									>
										Mortgage +{asset.mortgageAdvance} CR
									</Button>
								{:else if !asset.mortgaged && asset.upgrades > 0}
									<span class="asset-hint">Sell upgrades to mortgage</span>
								{/if}
								{#if asset.mortgaged}
									<span class="asset-tag">
										<Lock size={10} />
										LIEN
									</span>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			</ScrollArea>
		{:else}
			<div class="assets-empty">
				<Coins size={18} />
				<span>No holdings left to liquidate. Declare bankruptcy to exit the relay.</span>
			</div>
		{/if}

		<p class="dialog-hint">
			Upgrades sell back at 50% of build cost. Mortgaged holdings collect no rent until the
			game ends.
		</p>
	{/if}
</ActionDialog>

<style>
	.debt-party {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.6rem 0.7rem;
		border-radius: 0.75rem;
		border: 1px solid rgba(251, 113, 133, 0.24);
		background:
			radial-gradient(circle at 0% 50%, rgba(251, 113, 133, 0.12), transparent 55%),
			rgba(5, 10, 22, 0.55);
	}

	.party {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
	}

	.party-token {
		display: block;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		font-size: 0.68rem;
	}

	.party-copy {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.2;
	}

	.party-role {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: var(--muted-foreground);
	}

	.party-name {
		font-size: 0.76rem;
		font-weight: 700;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.party-arrow {
		flex: none;
		font-family: var(--font-mono);
		font-size: 0.85rem;
		color: #fda4af;
	}

	.bank-mark {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 999px;
		border: 1px solid rgba(148, 163, 184, 0.3);
		background: rgba(148, 163, 184, 0.08);
		color: #cbd5e1;
	}

	.debt-summary {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.7rem 0.75rem;
		border-radius: 0.75rem;
		border: 1px solid rgba(251, 113, 133, 0.28);
		background: linear-gradient(140deg, rgba(63, 10, 24, 0.42), rgba(5, 10, 22, 0.55));
	}

	.debt-summary--ready {
		border-color: rgba(52, 211, 153, 0.35);
		background: linear-gradient(140deg, rgba(9, 46, 36, 0.45), rgba(5, 10, 22, 0.55));
	}

	.debt-numbers {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.debt-figure {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}

	.debt-figure--status {
		text-align: right;
	}

	.debt-label {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
		white-space: nowrap;
	}

	.debt-value {
		font-family: var(--font-mono);
		font-size: 0.72rem;
		font-weight: 800;
		color: var(--foreground);
		white-space: nowrap;
	}

	.debt-value--due {
		color: #fda4af;
	}

	.debt-value--short {
		color: #fda4af;
		font-size: 0.58rem;
		line-height: 1.4;
	}

	.debt-meter {
		height: 0.34rem;
		overflow: hidden;
		border-radius: 999px;
		background: rgba(148, 163, 184, 0.16);
	}

	.debt-meter-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, #fb7185, #fbbf24, #34d399);
		box-shadow: 0 0 10px rgba(52, 211, 153, 0.4);
		transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.assets-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.assets-title {
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: var(--muted-foreground);
	}

	.assets-count {
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: #fda4af;
	}

	:global(.asset-scroll) {
		max-height: 11.5rem;
		border-radius: 0.75rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(3, 8, 18, 0.45);
	}

	.asset-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin: 0;
		padding: 0.45rem;
		list-style: none;
	}

	.asset-row {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.5rem 0.55rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background:
			radial-gradient(
				circle at 0% 50%,
				color-mix(in oklab, var(--asset-accent) 12%, transparent),
				transparent 60%
			),
			rgba(6, 12, 25, 0.55);
	}

	.asset-main {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
	}

	.asset-dot {
		flex: none;
		width: 0.48rem;
		height: 0.48rem;
		border-radius: 2px;
		transform: rotate(45deg);
		background: var(--asset-accent);
		box-shadow: 0 0 8px var(--asset-accent);
	}

	.asset-copy {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.2;
	}

	.asset-name {
		font-size: 0.76rem;
		font-weight: 700;
		color: var(--foreground);
	}

	.asset-status {
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	.asset-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}

	:global(.asset-row .asset-action) {
		height: 1.75rem;
		padding-inline: 0.55rem;
		border-color: rgba(148, 163, 184, 0.28);
		background: rgba(10, 18, 34, 0.7);
		font-size: 0.6rem;
		font-weight: 700;
		color: color-mix(in oklab, var(--foreground) 85%, var(--muted-foreground));
	}

	:global(.asset-row .asset-action:hover) {
		border-color: rgba(52, 211, 153, 0.48);
		background: rgba(52, 211, 153, 0.12);
		color: #ecfdf5;
	}

	.asset-hint {
		font-family: var(--font-mono);
		font-size: 0.48rem;
		letter-spacing: 0.04em;
		color: var(--muted-foreground);
	}

	.asset-tag {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.14rem 0.36rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(251, 191, 36, 0.38);
		background: rgba(251, 191, 36, 0.1);
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		color: #fde68a;
	}

	.assets-empty {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.85rem;
		border-radius: 0.7rem;
		border: 1px dashed rgba(148, 163, 184, 0.28);
		background: rgba(3, 8, 18, 0.45);
		font-size: 0.7rem;
		line-height: 1.4;
		color: var(--muted-foreground);
	}

	.assets-empty :global(svg) {
		flex: none;
		color: #fbbf24;
	}

	.dialog-hint {
		margin: 0;
		font-size: 0.62rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	@media (min-width: 520px) {
		.asset-row {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
		}
	}
</style>
