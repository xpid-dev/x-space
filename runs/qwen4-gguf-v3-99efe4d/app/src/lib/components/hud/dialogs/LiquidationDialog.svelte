<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { mortgageProceeds, sellValue, upgradeLevel } from "$lib/engine/economy";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import ActionDialog from "./ActionDialog.svelte";
	import type { LiquidationDemand } from "$lib/engine/types";

	interface AssetRow {
		index: number;
		name: string;
		/** Sell action available (upgrades standing). */
		sellLabel: string | null;
		sellRefund: number;
		/** Mortgage action available (owned, upgrade-free, unmortgaged). */
		mortgageProceeds: number | null;
		mortgaged: boolean;
	}

	interface LiquidationView {
		demand: LiquidationDemand;
		rows: AssetRow[];
		debtorId: number;
		resolved: "settled" | "bankrupt" | null;
	}

	const demand = $derived(gameStore.liquidation);
	const game = $derived(gameStore.game);
	const creditorName = $derived(
		demand?.creditorId === null || demand?.creditorId === undefined
			? "the Bank"
			: (game?.players.find((p) => p.id === demand.creditorId)?.name ?? "the creditor"),
	);
	// M6: an AI debtor liquidates itself — the dialog is visible but inert.
	const locked = $derived(aiController.aiActive);

	function buildRows(): AssetRow[] {
		const current = gameStore.game;
		if (!current) return [];
		const debtor = current.players[current.currentPlayerIndex];
		return Object.keys(current.owners)
			.map(Number)
			.filter((index) => current.owners[index] === debtor.id)
			.sort((a, b) => a - b)
			.map((index) => {
				const level = upgradeLevel(current, index);
				const isMortgaged = current.mortgaged[index] === true;
				return {
					index,
					name: BOARD[index].name,
					sellLabel:
						level === 4
							? "Sell Starbase"
							: level > 0
								? `Sell Outpost ${level}/3`
								: null,
					sellRefund: level > 0 ? sellValue(index, level) : 0,
					mortgageProceeds: level === 0 && !isMortgaged ? mortgageProceeds(index) : null,
					mortgaged: isMortgaged,
				};
			});
	}

	// Mirrors the live demand + asset rows; on close it freezes the final state
	// (marking settled vs. bankrupt) so the exit animation never shows stale copy.
	let shown = $state<LiquidationView | null>(null);
	$effect(() => {
		const current = demand;
		if (current !== null) {
			const debtorId = gameStore.game?.players[gameStore.game.currentPlayerIndex]?.id ?? -1;
			shown = { demand: current, rows: buildRows(), debtorId, resolved: null };
		} else if (shown !== null && shown.resolved === null) {
			// Capture the frozen view locally: $state narrowing doesn't survive
			// the players.some() callback.
			const frozen = shown;
			const g = gameStore.game;
			const bankrupt =
				g !== null && g.players.some((p) => p.id === frozen.debtorId && p.isEliminated);
			shown = {
				...frozen,
				demand: { ...frozen.demand, owed: 0 },
				resolved: bankrupt ? "bankrupt" : "settled",
			};
		}
	});
</script>

<ActionDialog
	open={demand !== null}
	dismissible={false}
	testId="liquidation-dialog"
	tone="danger"
	kicker="Liquidation"
	title={shown ? `${shown.demand.owed.toLocaleString("en-US")}₡ owed` : "Debt due"}
	description={
		shown?.resolved === "bankrupt"
			? "Bankruptcy declared — the fleet is surrendered."
			: shown?.resolved === "settled"
				? "Debt settled — the ledger is clear."
				: shown
					? `Sell or mortgage assets to pay down this debt first — currently owing ${creditorName}.`
					: ""
	}
>
	{#if shown}
		<ul class="liq-assets" data-testid="liquidation-assets">
			{#each shown.rows as row (row.index)}
				<li class="liq-asset">
					<span class="liq-asset-name">
						{row.name}
						{#if row.mortgaged}<span class="liq-mortgaged-tag">mortgaged</span>{/if}
					</span>
					{#if row.sellLabel}
						<Button
							variant="outline"
							size="sm"
							class="liq-action"
							onclick={() => gameStore.sellUpgradeAt(row.index)}
							disabled={locked}
							data-testid="liquidation-sell-{row.index}"
						>
							{row.sellLabel} · +{row.sellRefund}₡
						</Button>
					{/if}
					{#if row.mortgageProceeds !== null}
						<Button
							variant="outline"
							size="sm"
							class="liq-action"
							onclick={() => gameStore.mortgageAt(row.index)}
							disabled={locked}
							data-testid="liquidation-mortgage-{row.index}"
						>
							Mortgage · +{row.mortgageProceeds}₡
						</Button>
					{/if}
				</li>
			{/each}
			{#if shown.rows.length === 0}
				<li class="liq-empty">No assets left to liquidate.</li>
			{/if}
		</ul>
	{/if}

	{#snippet footer()}
		<p class="liq-owed" data-testid="liquidation-owed">
			{shown?.resolved
				? shown.resolved === "settled"
					? "DEBT CLEARED"
					: "BANKRUPT"
				: `REMAINING ${shown?.demand.owed.toLocaleString("en-US") ?? 0}₡`}
		</p>
		{#if shown?.resolved === null}
			<Button
				variant="destructive"
				class="sm-action"
				onclick={gameStore.declareBankruptcy}
				disabled={locked}
				data-testid="bankrupt-button"
			>
				Declare Bankruptcy
			</Button>
			<p class="liq-hint">
				Bankruptcy eliminates you: credits go to {creditorName}, properties return to unowned.
			</p>
		{/if}
	{/snippet}
</ActionDialog>