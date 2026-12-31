<script lang="ts">
	import type { Space } from "$lib/engine/types";
	import { DOCK_SLOTS } from "./geometry";
	import { emblemForSpace } from "../icons/emblems";
	import Emblem from "../icons/Emblem.svelte";

	let { space, compact = false }: { space: Space; compact?: boolean } = $props();

	function ribbonColor(s: Space): string {
		switch (s.kind) {
			case "corner":
				if (s.cornerKind === "earth") return "var(--corner-earth)";
				if (s.cornerKind === "wormhole") return "var(--corner-wormhole)";
				return "var(--corner-blackhole)";
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return s.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
			case "property":
				return `var(--sector-${s.sector})`;
		}
	}

	function readout(s: Space): string {
		switch (s.kind) {
			case "property":
				return `${s.price} CR`;
			case "corner":
				if (s.cornerKind === "earth") return "+200 CR";
				if (s.cornerKind === "wormhole") return "WARP 14";
				return "EVENT HORIZON";
			case "galaxy":
				return "WARP GATE";
			case "card":
				return s.deck === "anomaly" ? "ANOMALY DECK" : "SUBSPACE DECK";
		}
	}

	/** Compact cells fold the key readout into the index ribbon so the
	 *  docking bay keeps a clean band: `05·240`, `00·+200`. */
	function ribbonSuffix(s: Space): string {
		if (!compact) return "";
		if (s.kind === "property") return `·${s.price}`;
		if (s.kind === "corner" && s.cornerKind === "earth") return "·+200";
		return "";
	}
</script>

<div
	class="tile"
	class:compact
	class:corner={space.kind === "corner"}
	data-index={space.index}
	data-kind={space.kind}
	style="--ribbon: {ribbonColor(space)}"
>
	<div class="tile-ribbon">
		<span class="tile-index">{String(space.index).padStart(2, "0")}{ribbonSuffix(space)}</span>
		<Emblem kind={emblemForSpace(space)} size={compact ? 11 : 15} />
	</div>
	<div class="tile-body">
		<span class="tile-name">{space.name}</span>
		{#if !compact}
			<span class="tile-readout">{readout(space)}</span>
		{/if}
	</div>
	<div class="tile-dock" aria-hidden="true">
		{#each DOCK_SLOTS as slot (slot.fx + "-" + slot.fy)}
			<i class="dock-dot" style="left: {slot.fx * 100}%; top: {slot.fy * 100}%"></i>
		{/each}
	</div>
</div>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background:
			linear-gradient(168deg, rgba(233, 238, 251, 0.045) 0%, rgba(233, 238, 251, 0) 34%),
			linear-gradient(180deg, var(--surface-elevated) 0%, var(--card) 100%);
		border: 1px solid var(--border);
		border-radius: 3px;
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 2px 6px rgba(0, 0, 0, 0.45);
	}

	.tile.corner {
		background:
			linear-gradient(168deg, rgba(233, 238, 251, 0.06) 0%, rgba(233, 238, 251, 0) 40%),
			linear-gradient(180deg, color-mix(in srgb, var(--ribbon) 10%, var(--surface-elevated)) 0%, var(--card) 100%);
		border-color: color-mix(in srgb, var(--ribbon) 38%, var(--border));
	}

	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		padding: max(1px, calc(var(--cell-h) * 0.02)) max(2px, calc(var(--cell-w) * 0.05));
		color: var(--ribbon);
		background:
			linear-gradient(90deg, color-mix(in srgb, var(--ribbon) 26%, transparent), color-mix(in srgb, var(--ribbon) 8%, transparent));
		border-bottom: 1px solid color-mix(in srgb, var(--ribbon) 45%, transparent);
	}

	.tile-index {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: max(7px, calc(var(--cell-h) * 0.13));
		letter-spacing: 0.1em;
		line-height: 1.2;
	}

	.tile-ribbon :global(svg) {
		flex: none;
		opacity: 0.95;
	}

	.tile-body {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		align-items: center;
		/* Top-aligned: the bottom ~32% of the cell is the reserved 2×2 docking
		   bay (see DOCK_SLOTS), so copy never collides with ship tokens. */
		justify-content: flex-start;
		gap: max(1px, calc(var(--cell-h) * 0.015));
		padding: max(1px, calc(var(--cell-h) * 0.03)) max(2px, calc(var(--cell-w) * 0.05)) 0;
		text-align: center;
		min-height: 0;
		overflow: hidden;
	}

	.tile-name {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: min(13px, max(7px, calc(var(--cell-w) * 0.115)));
		line-height: 1.16;
		letter-spacing: 0.02em;
		color: var(--foreground);
		/* Long sector names on narrow tiles break typographically
		   (lang="en" hyphenation), never mid-glyph gibberish. */
		hyphens: auto;
		overflow-wrap: break-word;
	}

	/* Phone-class cells: one size up, tracking zeroed — 7px + tracking reads
	   as loose/gappy glyph bearings at arm's length. */
	.tile.compact .tile-name {
		font-size: 8px;
		letter-spacing: 0;
	}

	.tile-readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: min(10px, max(6px, calc(var(--cell-w) * 0.085)));
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		white-space: nowrap;
		max-width: 100%;
		overflow: hidden;
	}

	.tile-dock {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.dock-dot {
		position: absolute;
		width: max(2px, calc(var(--cell-w) * 0.03));
		height: max(2px, calc(var(--cell-w) * 0.03));
		transform: translate(-50%, -50%);
		border-radius: 50%;
		background: rgba(132, 147, 173, 0.4);
	}
</style>