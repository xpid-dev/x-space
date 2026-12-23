<script lang="ts">
	import { Atom, Earth, Orbit, Radio, X, Zap } from "@lucide/svelte";
	import { BOARD } from "$lib/engine/board";
	import { DECK_LABELS } from "$lib/engine/cards";
	import {
		BLACK_HOLE_FUEL_COST,
		BLACK_HOLE_MAX_TURNS,
		EARTH_GRANT,
	} from "$lib/engine/game";
	import {
		GALAXY_PRICE,
		GALAXY_RENT,
		computeRent,
		ownsFullPair,
		outpostCost,
		pressureMultiplier,
		PRESSURE_START_ROUND,
		PRESSURE_STEP,
		starbaseCost,
		upgradeLevel,
	} from "$lib/engine/economy";
	import { gameStore } from "$lib/stores/game.svelte";
	import { GROUP_COLORS, GROUP_LABELS, shipColor } from "$lib/components/board/visuals";
	import type { PropertySpace } from "$lib/engine/types";

	/**
	 * The Property Inspector (M4): a read-only "sector scan" of any ring tile —
	 * full rent table, upgrade ladder, owner, and the live Sector Pressure
	 * multiplier. It never touches the turn: no phase reads, no dialogs, and
	 * the board stays fully playable while it is open.
	 */
	const index = $derived(gameStore.inspectedIndex);
	const game = $derived(gameStore.game);
	const open = $derived(index !== null && game !== null);
	const space = $derived(index !== null ? BOARD[index] : null);

	const property = $derived(space?.kind === "property" ? (space as PropertySpace) : null);
	const owner = $derived(index !== null && game ? game.owners[index] : undefined);
	const ownerPlayer = $derived(
		owner !== undefined && game ? game.players[owner] : undefined,
	);
	const level = $derived(index !== null && game ? upgradeLevel(game, index) : 0);
	const mortgaged = $derived(
		index !== null && game ? game.mortgaged[index] === true : false,
	);
	const pressure = $derived(game ? pressureMultiplier(game) : 1);

	// Current rent from a rival's seat — the canonical computeRent, never a
	// re-derived formula. Unowned tiles have no rival perspective.
	const rivalId = $derived(
		owner !== undefined && game ? (owner + 1) % game.players.length : -1,
	);
	const currentRent = $derived(
		index !== null && game && rivalId >= 0 ? computeRent(game, index, rivalId) : 0,
	);
	const hasFullPair = $derived(
		property !== null && owner !== undefined && game
			? ownsFullPair(game, owner, property.colorGroup)
			: false,
	);
	const canStarbase = $derived(
		property !== null && owner !== undefined && game && level === 3
			? ownsFullPair(game, owner, property.colorGroup)
			: false,
	);

	/** "×1.75" / "×2.5" — trims trailing zeros without locale drift. */
	function formatMultiplier(value: number): string {
		return `×${Number(value.toFixed(2)).toString()}`;
	}

	const RENT_TIER_LABELS: readonly string[] = [
		"Base",
		"1 Outpost",
		"2 Outposts",
		"3 Outposts / Starbase",
	];

	// Escape closes the scan (while it is open); listener cleaned up on close.
	$effect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") gameStore.closeInspector();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});
</script>

