<script lang="ts">
	import { Landmark, TriangleAlert } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { BOARD, PROPERTY_GROUPS } from "$lib/engine/board";
	import { buildingLevel, isMortgaged, mortgageValue, ownerOf, sellRefund, unmortgageCost } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";
	import type { GalaxySpace, PendingAction, PropertySpace } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Liquidation prompt: the active player cannot cover a debt. Raise credits
	 * by selling buildings (50%) or mortgaging holdings (50%), pay when able —
	 * or declare bankruptcy and leave the match. Two-step confirm on the
	 * irreversible choice.
	 */
	let {
		open,
		pending,
	}: {
		open: boolean;
		pending: Extract<PendingAction, { kind: "liquidate" }>;
	} = $props();

	const gameState = $derived(game.state);
	const player = $derived(gameState ? gameState.players[gameState.currentPlayerIndex] : null);
	const creditorName = $derived(
		pending.creditor !== null && gameState ? gameState.players[pending.creditor]!.name : "the Bank",
	);
	const credits = $derived(player?.credits ?? 0);
	const payable = $derived(credits >= pending.debt);
	const shortfall = $derived(Math.max(0, pending.debt - credits));
	const coverage = $derived(Math.min(100, Math.round((credits / pending.debt) * 100)));

	let confirming = $state(false);

	// The confirm step never survives a close: a fresh debt starts clean.
	$effect(() => {
		if (!open) confirming = false;
	});

	const holdings = $derived.by(() => {
		if (!gameState || !player) return [];
		return BOARD.filter(
			(space): space is PropertySpace | GalaxySpace =>
				(space.kind === "property" || space.kind === "galaxy") &&
				ownerOf(gameState, space.index) === player.id,
		).map((space) => ({
			space,
			level: buildingLevel(gameState, space.index),
			mortgaged: isMortgaged(gameState, space.index),
			group: space.kind === "property" ? PROPERTY_GROUPS[space.group] : null,
		}));
	});

	function onBankruptClick(): void {
		if (confirming) {
			game.declareBankruptcy();
			return;
		}
		confirming = true;
	}
</script>

<ActionDialog
	open={open}
	dialog="liquidate"
	tone="danger"
	title={`Owes ${pending.debt} CR to ${creditorName}`}
	description="Sell Outposts and Starbases back at 50%, or mortgage holdings at half price — the debt auto-settles the moment your credits cover it. Fall short and you're out of the match."
