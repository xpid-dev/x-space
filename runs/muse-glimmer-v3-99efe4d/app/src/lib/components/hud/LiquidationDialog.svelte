<script lang="ts">
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Badge } from "$lib/components/ui/badge";
	import { spaceAt } from "$lib/engine/board";
	import { mortgageValue, sellBackValue } from "$lib/engine/economy";
	import type { GameState } from "$lib/engine/types";
	import { AlertTriangle, Coins, Hammer, Landmark, TrendingDown, Undo2 } from "@lucide/svelte";

	interface Props {
		/** Rent debt that triggered liquidation; null = closed. */
		debt: { spaceIndex: number; ownerId: number; amount: number } | null;
		state: GameState;
		onSell: (spaceIndex: number) => void;
		onMortgage: (spaceIndex: number) => void;
		onRedeem: (spaceIndex: number) => void;
		onPay: () => void;
		onBankrupt: () => void;
	}

	let { debt, state, onSell, onMortgage, onRedeem, onPay, onBankrupt }: Props = $props();

	// Mandatory dialog: debt is resolved only by Pay or Bankruptcy, never by
	// Escape/overlay chrome. The `ignore` behaviors on DialogContent below
	// block those dismissal paths at the source so Bits UI cannot locally
	// close the panel while `debt` is still pending.

	const debtorId = $derived(state.currentPlayerIndex);
	const debtor = $derived(state.players[debtorId]);
	const creditor = $derived(debt ? state.players[debt.ownerId] : undefined);
	const canPay = $derived(!!debtor && !!debt && debtor.credits >= debt.amount);
	const holdings = $derived(
		Object.entries(state.properties)
			.filter(([, prop]) => prop.ownerId === debtorId)
			.map(([index, prop]) => ({ index: Number(index), ...prop }))
			.sort((a, b) => a.index - b.index),
	);
</script>

<Dialog open={debt !== null}>
	<DialogContent
		showClose={false}
		class="max-w-lg"
		escapeKeydownBehavior="ignore"
		interactOutsideBehavior="ignore"
		aria-label="Liquidation"
	>
		<DialogHeader>
			<DialogTitle class="flex items-center gap-2 text-destructive">
				<AlertTriangle class="h-5 w-5" /> Liquidation Required
			</DialogTitle>
			<DialogDescription>
				{#if debt && debtor && creditor}
					{debtor.name} owes ¢{debt.amount} rent to {creditor.name} for {spaceAt(debt.spaceIndex).name}.
					Sell developments or mortgage properties to raise ¢{debt.amount - debtor.credits > 0 ? debt.amount - debtor.credits : 0} more.
				{/if}
			</DialogDescription>
		</DialogHeader>

		<div class="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
			<span class="flex items-center gap-2">
				<Coins class="h-4 w-4 text-primary" /> {debtor?.name} credits
			</span>
			<span class="font-mono font-bold">¢{debtor?.credits ?? 0}</span>
		</div>

		<div class="flex max-h-56 flex-col gap-2 overflow-y-auto pr-1" aria-label="Your holdings">
			{#if holdings.length === 0}
				<p class="text-sm text-muted-foreground">
					No properties to sell or mortgage. Bankruptcy is the only way out.
				</p>
			{/if}
			{#each holdings as holding (holding.index)}
				{@const space = spaceAt(holding.index)}
				<div class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
					<span class="font-semibold">{space.name}</span>
					{#if holding.tier > 0}
						<Badge variant="secondary">Tier {holding.tier}</Badge>
					{/if}
					{#if holding.mortgaged}
						<Badge variant="destructive">Mortgaged</Badge>
					{/if}
					<span class="ml-auto flex flex-wrap gap-1.5">
						{#if holding.tier > 0 && space.kind === "property"}
							<Button size="sm" variant="outline" onclick={() => onSell(holding.index)}>
								<Hammer class="h-3.5 w-3.5" /> Sell ¢{sellBackValue(space, holding.tier)}
							</Button>
						{/if}
						{#if !holding.mortgaged && holding.tier === 0}
							<Button size="sm" variant="outline" onclick={() => onMortgage(holding.index)}>
								<Landmark class="h-3.5 w-3.5" /> Mortgage ¢{mortgageValue(space) ?? 0}
							</Button>
						{/if}
						{#if holding.mortgaged}
							<Button
								size="sm"
								variant="outline"
								disabled={!debtor || debtor.credits < (mortgageValue(space) ?? 0)}
								onclick={() => onRedeem(holding.index)}
							>
								<Undo2 class="h-3.5 w-3.5" /> Redeem ¢{mortgageValue(space) ?? 0}
							</Button>
						{/if}
					</span>
				</div>
			{/each}
		</div>

		<DialogFooter>
			<Button variant="destructive" class="min-h-11 flex-1" onclick={onBankrupt}>
				<TrendingDown class="h-4 w-4" /> Declare Bankruptcy
			</Button>
			<Button class="min-h-11 flex-1" onclick={onPay} disabled={!canPay}>
				Pay ¢{debt?.amount ?? 0} Rent
			</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>
