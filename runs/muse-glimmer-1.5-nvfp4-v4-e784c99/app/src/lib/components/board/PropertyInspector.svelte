<script lang="ts">
	import { BLACK_HOLE_INDEX, EARTH_INDEX, WORMHOLE_JUMP, spaceAt } from "$lib/engine/board";
	import {
		calculateRent,
		countGalaxies,
		GALAXY_RENT,
		isPurchasable,
		mortgageValue,
		nextUpgradeLevel,
		ownsColorPair,
		RENT_ESCALATION_START_ROUND,
		rentMultiplier,
		sellValue,
		tierName,
		upgradeCost,
	} from "$lib/engine/economy";
	import {
		BLACK_HOLE_FUEL_COST,
		EARTH_GRANT,
		type GameState,
		type Space,
	} from "$lib/engine/types";

	let { game, space }: { game: GameState | null; space: Space } = $props();

	const ownership = $derived(game?.ownership[space.index] ?? null);
	const owner = $derived(game?.players.find((p) => p.id === ownership?.ownerId) ?? null);
	const multiplier = $derived(game ? rentMultiplier(game.round) : 1);
	const currentRent = $derived(game ? calculateRent(game, space.index) : 0);
	const nextLevel = $derived(game ? nextUpgradeLevel(game, space.index) : null);
	const galaxyCount = $derived(owner && game ? countGalaxies(game, owner.id) : 0);
	const hasPair = $derived(
		game && ownership ? ownsColorPair(game, ownership.ownerId, space.index) : false,
	);
	const deckState = $derived(space.kind === "card" && game ? game.decks[space.deck] : null);

	function ribbonColor(space: Space): string {
		if (space.kind === "corner") {
			if (space.corner === "earth") return "var(--corner-earth)";
			if (space.corner === "black-hole") return "var(--corner-blackhole)";
			return "var(--corner-wormhole)";
		}
		if (space.kind === "galaxy") return "var(--space-galaxy)";
		if (space.kind === "card")
			return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		return `var(--sector-${space.group})`;
	}
</script>