>
	<div class="debt" role="group" aria-label="Debt status">
		<div class="debt__row">
			<span class="debt__label">Available</span>
			<span class="debt__value debt__value--ok" data-dialog-credits>
				{credits.toLocaleString("en-US")} CR
			</span>
		</div>
		<div class="debt__meter" aria-hidden="true">
			<span class="debt__meter-fill" class:debt__meter-fill--full={payable} style:width={coverage}%></span>
		</div>
		<div class="debt__row">
			<span class="debt__label">Due</span>
			<span class="debt__value debt__value--due">{pending.debt.toLocaleString("en-US")} CR</span>
		</div>
	</div>

	{#if holdings.length === 0}
		<p class="debt__empty">
			<TriangleAlert size={14} aria-hidden="true" />
			No holdings left to liquidate — bankruptcy is the only way out.
		</p>
	{:else}
		<ScrollArea class="holdings max-h-44 rounded-xl border border-border/60 bg-background/40" type="always">
			<ul class="holdings__list">
				{#each holdings as holding (holding.space.index)}
					{@const price = holding.space.price}
					<li class="holding" data-space={holding.space.index}>
						<div class="holding__info">
							<span class="holding__name">
								{#if holding.group}
									<span
										class="holding__chip"
										style:background={holding.group.color}
										aria-hidden="true"
									></span>
								{/if}
								{holding.space.name}
							</span>
							<span class="holding__meta">
								{holding.space.kind === "galaxy"
									? "Warp Gate"
									: holding.group?.label}
								· {price} CR
								{#if holding.level > 0}
									· {holding.level === 4 ? "Starbase" : `${holding.level} Outpost${holding.level > 1 ? "s" : ""}`}
								{/if}
								{#if holding.mortgaged}
									· <span class="holding__lien">Mortgaged</span>
								{/if}
							</span>
						</div>
						<div class="holding__actions">
							{#if holding.mortgaged}
								<Button
									variant="outline"
									size="sm"
									data-action="unmortgage"
									disabled={credits < unmortgageCost(price)}
									onclick={() => game.unmortgage(holding.space.index)}
								>
									<Landmark size={12} aria-hidden="true" />
									Lift −{unmortgageCost(price)}
								</Button>
							{:else if holding.level === 4}
								<Button
									variant="outline"
									size="sm"
									data-action="sell-starbase"
									onclick={() => game.sellBuilding(holding.space.index, "starbase")}
								>
									Sell Starbase +{sellRefund("starbase")}
								</Button>
							{:else if holding.level > 0}
								<Button
									variant="outline"
									size="sm"
									data-action="sell-outpost"
									onclick={() => game.sellBuilding(holding.space.index, "outpost")}
								>
									Sell Outpost +{sellRefund("outpost")}
								</Button>
							{:else}
								<Button
									variant="outline"
									size="sm"
									data-action="mortgage"
									onclick={() => game.mortgage(holding.space.index)}
								>
									<Landmark size={12} aria-hidden="true" />
									Mortgage +{mortgageValue(price)}
								</Button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</ScrollArea>
	{/if}

	{#snippet footer()}
		{#if !payable}
			<span class="text-[10.5px] font-semibold tracking-wide text-muted-foreground" role="status">
				Raise {shortfall.toLocaleString("en-US")} CR — the debt settles itself.
			</span>
		{/if}
		<Button
			variant="destructive"
			data-action={confirming ? "bankrupt-confirm" : "bankrupt"}
			onclick={onBankruptClick}
		>
			{confirming ? "Confirm — eliminate my ship" : "Declare bankruptcy"}
		</Button>
	{/snippet}
</ActionDialog>

<style>
	.debt {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 14px;
		border: 1px solid oklch(0.45 0.12 25 / 0.45);
		border-radius: 12px;
		background: oklch(0.2 0.05 25 / 0.18);
	}

	.debt__row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.debt__label {
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: oklch(0.66 0.03 250);
	}

	.debt__value {
		font-family: var(--font-mono);
		font-size: 15px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.debt__value--ok {
		color: oklch(0.85 0.13 145);
	}

	.debt__value--due {
		color: oklch(0.75 0.18 25);
	}

	.debt__meter {
		height: 5px;
		overflow: hidden;
		border-radius: 999px;
		background: oklch(0.25 0.03 262);
	}

	.debt__meter-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: oklch(0.65 0.18 45);
		transition: width 0.25s ease;
	}

	.debt__meter-fill--full {
		background: oklch(0.75 0.16 145);
		box-shadow: 0 0 8px oklch(0.75 0.16 145 / 0.7);
	}

	.debt__empty {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		border: 1px dashed oklch(0.45 0.12 25 / 0.5);
		border-radius: 12px;
		font-size: 12px;
		color: oklch(0.75 0.1 25);
	}

	.holdings__list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 8px;
		list-style: none;
	}

	.holding {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 10px;
		border: 1px solid oklch(0.32 0.035 262 / 0.7);
		border-radius: 10px;
		background: oklch(0.16 0.025 262 / 0.65);
	}

	.holding__info {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.holding__name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12.5px;
		font-weight: 700;
		color: oklch(0.92 0.01 240);
	}

	.holding__chip {
		width: 8px;
		height: 8px;
		flex-shrink: 0;
		border-radius: 2.5px;
	}

	.holding__meta {
		font-size: 10px;
		letter-spacing: 0.03em;
		color: oklch(0.62 0.03 250);
	}

	.holding__lien {
		font-weight: 700;
		color: oklch(0.72 0.16 25);
	}

	.holding__actions {
		margin-left: auto;
		flex-shrink: 0;
	}
</style>