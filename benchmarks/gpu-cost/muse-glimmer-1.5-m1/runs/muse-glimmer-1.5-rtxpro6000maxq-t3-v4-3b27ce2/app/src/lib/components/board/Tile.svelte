<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";
	import SpaceEmblem from "./SpaceEmblem.svelte";

	let {
		space,
		ships,
		flyingPlayerId,
		row,
		col,
	}: {
		space: Space;
		ships: Player[];
		flyingPlayerId: number | null;
		row: number;
		col: number;
	} = $props();

	const ribbon = $derived(
		space.kind === "property"
			? `var(--sector-${space.group})`
			: space.kind === "galaxy"
				? "var(--space-galaxy)"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)"
					: space.corner === "earth"
						? "var(--corner-earth)"
						: space.corner === "black-hole"
							? "var(--corner-blackhole)"
							: "var(--corner-wormhole)",
	);
	const priceLabel = $derived(
		space.kind === "property" || space.kind === "galaxy" ? `${space.price} CR` : "",
	);
	const indexLabel = $derived(String(space.id).padStart(2, "0"));
</script>

<div
	data-testid="tile-{space.id}"
	class="tile"
	style="grid-row: {row + 1}; grid-column: {col + 1}; --ribbon: {ribbon}"
>
	<div class="tile-head">
		<span class="tile-index">{indexLabel}</span>
		<SpaceEmblem {space} />
	</div>
	<div class="tile-name">{space.name}</div>
	{#if space.kind === "card"}<div class="tile-short">{space.deck === "anomaly" ? "ANOMALY" : "SUBSPACE"}</div>{/if}
	{#if priceLabel}
		<div class="tile-price">{priceLabel}</div>
	{:else if space.kind === "card"}
		<div class="tile-price">{space.deck === "anomaly" ? "EVENT DECK" : "DECK"}</div>
	{:else if space.kind === "corner" && space.corner === "earth"}
		<div class="tile-price">+200 CR</div>
	{/if}
	<div class="dock" role="group" aria-label="Docking bay for {space.name}">
		{#each ships as ship (ship.id)}
			<ShipToken player={ship} flying={flyingPlayerId === ship.id} />
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
		min-height: 0;
		padding: 3px 4px 4px;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		border-top: 3px solid var(--ribbon);
		border-radius: 6px;
		overflow: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 3px 8px rgba(0, 0, 0, 0.55);
	}
	.tile-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		min-height: 0;
	}
	.tile-index {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.1em;
		color: var(--micro-foreground);
		font-variant-numeric: tabular-nums;
	}
	.tile-name {
		font-size: clamp(8px, 1.15vw, 12px);
		font-weight: 700;
		line-height: 1.15;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		overflow-wrap: break-word;
	}
	.tile-short {
		display: none;
		font-size: 8px;
		font-weight: 700;
		text-transform: uppercase;
		line-height: 1.15;
	}
	.tile-price {
		font-family: var(--font-mono);
		font-size: clamp(8px, 1vw, 11px);
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
	}
	.dock {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		flex: 1;
		min-height: 18px;
		margin-top: 2px;
	}
	@media (max-width: 520px) {
		.tile {
			padding: 2px 3px 3px;
		}
		.tile-name {
			font-size: 7px;
		}
		.tile-short {
			display: block;
			font-size: 7px;
		}
		.tile-name:has(+ .tile-short) {
			display: none;
		}
		.tile-price {
			font-size: 7px;
		}
		.dock {
			min-height: 14px;
		}
	}
</style>
