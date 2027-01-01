<script lang="ts">
	import type { Player, Space } from "$lib/engine/types.js";
	import { HULL_COLORS, SECTOR_COLORS } from "./hulls.js";
	import ShipToken from "./ShipToken.svelte";
	import SpaceEmblem from "./SpaceEmblem.svelte";

	let {
		space,
		occupants,
		activePlayerId,
		displayPosition,
		row,
		col,
		wide = false,
		hoppingPlayerId = null,
		arrivingPlayerId = null,
	}: {
		space: Space;
		occupants: Player[];
		activePlayerId: number;
		displayPosition: (playerId: number) => number;
		row: number;
		col: number;
		wide?: boolean;
		hoppingPlayerId?: number | null;
		arrivingPlayerId?: number | null;
	} = $props();

	const ribbon = $derived(
		space.kind === "property"
			? SECTOR_COLORS[space.group]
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
	const readout = $derived(
		space.kind === "property" || space.kind === "galaxy"
			? `${space.price} CR`
			: space.kind === "corner"
				? space.corner === "earth"
					? "+200 CR"
					: space.corner === "black-hole"
						? "TRAP"
						: "WARP"
				: space.deck.toUpperCase(),
	);
</script>

<div
	class="tile"
	class:wide
	data-testid="board-tile"
	data-space={space.index}
	style="grid-row: {row}; grid-column: {col}; --ribbon: {ribbon}"
>
	<div class="text">
		<div class="ribbon">
			<span class="font-mono" data-testid="tile-index">{String(space.index).padStart(2, "0")}</span>
			<span class="emblem"><SpaceEmblem {space} /></span>
		</div>
		<p class="name">{space.name}</p>
		<p class="readout font-mono">{readout}</p>
	</div>
	<div class="dock">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const occupant = occupants.find((p) => p.id === slot)}
			<div class="dock-cell">
				{#if occupant}
					<!-- Keyed by display position so each hop remounts the token
					     and replays the Z-lift/banking animation. -->
					{#key displayPosition(occupant.id)}
						<ShipToken
							hull={occupant.hull}
							color={HULL_COLORS[occupant.hull]}
							playerId={occupant.id}
							position={displayPosition(occupant.id)}
							active={occupant.id === activePlayerId}
							hopping={hoppingPlayerId === occupant.id}
							arriving={arrivingPlayerId === occupant.id}
						/>
					{/key}
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		border-top: 3px solid var(--ribbon);
		border-radius: 4px;
		padding: 3px 4px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.45);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		color: var(--ribbon);
		font-size: 10px;
		line-height: 1;
	}
	.emblem { display: block; width: 18px; height: 18px; flex: none; }
	.text {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-width: 0;
	}
	.name {
		font-size: clamp(8px, 1.1vw, 12px);
		font-weight: 600;
		line-height: 1.15;
		margin-top: 3px;
		display: -webkit-box;
		line-clamp: 3;
		-webkit-line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: break-word;
	}
	/* Landscape tiles (4 columns): text block beside a compact 2x2 dock,
	   so two-word names get the full tile width instead of a 44px column. */
	/* Budget for a ~42px-tall, ~80px-wide tile: text block (ribbon 10px +
	   two 8px name lines + 8px readout) beside a 22px 2x2 dock. The longest
	   word ("Transmission", ~49px at 8px) fits the ~51px text column. */
	.tile.wide {
		flex-direction: row;
		align-items: stretch;
		gap: 3px;
		padding: 1px 2px;
	}
	.tile.wide .text { justify-content: center; }
	/* Never let the flex column shrink the name/readout below their content:
	   a shrunk -webkit-box name clips its second line. */
	.tile.wide .ribbon,
	.tile.wide .name,
	.tile.wide .readout { flex: none; }
	.tile.wide .ribbon { font-size: 8px; }
	.tile.wide .name {
		font-size: 8px;
		line-height: 1;
		margin-top: 1px;
		line-clamp: 3;
		-webkit-line-clamp: 3;
	}
	.tile.wide .readout { font-size: 8px; margin-top: 0; line-height: 1.1; }
	.tile.wide .emblem { width: 10px; height: 10px; }
	.tile.wide .dock {
		flex: 0 0 28px;
		margin-top: 0;
		min-height: 0;
		gap: 1px;
	}
	.tile.wide :global(.ship-token) { min-width: 0; min-height: 0; }
	.readout { font-size: clamp(8px, 1vw, 11px); color: var(--muted-foreground); margin-top: 1px; }
	.dock {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		margin-top: auto;
		min-height: 28px;
	}
	.dock-cell {
		display: grid;
		place-items: center;
		background: rgba(6, 10, 19, 0.55);
		border: 1px solid var(--border);
		border-radius: 3px;
		min-width: 0;
		min-height: 0;
		perspective: 80px;
	}
	@media (max-width: 560px) {
		.tile { padding: 2px 3px; }
		.emblem { width: 13px; height: 13px; }
		.ribbon { font-size: 9px; }
		.name { font-size: 8px; line-height: 1.05; margin-top: 2px; }
		.readout { font-size: 8px; }
		.dock { min-height: 18px; gap: 1px; }
	}
</style>