{#if open && space && index !== null && game}
	<aside
		class="inspector"
		data-testid="tile-inspector"
		aria-label={`${space.name} — sector scan`}
	>
		<header class="inspector-head">
			<div class="inspector-headline">
				<p class="inspector-kicker">Sector scan</p>
				<h2 class="inspector-name" data-testid="inspector-name">{space.name}</h2>
			</div>
			<button
				type="button"
				class="inspector-close"
				onclick={gameStore.closeInspector}
				aria-label="Close inspector"
				data-testid="inspector-close"
			>
				<X class="size-4" aria-hidden="true" />
			</button>
		</header>

		{#if property}
			{@const group = property.colorGroup}
			<p class="inspector-group">
				<span class="inspector-chip" style="background: {GROUP_COLORS[group]}"
					aria-hidden="true"></span>
				{GROUP_LABELS[group]} · {property.price}₡
			</p>

			<p class="inspector-owner" data-testid="inspector-owner">
				{#if ownerPlayer}
					<span
						class="inspector-owner-dot"
						style="--ship: {shipColor(ownerPlayer.color, ownerPlayer.id)}"
						aria-hidden="true"></span>
					Held by {ownerPlayer.name}
					{#if mortgaged}
						<span class="inspector-mortgaged" data-testid="inspector-mortgaged">
							MORTGAGED — no rent
						</span>
					{/if}
				{:else}
					<span class="inspector-unclaimed" data-testid="inspector-unclaimed">
						Unclaimed — open to any pilot
					</span>
				{/if}
			</p>

			<table class="inspector-rent" data-testid="inspector-rent">
				<thead>
					<tr>
						<th scope="col">Tier</th>
						<th scope="col">Rent</th>
					</tr>
				</thead>
				<tbody>
					{#each property.rentTiers as tier, tierIndex (tierIndex)}
						<tr
							class:inspector-rent--current={tierIndex === Math.min(level, 3)}
							data-testid={`inspector-rent-${tierIndex}`}
						>
							<th scope="row">{RENT_TIER_LABELS[tierIndex]}</th>
							<td>{tier}₡{hasFullPair ? " ×2 pair" : ""}</td>
						</tr>
					{/each}
				</tbody>
			</table>

			<p class="inspector-current" data-testid="inspector-current-rent">
				{#if mortgaged}
					Mortgaged — collects nothing until the debt is cleared.
				{:else if currentRent > 0}
					Rent due now: <strong>{currentRent}₡</strong>
					{#if hasFullPair}<span class="inspector-bonus">full-pair ×2</span>{/if}
					{#if pressure > 1}<span class="inspector-bonus">pressure {formatMultiplier(pressure)}</span>{/if}
				{:else}
					No rent due at this tier.
				{/if}
			</p>

			<p class="inspector-build" data-testid="inspector-build">
				{#if level >= 4}
					Starbase complete — the crown of the line.
				{:else if level < 3}
					Next: Outpost {level + 1}/3 for {outpostCost(index)}₡.
				{:else if canStarbase}
					Outposts maxed — Starbase ready for {starbaseCost(index)}₡.
				{:else}
					Outposts maxed — the Starbase needs the full color pair.
				{/if}
			</p>

		{:else if space.kind === "galaxy"}
			<p class="inspector-group">Warp Gate · {GALAXY_PRICE}₡</p>
			<p class="inspector-owner" data-testid="inspector-owner">
				{#if ownerPlayer}
					<span
						class="inspector-owner-dot"
						style="--ship: {shipColor(ownerPlayer.color, ownerPlayer.id)}"
						aria-hidden="true"></span>
					Held by {ownerPlayer.name}
					{#if mortgaged}
						<span class="inspector-mortgaged">MORTGAGED — no rent</span>
					{/if}
				{:else}
					<span class="inspector-unclaimed">Unclaimed — open to any pilot</span>
				{/if}
			</p>
			<table class="inspector-rent" data-testid="inspector-rent">
				<tbody>
					{#each GALAXY_RENT as rent, count (count)}
						<tr data-testid={`inspector-rent-${count}`}>
							<th scope="row">{count + 1} galaxy{count > 0 ? "s" : ""} held</th>
							<td>{rent}₡</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="inspector-current" data-testid="inspector-current-rent">
				{#if mortgaged}
					Mortgaged — collects nothing until the debt is cleared.
				{:else if currentRent > 0}
					Rent due now: <strong>{currentRent}₡</strong>
					{#if pressure > 1}<span class="inspector-bonus">pressure {formatMultiplier(pressure)}</span>{/if}
				{:else}
					The owner controls no galaxies yet.
				{/if}
			</p>

		{:else if space.kind === "earth"}
			<p class="inspector-copy">
				<Earth class="inspector-space-icon" aria-hidden="true" />
				Mission Control payroll: collect <strong>{EARTH_GRANT}₡</strong> every time a
				ship passes or lands here. The grant never stops — Sector Pressure makes
				everyone else's rents climb instead.
			</p>

		{:else if space.kind === "wormhole"}
			<p class="inspector-copy">
				<Orbit class="inspector-space-icon" aria-hidden="true" />
				{space.index === 7
					? "Landing here warps the ship 14 spaces forward to Wormhole Beta — half the ring, one slipspace hop."
					: "Landing here warps the ship 14 spaces forward to Wormhole Alpha — and the hop crosses Earth, paying the Mission Grant."}
			</p>

		{:else if space.kind === "blackhole"}
			<p class="inspector-copy">
				<Atom class="inspector-space-icon" aria-hidden="true" />
				The Event Horizon traps any ship that lands here. Escape by rolling doubles,
				paying {BLACK_HOLE_FUEL_COST}₡ fuel, or burning a kept Escape Thrusters card.
				On trapped turn {BLACK_HOLE_MAX_TURNS} the fuel is paid automatically — or
				becomes a debt you must settle.
			</p>

		{:else if space.kind === "card"}
			<p class="inspector-copy">
				{#if space.deck === "cosmicAnomaly"}
					<Zap class="inspector-space-icon" aria-hidden="true" />
				{:else}
					<Radio class="inspector-space-icon" aria-hidden="true" />
				{/if}
				Landing here draws from the <strong>{DECK_LABELS[space.deck]}</strong> deck —
				{space.deck === "cosmicAnomaly"
					? "gravity surges, solar flares, windfalls, and the Black Hole's whims."
					: "dividends, fees, repairs, and keepable Escape Thrusters."}
				The draw settles the landing where your ship ends up.
			</p>
		{/if}

		{#if pressure > 1 && (property || space.kind === "galaxy")}
			<p class="inspector-pressure" data-testid="inspector-pressure">
				Sector Pressure {formatMultiplier(pressure)} — every rent climbs
				+{Math.round(PRESSURE_STEP * 100)}% per round from round {PRESSURE_START_ROUND}.
			</p>
		{/if}
	</aside>
{/if}