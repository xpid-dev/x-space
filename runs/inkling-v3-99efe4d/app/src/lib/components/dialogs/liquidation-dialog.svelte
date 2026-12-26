<script lang="ts">
	import { CircleAlert, Landmark, Scale, Siren } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";

	type OwnedRow = {
		index: number;
		name: string;
		outposts: number;
		starbase: boolean;
		upgradeRefund: number;
		mortgageRefund: number;
	};

	let {
		open = false,
		onOpenChange,
		creditorName,
		spaceName,
		rent,
		playerCredits,
		owned,
		onPayRent,
		onSellUpgrades,
		onMortgage,
		onBankrupt,
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		creditorName: string;
		spaceName: string;
		rent: number;
		playerCredits: number;
		owned: OwnedRow[];
		onPayRent: () => void;
		onSellUpgrades: (index: number) => void;
		onMortgage: (index: number) => void;
		onBankrupt: () => void;
	} = $props();

	const canPay = $derived(playerCredits >= rent);
	const owed = $derived(rent > 0);
</script>

<ActionDialogShell
	{open}
	{onOpenChange}
	title="Rent due"
	description="{spaceName} is owned by {creditorName} — {rent} CR falls due."
	testid="liquidation-dialog"
	preventDismissal
>
	{#if canPay}
		<p class="dialog-empty-note" data-testid="liquidation-affordable-note">
			You can pay this rent — do so, or sell / mortgage collateral to free up credits.
		</p>
	{:else}
		<p class="dialog-empty-note" data-testid="liquidation-unaffordable-note">
			<CircleAlert size={13} strokeWidth={2.4} aria-hidden="true" />
			Not enough credits to pay — sell upgrades or mortgage your properties to raise the difference.
		</p>
	{/if}

	<div class="dialog-list" data-testid="liquidation-property-list">
		{#if owned.length === 0}
			<p class="dialog-empty-note">You own no properties to liquidate.</p>
		{:else}
			{#each owned as row (row.index)}
				<div class="dialog-list-item" data-testid="liquidation-row-{row.index}">
					<div class="dialog-list-item-text">
						<span class="dialog-list-item-name">{row.name}</span>
						<span class="dialog-list-item-meta">
							{row.starbase ? "Starbase" : row.outposts > 0 ? `${row.outposts} Outpost${row.outposts === 1 ? "" : "s"}` : "No upgrades"}
						</span>
					</div>
					<div class="dialog-list-item-actions">
						{#if row.outposts > 0 || row.starbase}
							<button
								class="dialog-btn dialog-btn-ghost dialog-btn-sm"
								data-testid="liquidation-sell-{row.index}"
								onclick={() => onSellUpgrades(row.index)}
							>
								<Scale size={12} strokeWidth={2.4} aria-hidden="true" />
								<span>Sell · +{row.upgradeRefund} CR</span>
							</button>
						{/if}
						<button
							class="dialog-btn dialog-btn-ghost dialog-btn-sm"
							data-testid="liquidation-mortgage-{row.index}"
							onclick={() => onMortgage(row.index)}
						>
							<Landmark size={12} strokeWidth={2.4} aria-hidden="true" />
							<span>Mortgage · +{row.mortgageRefund} CR</span>
						</button>
					</div>
				</div>
			{/each}
		{/if}
	</div>

	<div class="dialog-buttons">
		<button class="dialog-btn dialog-btn-danger" data-testid="liquidation-bankrupt-button" onclick={onBankrupt}>
			<Siren size={14} strokeWidth={2.4} aria-hidden="true" />
			<span>Declare bankruptcy</span>
		</button>
		<button
			class="dialog-btn dialog-btn-primary"
			data-testid="liquidation-pay-button"
			disabled={!canPay || !owed}
			onclick={onPayRent}
		>
			<Scale size={14} strokeWidth={2.4} aria-hidden="true" />
			<span>Pay rent · {rent} CR</span>
		</button>
	</div>
</ActionDialogShell>
