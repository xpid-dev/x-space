<script lang="ts">
	import type { Holding, Space } from "$lib/engine/types";
	import { SECTOR_RIBBON_TOKEN } from "$lib/engine/board";
	import { ringToCell, tileDisplayName, tileReadout, tileType } from "./geometry";
	import Emblem from "./Emblem.svelte";
	import OwnershipMark from "./OwnershipMark.svelte";
	// Tile visual system lives in a colocated global sheet (ratchet budget;
	// sector-dossier.css precedent — selectors are .tile*-namespaced).
	import "./tile.css";

	let {
		space,
		vertical = false,
		base,
		cellW,
		cellH,
		fx = "none",
		flyby = false,
		holding = null,
		ownerLivery = null,
		rent = null,
		bonus = false,
		buildFx = null,
		inspected = false,
		oninspect = undefined,
	}: {
		space: Space;
		vertical?: boolean;
		/** Smaller cell dimension — drives type/ship scale. */
		base: number;
		cellW: number;
		cellH: number;
		/** 'none' | 'warp-from' | 'warp-to' | 'capture' */
		fx?: string;
		flyby?: boolean;
		/** M2 economy: claim on this tile (null = unowned). */
		holding?: Holding | null;
		/** Owner livery color for the ownership ring + beacons. */
		ownerLivery?: string | null;
		/** Live rent while owned (null when unowned/mortgaged). */
		rent?: number | null;
		/** System Bonus: full color pair held by one commander. */
		bonus?: boolean;
		/** Active build lock-in cue (view FX only). */
		buildFx?: "outpost" | "starbase" | null;
		/** M4: this tile is the open Sector Tactical Dossier subject. */
		inspected?: boolean;
		/** M4 inspector: clicking the tile opens the Sector Tactical Dossier. */
		oninspect?: () => void;
	} = $props();

	const cell = $derived(ringToCell(space.index));
	const isCorner = $derived([0, 7, 14, 21].includes(space.index));
	/** Compact tiles (phone-width cells): tighter type, one-line aliases.
	 *  Every tile keeps its full label set at every viewport (QA-1). */
	const compact = $derived(base < 50);

	const ribbon = $derived.by(() => {
		switch (space.kind) {
			case "earth":
				return "var(--corner-earth)";
			case "wormhole":
				return "var(--corner-wormhole)";
			case "blackhole":
				return "var(--corner-blackhole)";
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
			case "property":
				return SECTOR_RIBBON_TOKEN[space.group];
		}
	});

	const readout = $derived(
		tileReadout(space, compact, holding ? { rent, mortgaged: holding.mortgaged } : null),
	);
	const shortName = $derived(tileDisplayName(space, compact));
	const owned = $derived(holding !== null && !holding.mortgaged);
	const mortgaged = $derived(holding?.mortgaged === true);

	// Typography is fit-derived and legibility-floored at every size: compact
	// tiles fit the *whole* name on one line (aliases keep strings short);
	// roomy tiles stay wrap-friendly via the longest-word fit. Roomy-but-short
	// cells additionally reclaim ribbon/dock space and cap the type into the
	// vertical budget so the stack never slices the ribbon (QA-2).
	const contentW = $derived(vertical ? cellH : cellW);
	const contentH = $derived(vertical ? cellW : cellH);
	const type = $derived(tileType(base, contentW, contentH, shortName, readout));
</script>

<button
	type="button"
	class="tile"
	class:tile-corner={isCorner}
	class:vertical
	class:compact
	class:tile-short={type.short}
	class:tile-nowrap={type.nowrap}
	class:tile-inspected={inspected}
	class:tile-owned={owned}
	class:tile-mortgaged={mortgaged}
	class:tile-bonus={bonus}
	class:fx-warp-from={fx === "warp-from"}
	class:fx-warp-to={fx === "warp-to"}
	class:fx-capture={fx === "capture"}
	data-tile={space.index}
	data-kind={space.kind}
	data-owner={holding?.ownerId ?? ""}
	data-outposts={holding?.outposts ?? 0}
	data-starbase={holding?.starbase ? "1" : "0"}
	data-mortgaged={mortgaged ? "1" : "0"}
	data-bonus={bonus ? "1" : "0"}
	onclick={oninspect}
	style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1}; --sector: {ribbon}; --owner: {ownerLivery ?? "transparent"}; --name-fs: {type.nameFs}px; --micro-fs: {type.microFs}px; --index-fs: {type.indexFs}px;"
>
	<div class="tile-inner">
		<div class="tile-ribbon">
			<span class="tile-index">{String(space.index).padStart(2, "0")}</span>
			<OwnershipMark {holding} livery={ownerLivery ?? undefined} locking={buildFx} {compact} />
			<span class="tile-emblem">
				<Emblem {space} size={type.compact ? type.indexFs : type.indexFs + 2} />
			</span>
		</div>
		<div class="tile-body">
			<span class="tile-name">{shortName}</span>
			<span class="tile-readout">{readout}</span>
		</div>
		<div class="tile-dock" aria-hidden="true">
			{#each [0, 1, 2, 3] as slot (slot)}
				<span class="dock-cell" data-dock={slot}></span>
			{/each}
		</div>
		{#if mortgaged}
			<span class="mortgage-stripes" aria-hidden="true"></span>
		{/if}
		{#if flyby}
			<span class="flyby-badge" aria-hidden="true">+200 CR</span>
		{/if}
	</div>
</button>
