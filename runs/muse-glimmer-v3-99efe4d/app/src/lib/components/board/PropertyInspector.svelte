<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import {
		calculateRent,
		galaxyCount,
		mortgageValue,
		ownsFullPair,
		rentMultiplier,
		sellBackValue,
		upgradeCost,
	} from "$lib/engine/economy";
	import type { GameState, Space } from "$lib/engine/types";

	interface Props {
		space: Space;
		state: GameState;
	}

	let { space, state }: Props = $props();

	const owned = $derived(space.kind === "property" || space.kind === "galaxy" ? state.properties[space.index] : undefined);
	const owner = $derived(owned ? state.players[owned.ownerId] : undefined);
	const currentRent = $derived(owned ? calculateRent(state, space.index) : 0);
	const pairOwned = $derived(space.kind === "property" ? ownsFullPair(state, owned?.ownerId ?? -1, space) : false);
	const nextUpgradeCost = $derived(
		space.kind === "property" && owned && !owned.mortgaged && owned.tier < 4
			? upgradeCost(space, owned.tier)
			: null,
	);
	const mortgage = $derived(space.kind === "property" || space.kind === "galaxy" ? mortgageValue(space) : null);
	const sellValue = $derived(space.kind === "property" && owned ? sellBackValue(space, owned.tier) : 0);
	const multiplier = $derived(rentMultiplier(state));
	const tierLabels = ["Base", "1 Outpost", "2 Outposts", "3 Outposts", "Starbase"];
</script>

<div data-testid="property-inspector" class="flex max-h-[70dvh] w-64 flex-col gap-2 overflow-y-auto sm:w-72">
	<div class="flex items-start justify-between gap-2">
		<div class="min-w-0">
			<p class="text-sm font-black tracking-wide uppercase">{space.name}</p>
			<p class="text-xs text-muted-foreground">
				Space {space.index} ·
				{#if space.kind === "property"}{space.groupName} · ¢{space.price}
				{:else if space.kind === "galaxy"}Galaxy · ¢{space.price}
				{:else if space.kind === "card"}{space.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"} deck
				{:else}{space.tagline}{/if}
			</p>
		</div>
		{#if owned && owner}
			<Badge style="background-color: {owner.color}; color: #000;" class="shrink-0">{owner.name}</Badge>
		{:else if space.kind === "property" || space.kind === "galaxy"}
			<Badge variant="secondary" class="shrink-0">Unowned</Badge>
		{/if}
	</div>

	{#if owned}
		<p class="text-xs text-muted-foreground">
			{#if owned.mortgaged}
				Mortgaged — charges no rent. Redeem for ¢{mortgage} before building again.
			{:else if space.kind === "property"}
				Development: {owned.tier === 0 ? "Base" : owned.tier === 4 ? "Starbase" : `${owned.tier} Outpost${owned.tier > 1 ? "s" : ""}`}
				{#if pairOwned} · full color pair — base rent doubled{/if}
			{:else}
				Unmortgaged Galaxies owned by {owner?.name}: {galaxyCount(state, owned.ownerId)}
			{/if}
		</p>
	{/if}

	{#if space.kind === "property"}
		<div class="overflow-hidden rounded-lg border border-border">
			<table class="w-full text-xs">
				<caption class="px-2 py-1 text-left font-bold text-muted-foreground">Rent by development</caption>
				<tbody>
					{#each space.rentTiers as rent, tier (tier)}
						<tr class={owned && owned.tier === tier ? "bg-primary/20 font-bold" : "odd:bg-background/40"}>
							<td class="px-2 py-1">{tierLabels[tier]}</td>
							<td class="px-2 py-1 text-right font-mono">
								¢{pairOwned ? rent * 2 : rent}{#if multiplier !== 1}<span class="text-muted-foreground"> → ¢{Math.round(rent * (pairOwned ? 2 : 1) * multiplier)}</span>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="text-xs text-muted-foreground">
			{#if pairOwned}Pair owned: rent shown doubled. {/if}
			{#if multiplier !== 1}Late-round escalation: ×{multiplier} rent (round {state.round}).{/if}
			{#if owned && !owned.mortgaged && nextUpgradeCost !== null}
				Next upgrade: ¢{nextUpgradeCost}{owned.tier + 1 === 4 ? " Starbase (needs full pair)" : " Outpost"}.
			{:else if owned?.mortgaged}
				Upgrade unavailable while mortgaged.
			{:else if owned}
				Max development reached.
			{:else}
				Unowned: land here to buy for ¢{space.price}.
			{/if}
		</p>
		{#if owned && !owned.mortgaged && sellValue > 0}
			<p class="text-xs text-muted-foreground">Selling the top development returns ¢{sellValue}.</p>
		{/if}
	{:else if space.kind === "galaxy"}
		<div class="overflow-hidden rounded-lg border border-border">
			<table class="w-full text-xs">
				<caption class="px-2 py-1 text-left font-bold text-muted-foreground">Rent by unmortgaged Galaxies owned</caption>
				<tbody>
					{#each space.rentByCount.slice(1) as rent, count (count)}
						<tr class={owned && galaxyCount(state, owned.ownerId) === count + 1 ? "bg-primary/20 font-bold" : "odd:bg-background/40"}>
							<td class="px-2 py-1">{count + 1} {count + 1 === 1 ? "Galaxy" : "Galaxies"}</td>
							<td class="px-2 py-1 text-right font-mono">
								¢{rent}{#if multiplier !== 1}<span class="text-muted-foreground"> → ¢{Math.round(rent * multiplier)}</span>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="text-xs text-muted-foreground">
			{#if multiplier !== 1}Late-round escalation: ×{multiplier} rent (round {state.round}).{/if}
			{#if owned?.mortgaged}Mortgaged Galaxies do not count toward rent.{/if}
		</p>
	{:else if space.kind === "card"}
		<p class="text-xs leading-relaxed text-muted-foreground">
			Draw the top card of the {space.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"} deck.
			Effects apply immediately; card moves set position only (no Earth payout, no warp, no buy offer).
		</p>
	{:else}
		<p class="text-xs leading-relaxed text-muted-foreground">{space.tagline}</p>
	{/if}

	{#if mortgage !== null}
		<p class="text-xs text-muted-foreground">Mortgage / redeem value: ¢{mortgage} (half price).</p>
	{/if}
	{#if owned && currentRent > 0}
		<p class="text-xs font-bold text-emerald-300">Rent right now: ¢{currentRent}</p>
	{/if}
</div>
