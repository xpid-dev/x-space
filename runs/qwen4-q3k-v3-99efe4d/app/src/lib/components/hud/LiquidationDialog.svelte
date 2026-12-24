<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { mortgageValue, upgradeSellValue } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Mandatory liquidation decision whenever a debt exists (rent shortfall or a
	 * fuel charge the player cannot pay). The player may sell upgrades, mortgage
	 * un-upgraded property, pay off the debt, or declare bankruptcy. Pay is
	 * disabled until credits cover the debt, so the legal exits are always
	 * reachable.
	 */
	const debt = $derived(game.state?.debt ?? null);
	const credits = $derived(game.active?.credits ?? 0);
	const playerId = $derived(game.state?.currentPlayerIndex ?? 0);
	const players = $derived(game.state?.players ?? []);

	const creditorName = $derived(
		debt?.creditorId === null || debt?.creditorId === undefined
			? "the bank"
			: (players[debt.creditorId]?.name ?? `Player ${debt.creditorId + 1}`),
	);

	const holdings = $derived(game.ownedBy(playerId));
	const canSettle = $derived(debt !== null && credits >= debt.amount);
	// Milestone 6: an AI in debt liquidates its own holdings — the panel is a
	// spectator view while the AI turn is live.
	const locked = $derived(game.activeIsAi);

	function nameOf(index: number): string {
		const space = getSpace(index);
		return space.kind === "corner" || space.kind === "card" ? `Space ${index}` : space.name;
	}
	function upgradesLabel(level: number | "starbase"): string {
		if (level === "starbase") return "Starbase";
		return level === 0 ? "No upgrades" : level === 1 ? "1 Outpost" : `${level} Outposts`;
	}
</script>

<ActionDialog
	open={debt !== null}
	title="Liquidation required"
	description={debt
		? `You owe ${debt.amount} CR to ${creditorName}. Sell upgrades or mortgage property to raise credits — or declare bankruptcy.`
		: ""}
	testid="liquidation-dialog"
	locked={locked}
>
	<div class="liq-tally">
		<span>Credits {credits} CR</span>
		<span class="liq-debt">Debt {debt?.amount ?? 0} CR</span>
	</div>

	<ul class="liq-list" data-testid="liquidation-list">
		{#if holdings.length === 0}
			<li class="liq-empty">No property to liquidate.</li>
		{:else}
			{#each holdings as [index, record] (index)}
				{@const space = getSpace(index)}
				<li class="liq-row">
					<span class="liq-name">{nameOf(index)}</span>
					<span class="liq-meta">{upgradesLabel(record.upgrades)}</span>
					<span class="liq-actions">
						{#if !record.mortgaged && record.upgrades !== 0 && space.kind === "property"}
							<Button
								size="sm"
								variant="outline"
								onclick={() => game.sellUpgrade(index)}
								disabled={locked}
								data-testid={`sell-upgrade-${index}`}
							>
								Sell +{upgradeSellValue(space)} CR
							</Button>
						{:else if !record.mortgaged && record.upgrades === 0 && (space.kind === "property" || space.kind === "galaxy")}
							<Button
								size="sm"
								variant="outline"
								onclick={() => game.mortgage(index)}
								disabled={locked}
								data-testid={`mortgage-${index}`}
							>
								Mortgage +{mortgageValue(space)} CR
							</Button>
						{:else}
							<span class="liq-none">Mortgaged</span>
						{/if}
					</span>
				</li>
			{/each}
		{/if}
	</ul>

	<div class="dialog-actions">
		<Button variant="destructive" onclick={() => game.bankrupt()} disabled={locked} data-testid="declare-bankruptcy">
			Declare Bankruptcy
		</Button>
		<Button onclick={() => game.settle()} disabled={!canSettle || locked} data-testid="settle-debt">
			Pay {debt?.amount ?? 0} CR
		</Button>
	</div>
</ActionDialog>