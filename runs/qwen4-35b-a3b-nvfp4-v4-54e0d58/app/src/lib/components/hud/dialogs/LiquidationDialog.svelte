<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { canMortgageAt, canSellAt, mortgageValueOf, refundFor } from "$lib/engine/economy";
	import { spaceAt } from "$lib/engine/game";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	interface AssetRow {
		readonly spaceIndex: number;
		readonly name: string;
		readonly canSell: boolean;
		readonly sellLabel: string | null;
		readonly sellRefund: number;
		readonly canMortgage: boolean;
		readonly mortgageValue: number;
	}

	interface LiquidationPayload {
		readonly amount: number;
		readonly creditorName: string | null;
		readonly credits: number;
		readonly assets: readonly AssetRow[];
	}

	let shown = $state<LiquidationPayload | null>(null);

	// Forced dialog: snapshot the debt + estate whenever pending, keep both
	// through the exit transition (debt clears the moment it settles).
	$effect.pre(() => {
		const debt = game.pendingDebt;
		const state = game.state;
		const active = game.active;
		if (!debt || !state || !active) return;
		const creditorName = debt.creditorId
			? (state.players.find((p) => p.id === debt.creditorId)?.name ?? null)
			: null;
		const assets: AssetRow[] = Object.entries(state.ownership)
			.filter(([, own]) => own.ownerId === active.id)
			.map(([key, own]) => {
				const spaceIndex = Number(key);
				const space = spaceAt(spaceIndex);
				const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
				const sellable = canSellAt(state, spaceIndex);
				const structure = own.starbase ? "starbase" : "outpost";
				return {
					spaceIndex,
					name: space.name,
					canSell: sellable,
					sellLabel: sellable
						? `Sell ${structure === "starbase" ? "Starbase" : "Outpost"}`
						: null,
					sellRefund: sellable ? refundFor(structure) : 0,
					canMortgage: canMortgageAt(state, spaceIndex),
					mortgageValue: mortgageValueOf(price),
				};
			})
			.sort((a, b) => a.spaceIndex - b.spaceIndex);
		shown = { amount: debt.amount, creditorName, credits: active.credits, assets };
	});

	// The card reveal owns the screen first: debt opened by a card fee waits
	// behind it so only one interactive dialog is ever open at a time.
	const open = $derived(game.pendingDebt !== null && game.cardReveal === null);
	// Spectator-locked while an AI seat settles its own debt: liquidation
	// buttons would sell/mortgage/bankrupt the AI's estate on a human click.
	const locked = $derived(aiTurn.acting);
</script>

{#if shown}
	<ActionDialog
		open={open}
		variant="danger"
		title="Debt Default"
		description={shown.creditorName
			? `You owe ${String(shown.amount)} cr to ${shown.creditorName}. Liquidate assets or go bankrupt.`
			: `You owe ${String(shown.amount)} cr to the Bank. Liquidate assets or go bankrupt.`}
	>
		<div class="dialog-body">
			<div class="dialog-facts">
				<div class="dialog-fact">
					<span class="dialog-fact-label">Debt</span>
					<span class="dialog-fact-value">{shown.amount} cr</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">Creditor</span>
					<span class="dialog-fact-value">{shown.creditorName ?? "The Bank"}</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">Your credits</span>
					<span class="dialog-fact-value">{shown.credits} cr</span>
				</div>
			</div>
			<div class="dialog-assets">
				{#if shown.assets.length === 0}
					<p class="dialog-asset-empty">No assets left to liquidate.</p>
				{/if}
				{#each shown.assets as asset (asset.spaceIndex)}
					<div class="dialog-asset">
						<span class="dialog-asset-name">{asset.name}</span>
						{#if asset.canSell}
							<Button
								class="dialog-asset-btn"
								variant="outline"
								disabled={locked}
								onclick={() => game.sell(asset.spaceIndex)}
							>
								{asset.sellLabel} · +{asset.sellRefund}
							</Button>
						{/if}
						{#if asset.canMortgage}
							<Button
								class="dialog-asset-btn"
								variant="outline"
								disabled={locked}
								onclick={() => game.mortgage(asset.spaceIndex)}
							>
								Mortgage · +{asset.mortgageValue}
							</Button>
						{/if}
					</div>
				{/each}
			</div>
			<div class="dialog-actions">
				<Button class="dialog-btn" variant="destructive" disabled={locked} onclick={() => game.bankrupt()}>
					Declare Bankruptcy
				</Button>
			</div>
			<p class="dialog-hint">Liquidating enough settles the debt automatically</p>
		</div>
	</ActionDialog>
{/if}
