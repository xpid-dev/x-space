<script lang="ts">
	import { getSpace } from "$lib/engine/board";
	import {
		mortgageValue,
		outpostCost,
		sellBack,
		starbaseCost,
	} from "$lib/engine/economy";
	import { aiTurnActive } from "$lib/stores/ai.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "../ui/button";
	import DialogFrame from "./DialogFrame.svelte";

	const pending = $derived(gameStore.pending);
	const game = $derived(gameStore.game);
	const open = $derived(pending.kind === "liquidation");
	const debt = $derived(game?.debt ?? 0);
	const me = $derived.by(() => {
		const g = game;
		return g ? g.players[g.currentPlayerIndex] : undefined;
	});
	const creditor = $derived.by(() => {
		const g = game;
		return g && g.creditorId !== null ? g.players.find((p) => p.id === g.creditorId) : undefined;
	});
	const shortfall = $derived(me ? Math.max(0, debt - me.credits) : 0);
	// M6: AI pilot holds command — spectator readout, controller commits.
	const aiDeciding = $derived(aiTurnActive());

	interface LiquidationOption {
		readonly tile: number;
		readonly name: string;
		readonly label: string;
		readonly amount: number;
		readonly action: () => void;
	}

	const options = $derived.by<LiquidationOption[]>(() => {
		const g = game;
		const commander = me;
		if (!g || !commander) return [];
		const rows: LiquidationOption[] = [];
		for (const [key, holding] of Object.entries(g.ownership)) {
			if (holding.ownerId !== commander.id) continue;
			const tile = Number(key);
			const space = getSpace(tile);
			const name = space.name.toUpperCase();
			if (holding.mortgaged) continue;
			if (holding.starbase) {
				const amount = sellBack(starbaseCost(space.kind === "property" ? space.price : 0));
				rows.push({
					tile,
					name,
					label: `SELL STARBASE · ${name}`,
					amount,
					action: () => gameStore.sell(tile, "starbase"),
				});
			} else if (holding.outposts > 0 && space.kind === "property") {
				const amount = sellBack(outpostCost(space.price));
				rows.push({
					tile,
					name,
					label: `SELL OUTPOST ×${holding.outposts} · ${name}`,
					amount,
					action: () => gameStore.sell(tile, "outpost"),
				});
			} else if (space.kind === "property" || space.kind === "galaxy") {
				const amount = mortgageValue(space.price);
				rows.push({
					tile,
					name,
					label: `MORTGAGE · ${name}`,
					amount,
					action: () => gameStore.mortgage(tile),
				});
			}
		}
		return rows;
	});
</script>

{#if me !== undefined}
	<DialogFrame
		{open}
		kicker="LIQUIDATION PROTOCOL · DEBT ALERT"
		title="RAISE CREDITS OR FALL"
		accent="var(--signal-crimson)"
		aiDeciding={aiDeciding}
	>
		<p class="liquidation-note" data-dialog="liquidation">
			{creditor
				? `Rent debt to ${creditor.name} — sell structures or mortgage sectors until the debt clears.`
				: `Fee debt with no creditor — raise the shortfall or the fleet scuttles your holdings.`}
		</p>
		<dl class="debt-grid" aria-label="Debt status">
			<div class="debt-stat"><dt>DEBT</dt><dd data-liquidation-debt={debt}>{debt} CR</dd></div>
			<div class="debt-stat"><dt>RESERVE</dt><dd data-liquidation-reserve={me.credits}>{me.credits} CR</dd></div>
			<div class="debt-stat debt-short"><dt>SHORTFALL</dt><dd data-liquidation-shortfall={shortfall}>{shortfall} CR</dd></div>
		</dl>
		{#if options.length > 0}
			<div class="liquidation-options" role="group" aria-label="Liquidation options">
				{#each options as option (option.tile + option.label)}
					<Button
						class="liquidation-option"
						variant="outline"
						data-action="liquidate"
						data-tile={option.tile}
						onclick={option.action}
					>
						<span class="option-label">{option.label}</span>
						<span class="option-amount">+{option.amount} CR</span>
					</Button>
				{/each}
			</div>
		{:else}
			<p class="liquidation-note">No sellable assets remain — the void takes what's left.</p>
		{/if}
		<Button
			class="liquidation-bankrupt"
			variant="destructive"
			data-action="declare-bankruptcy"
			onclick={() => gameStore.bankrupt()}
		>
			DECLARE BANKRUPTCY
		</Button>
	</DialogFrame>
{/if}

<style>
	.liquidation-note {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 1.5;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
	}

	.debt-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
		margin: 0;
	}

	.debt-stat {
		display: grid;
		gap: 2px;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	.debt-stat dt {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.debt-stat dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		color: var(--signal-crimson);
		font-variant-numeric: tabular-nums;
	}

	.debt-short dd {
		color: var(--signal-amber);
	}

	.liquidation-options {
		display: grid;
		gap: 6px;
		max-height: 180px;
		overflow-y: auto;
	}

	:global(.liquidation-option) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		border-color: var(--border-strong);
		background: var(--surface-elevated);
	}

	.option-label {
		font-size: 11px;
		letter-spacing: 0.08em;
		text-align: left;
	}

	.option-amount {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	:global(.liquidation-bankrupt) {
		width: 100%;
		letter-spacing: 0.16em;
		box-shadow: 0 0 16px rgba(255, 92, 119, 0.25);
	}
</style>