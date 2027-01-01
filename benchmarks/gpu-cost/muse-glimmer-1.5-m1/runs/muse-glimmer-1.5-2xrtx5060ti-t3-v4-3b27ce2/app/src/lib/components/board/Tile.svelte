<script lang="ts">
	import { SECTOR_COLOR_VARS } from "$lib/engine/board.js";
	import type { Player, Space } from "$lib/engine/types.js";
	import Emblem from "./Emblem.svelte";
	import ShipToken from "./ShipToken.svelte";

	interface Props {
		col: number;
		row: number;
		space: Space;
		playersHere: Player[];
		visualPositions: Record<number, number>;
		activePlayerId: number;
		hoppingPlayerId: number | null;
		effect?: "warp" | "black-hole" | "earth" | null;
	}
	let { col, row, space, playersHere, visualPositions, activePlayerId, hoppingPlayerId, effect = null }: Props = $props();

	const ribbon = $derived(
		space.kind === "property"
			? (SECTOR_COLOR_VARS[space.group] ?? "var(--border-strong)")
			: space.kind === "corner"
				? space.corner === "earth"
					? "var(--corner-earth)"
					: space.corner === "black-hole"
						? "var(--corner-blackhole)"
						: "var(--corner-wormhole)"
				: space.kind === "galaxy"
					? "var(--space-galaxy)"
					: space.kind === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)",
	);
	// Ribbon right slot: price for properties, group for galaxies, kind
	// otherwise. Keeping the readout in the ribbon (not a stacked row)
	// leaves the dock room.
	const ribbonRight = $derived(
		space.kind === "property" ? `${space.price} CR` : space.kind === "galaxy" ? space.group : space.kind,
	);
	// Dock in a stable 2x2 order by player id, capped at 4. Always fill all
	// four cells: occupied cells get a token, the rest stay dashed slots so
	// the bay reads as 2x2 even with 1-2 ships aboard.
	const docked = $derived(
		playersHere
			.filter((p) => visualPositions[p.id] === space.index)
			.sort((a, b) => a.id - b.id)
			.slice(0, 4),
	);
	const dockCells: Array<Player | null> = $derived(
		Array.from({ length: 4 }, (_, i) => docked[i] ?? null),
	);
</script>

<section
	class="tile"
	data-space={space.index}
	data-kind={space.kind}
	data-effect={effect ?? ""}
	style="grid-column: {col}; grid-row: {row}; --ribbon: {ribbon}"
	aria-label="Sector {space.index}: {space.name}"
>
	<div class="ribbon">
		<span class="index">{String(space.index).padStart(2, "0")}</span>
		<span class="kind">{ribbonRight}</span>
	</div>
	<div class="meta">
		<div class="emblem-wrap"><Emblem {space} /></div>
		<h3 class="name" title={space.name}>{space.name}</h3>
	</div>
	<div class="dock" aria-hidden={docked.length === 0}>
		{#each dockCells as player, slot (player?.id ?? `empty-${slot}`)}
			{#if player}
				<ShipToken {player} position={space.index} active={player.id === activePlayerId} hopping={hoppingPlayerId === player.id} trapped={player.inBlackHole && space.index === 14} />
			{:else}
				<span class="dock-slot"></span>
			{/if}
		{/each}
	</div>
	{#if effect === "warp"}<span class="fx fx-warp" aria-hidden="true"></span>{/if}
	{#if effect === "black-hole"}<span class="fx fx-blackhole" aria-hidden="true"></span>{/if}
	{#if effect === "earth"}<span class="fx fx-earth" aria-hidden="true">+200 CR</span>{/if}
</section>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 2px;
		min-width: 0;
		min-height: 0;
		padding: 3px 5px;
		background: linear-gradient(160deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 4px 10px rgba(0, 0, 0, 0.5);
		overflow: hidden;
	}
	.ribbon {
		flex: none;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 4px;
		height: 13px;
		padding: 0 5px;
		background: var(--ribbon);
		color: #060a13;
		border-radius: 3px;
	}
	.index {
		font-family: "Spline Sans Mono", monospace;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.kind {
		font-family: "Spline Sans Mono", monospace;
		font-size: 7px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	/* Single compact header row so the dock (flex:1) keeps the bulk of a
	   ~100px tile instead of being starved by stacked emblem/name/readout. */
	.meta {
		flex: none;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 0;
		min-width: 0;
	}
	.emblem-wrap {
		flex: none;
		width: 14px;
		height: 14px;
		color: var(--ribbon);
	}
	.name {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 0;
		font-size: clamp(9px, 1.1vw, 12px);
		font-weight: 600;
		line-height: 1.1;
		/* Wrap at word boundaries (long names take a second line) rather
		   than ellipsizing: the dock, not the label, owns the height. */
		white-space: normal;
		overflow-wrap: normal;
	}
	.dock {
		flex: 1 1 auto;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
		gap: 2px;
	}
	.dock-slot {
		border: 1px dashed rgba(132, 147, 173, 0.25);
		border-radius: 3px;
	}
	.fx {
		position: absolute;
		inset: 0;
		pointer-events: none;
		border-radius: 6px;
	}
	.fx-warp {
		box-shadow: inset 0 0 0 2px var(--signal-violet), inset 0 0 18px rgba(143, 123, 255, 0.6);
		animation: warp-pulse 850ms ease-out;
	}
	.fx-blackhole {
		box-shadow: inset 0 0 0 2px var(--signal-crimson), inset 0 0 18px rgba(255, 92, 119, 0.6);
		animation: warp-pulse 800ms ease-out;
	}
	.fx-earth {
		display: flex;
		align-items: flex-start;
		justify-content: center;
		padding-top: 22px;
		font-family: "Spline Sans Mono", monospace;
		font-weight: 700;
		color: var(--signal-mint);
		text-shadow: 0 0 8px rgba(79, 227, 165, 0.8);
		animation: earth-rise 700ms ease-out forwards;
	}
	@keyframes warp-pulse {
		0% { opacity: 0; transform: scale(0.9); }
		30% { opacity: 1; }
		100% { opacity: 0; transform: scale(1.05); }
	}
	@keyframes earth-rise {
		0% { opacity: 0; transform: translateY(10px); }
		30% { opacity: 1; }
		100% { opacity: 0; transform: translateY(-14px); }
	}
	@media (max-width: 640px) {
		.tile { padding: 2px 3px; gap: 1px; }
		.ribbon { height: 10px; padding: 0 3px; }
		.ribbon .index { font-size: 8px; }
		.emblem-wrap { display: none; }
		/* 41px tiles cannot fit index + price; sector number only. */
		.kind { display: none; }
		.name { font-size: 6px; line-height: 1.05; }
	}
	@media (prefers-reduced-motion: reduce) {
		.fx { animation: none; }
	}
</style>