<div class="dossier" data-testid="property-inspector" data-index={space.index}>
	<div class="dossier-head" style="--ribbon: {ribbonColor(space)}">
		<span class="font-mono text-[11px] font-bold tracking-widest">{String(space.index).padStart(2, "0")}</span>
		<p class="font-display text-base font-bold tracking-wide">{space.name}</p>
		<span class="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
			{space.kind}{space.kind === "corner" ? ` · ${space.corner}` : ""}
		</span>
	</div>

	{#if owner}
		<div class="flex items-center gap-2">
			<span class="h-3 w-3 shrink-0 rounded-full border border-white/30" style="background: {owner.color}"></span>
			<p class="font-mono text-xs font-semibold" style="color: {owner.color}">{owner.name}</p>
			{#if ownership?.mortgaged}
				<span class="badge">MORTGAGED</span>
			{:else if ownership && ownership.upgradeLevel > 0}
				<span class="badge">{tierName(ownership.upgradeLevel)} · ACTIVE</span>
			{:else if hasPair}
				<span class="badge">SYSTEM BONUS · PAIR</span>
			{/if}
			<span class="ml-auto font-mono text-xs tabular-nums">
				{#if isPurchasable(space)}Rent now: {currentRent} CR{/if}
			</span>
		</div>
	{:else}
		<p class="font-mono text-xs text-muted-foreground">UNOWNED — land here to buy.</p>
	{/if}

	{#if space.kind === "property"}
		<table class="w-full font-mono text-xs tabular-nums">
			<tbody>
				<tr class:current={ownership?.upgradeLevel === 0 && !hasPair}>
					<td>Base rent</td>
					<td class="text-right">{space.rentTiers.base} CR</td>
				</tr>
				<tr class:current={ownership?.upgradeLevel === 0 && hasPair}>
					<td>System Bonus (pair)</td>
					<td class="text-right">{space.rentTiers.systemBonus} CR</td>
				</tr>
				{#each space.rentTiers.outposts as rent, i (i)}
					<tr class:current={ownership?.upgradeLevel === i + 1}>
						<td>Outpost {i + 1}</td>
						<td class="text-right">{rent} CR</td>
					</tr>
				{/each}
				<tr class:current={ownership?.upgradeLevel === 4}>
					<td>Starbase (pair only)</td>
					<td class="text-right">{space.rentTiers.starbase} CR</td>
				</tr>
			</tbody>
		</table>
		{#if ownership && !ownership.mortgaged && nextLevel !== null}
			<p class="font-mono text-xs">
				Next build: {tierName(nextLevel)} · {upgradeCost(space.index)} CR
			</p>
		{/if}
		{#if ownership && ownership.upgradeLevel > 0}
			<p class="font-mono text-xs">Sell-back (one tier): {sellValue(space.index)} CR</p>
		{/if}
		<p class="font-mono text-xs">Mortgage value: {mortgageValue(space.index)} CR</p>
	{:else if space.kind === "galaxy"}
		<table class="w-full font-mono text-xs tabular-nums">
			<tbody>
				{#each GALAXY_RENT as rent, i (i)}
					<tr class:current={galaxyCount === i + 1}>
						<td>Galaxies owned: {i + 1}</td>
						<td class="text-right">{rent} CR</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="font-mono text-xs">Galaxies never upgrade. Mortgage value: {mortgageValue(space.index)} CR</p>
	{:else if space.kind === "corner" && space.corner === "earth"}
		<p class="font-mono text-xs leading-5 text-muted-foreground">
			Mission Grant: passing or landing here credits +{EARTH_GRANT} CR. Sector {EARTH_INDEX} anchors the ring.
		</p>
	{:else if space.kind === "corner" && (space.corner === "wormhole-alpha" || space.corner === "wormhole-beta")}
		<p class="font-mono text-xs leading-5 text-muted-foreground">
			Warp gate: landing here jumps {WORMHOLE_JUMP} sectors to
			{spaceAt((space.index + WORMHOLE_JUMP) % 28).name}. Warps never chain;
			Wormhole Beta also pays the Earth grant.
		</p>
	{:else if space.kind === "corner"}
		<p class="font-mono text-xs leading-5 text-muted-foreground">
			Landing traps your ship (Sector {BLACK_HOLE_INDEX}). Roll doubles to escape and move, or pay
			{BLACK_HOLE_FUEL_COST} CR fuel. Three failed rolls auto-burn the fuel if affordable.
		</p>
	{:else}
		<p class="font-mono text-xs leading-5 text-muted-foreground">
			Draws from the {space.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"} deck.
			Card moves never collect the Earth grant and never chain.
		</p>
		{#if deckState}
			<p class="font-mono text-xs tabular-nums">
				Deck: {deckState.drawPile.length} in draw pile · {deckState.discardPile.length} discarded
			</p>
		{/if}
	{/if}

	{#if isPurchasable(space)}
		<p class="font-mono text-xs tabular-nums text-muted-foreground">Price: {space.price} CR</p>
	{/if}
	{#if isPurchasable(space)}
		<p class="font-mono text-[11px] leading-4 text-muted-foreground">
			{#if multiplier > 1}
				Late-round escalation active: rent ×{multiplier.toFixed(2)} at round {game?.round}.
			{:else}
				Rent escalates from round {RENT_ESCALATION_START_ROUND} to counter grant inflation.
			{/if}
		</p>
	{/if}
</div>

<style>
	.dossier {
		display: flex;
		flex-direction: column;
		gap: 8px;
		font-variant-numeric: tabular-nums;
	}
	.dossier-head {
		display: flex;
		align-items: baseline;
		gap: 8px;
		padding: 6px 8px;
		border: 1px solid var(--border);
		border-left: 4px solid var(--ribbon);
		border-radius: 6px;
		background: color-mix(in srgb, var(--ribbon) 12%, transparent);
	}
	.badge {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-amber);
		color: var(--signal-amber);
		white-space: nowrap;
	}
	.dossier table tr.current td {
		color: var(--signal-mint);
		font-weight: 700;
	}
	.dossier table td {
		padding: 2px 0;
		border-bottom: 1px dashed rgba(132, 147, 173, 0.2);
	}
</style>
