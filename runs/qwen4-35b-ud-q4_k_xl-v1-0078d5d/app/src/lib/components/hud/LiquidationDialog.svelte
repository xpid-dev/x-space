<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { getSpace } from '$lib/engine/board';
	import {
		LIQUIDATION_RATIO,
		outpostCost,
		starbaseCost,
	} from '$lib/engine/game';
	import {
		declareBankruptcyAction,
		gameState,
		mortgageAction,
		settleDebtAction,
		sellUpgradeAction,
	} from '$lib/stores/game.svelte';

	const state = $derived(gameState());
	const pending = $derived(state.pending);
	const active = $derived(state.players[state.currentPlayerIndex]);
	const open = $derived(pending?.kind === 'liquidation');

	const owed = $derived(pending?.kind === 'liquidation' ? pending.amount : 0);
	const creditor = $derived(
		pending?.kind === 'liquidation' && pending.creditorId !== null
			? state.players[pending.creditorId]
			: null
	);
	const shortfall = $derived(Math.max(0, owed - active.credits));
	const canSettle = $derived(shortfall === 0 && owed > 0);

	interface LiquidationItem {
		spaceIndex: number;
		name: string;
		mortgaged: boolean;
		outposts: number;
		starbase: boolean;
		mortgageGain: number;
		sellGain: number;
		sellLabel: string | null;
	}

	const items = $derived<LiquidationItem[]>(
		Object.entries(state.ownership)
			.map(([key, record]) => ({ index: Number(key), record }))
			.filter(({ index, record }) => {
				const space = getSpace(index);
				const buyable = space.kind === "property" || space.kind === "galaxy";
				return buyable && record.owner === active.id;
			})
			.map(({ index, record }) => {
				const space = getSpace(index);
				const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
				const sellGain =
					record.starbase && space.kind === "property"
						? Math.round(starbaseCost(space) * LIQUIDATION_RATIO)
						: space.kind === "property"
							? Math.round(outpostCost(space) * LIQUIDATION_RATIO)
							: 0;
				return {
					spaceIndex: index,
					name: space.name,
					mortgaged: record.mortgaged,
					outposts: record.outposts,
					starbase: record.starbase,
					mortgageGain: Math.round(price * LIQUIDATION_RATIO),
					sellGain,
					sellLabel: record.starbase
						? "Sell Starbase"
						: record.outposts > 0
							? "Sell Outpost"
							: null,
				};
			})
	);
</script>

<!-- Liquidation / bankruptcy prompt — blocks the game until resolved. -->
<Dialog {open} onOpenChange={() => {}}>
	<Content showClose={false} class="max-w-md" data-testid="liquidation-dialog">
		<Header>
			<Title>Liquidation Required</Title>
			<Description>
				{active.name} owes <span class="font-semibold text-foreground">{owed}¢</span>
				{creditor ? `to ${creditor.name}` : 'to the Bank'} but holds only
				{active.credits}¢. Sell upgrades or mortgage properties at 50% value to raise funds.
			</Description>
		</Header>

		<ul class="flex max-h-48 flex-col gap-1.5 overflow-y-auto" data-testid="liquidation-assets">
			{#each items as item (item.spaceIndex)}
				<li
					class="flex items-center gap-2 rounded-md border border-border/60 bg-background/40 px-2 py-1.5"
				>
					<div class="min-w-0 flex-1">
						<p class="truncate text-xs font-medium">{item.name}</p>
						<p class="text-[10px] text-muted-foreground">
							{#if item.mortgaged}
								Mortgaged — no rent, nothing left to raise
							{:else}
								{item.starbase
									? 'Starbase standing'
									: `${item.outposts} Outpost${item.outposts === 1 ? '' : 's'}`}
							{/if}
							</p>
						</div>
					<div class="flex shrink-0 gap-1">
						{#if item.sellLabel && !item.mortgaged}
							<Button
								size="sm"
								variant="outline"
								onclick={() => sellUpgradeAction(item.spaceIndex)}
								data-testid={`sell-upgrade-${item.spaceIndex}`}
							>
								{item.sellLabel} +{item.sellGain}¢
							</Button>
						{/if}
						{#if !item.mortgaged}
							<Button
								size="sm"
								variant="outline"
								onclick={() => mortgageAction(item.spaceIndex)}
								data-testid={`mortgage-${item.spaceIndex}`}
							>
								Mortgage +{item.mortgageGain}¢
							</Button>
						{/if}
					</div>
				</li>
			{:else}
				<li class="text-xs text-muted-foreground">No assets left to liquidate.</li>
			{/each}
		</ul>

		<Footer class="sm:justify-between">
			<Button
				variant="destructive"
				onclick={declareBankruptcyAction}
				data-testid="bankrupt-button"
			>
				Declare Bankruptcy
			</Button>
			<Button onclick={settleDebtAction} disabled={!canSettle} data-testid="pay-debt-button">
				{#if canSettle}
					Pay {owed}¢
				{:else}
					Need {shortfall}¢ more
				{/if}
			</Button>
		</Footer>
	</Content>
</Dialog>