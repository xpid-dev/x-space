<script lang="ts">
	import type { Space } from "$lib/engine/types";
	import { orbitalLabel } from "./geometry";
	import TileEmblem from "./TileEmblem.svelte";
	import { cn } from "$lib/utils";

	/**
	 * One orbital sector plate: colored header ribbon with the two-digit
	 * index + emblem, legible name, price/mechanic readout, and a faint
	 * 2×2 docking-bay hint (ships render in an overlay layer aligned to
	 * the same quadrants).
	 */
	let {
		space,
		row,
		col,
		compact,
		occupied,
		class: className,
	}: {
		space: Space;
		row: number;
		col: number;
		compact: boolean;
		occupied: boolean;
		class?: string;
	} = $props();

	const SECTOR_TOKENS: Record<string, string> = {
		"inner-rock": "var(--sector-inner-rock)",
		"red-frontier": "var(--sector-red-frontier)",
		"asteroid-belt": "var(--sector-asteroid-belt)",
		"jovian-system": "var(--sector-jovian-system)",
		"ringed-sector": "var(--sector-ringed-sector)",
		"ice-giants": "var(--sector-ice-giants)",
		"kuiper-edge": "var(--sector-kuiper-edge)",
		"home-orbit": "var(--sector-home-orbit)",
	};

	function accent(): string {
		if (space.kind === "corner") {
			switch (space.cornerId) {
				case "earth":
					return "var(--corner-earth)";
				case "wormhole-alpha":
				case "wormhole-beta":
					return "var(--corner-wormhole)";
				case "blackhole":
					return "var(--corner-blackhole)";
			}
		}
		if (space.kind === "property") return SECTOR_TOKENS[space.sector] ?? "var(--signal-ion)";
		if (space.kind === "galaxy") return "var(--space-galaxy)";
		return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
	}

	function readout(): string {
		if (space.kind === "property") return `${String(space.price)} CR`;
		switch (space.kind) {
			case "corner":
				switch (space.cornerId) {
					case "earth":
						return "GO · +200 CR";
					case "wormhole-alpha":
						return "WARP → 21";
					case "wormhole-beta":
						return "WARP → 07";
					case "blackhole":
						return "EVENT HORIZON";
				}
				break;
			case "galaxy":
				return "WARP GATE";
			case "card":
				return space.deck === "anomaly" ? "HIGH VARIANCE" : "RESUPPLY";
		}
		return "";
	}

	const accentColor = accent();
	const readoutText = readout();
</script>

<div
	class={cn(
		"tile relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[3px] border border-border bg-surface-elevated",
		occupied && "tile-occupied",
		compact ? "gap-0 px-[2px] pt-[2px]" : "gap-[3px] px-1.5 pt-1",
		className,
	)}
	style="grid-row: {row + 1}; grid-column: {col + 1}; --accent: {accentColor}"
	data-tile={space.index}
>
	<div
		class={cn(
			"flex min-h-0 shrink-0 items-center justify-between gap-1 rounded-[2px] px-1",
			compact ? "h-[30%]" : "h-[24%]",
		)}
		style="background: color-mix(in srgb, var(--accent) 16%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--accent) 45%, transparent)"
	>
		<span
			class={cn("font-mono text-(--accent)", compact ? "text-[7px]" : "text-[9px]")}
			style="letter-spacing: 0.08em"
		>
			{orbitalLabel(space.index)}
		</span>
		<span class={cn("shrink-0", compact ? "size-[30%] max-h-4" : "size-[62%] max-h-5")} style="color: var(--accent)">
			<TileEmblem {space} color="currentColor" />
		</span>
	</div>

	<div class={cn("flex min-h-0 flex-1 flex-col items-center gap-[1px] text-center", compact ? "justify-center" : "justify-start")}>
		<span
			class={cn(
				"font-display font-semibold uppercase leading-[1.05] text-foreground",
				compact ? "text-[6px]" : "text-[9.5px]",
			)}
			style="letter-spacing: 0.04em"
		>
			{space.name}
		</span>
		{#if !compact}
			<span class="font-mono text-[7.5px] text-micro-foreground" style="letter-spacing: 0.1em">
				{readoutText}
			</span>
		{:else if readoutText}
			<span
				class="max-w-full truncate font-mono text-[6.5px] text-micro-foreground"
				style="letter-spacing: 0.06em"
			>
				{readoutText}
			</span>
		{/if}
	</div>

	<!-- 2×2 docking bay hint (desktop/tablet only; compact tiles lack the vertical room) -->
	<div class={compact ? "hidden" : "dock-grid"} aria-hidden="true">
		<i></i><i></i><i></i><i></i>
	</div>
</div>

<style>
	.tile {
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 2px 6px rgba(0, 0, 0, 0.45);
	}
	.tile-occupied {
		border-color: color-mix(in srgb, var(--signal-ion) 55%, var(--border));
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 0 10px color-mix(in srgb, var(--signal-ion) 28%, transparent),
			0 2px 6px rgba(0, 0, 0, 0.45);
	}
	.dock-grid {
		position: absolute;
		left: 10%;
		right: 10%;
		bottom: 3%;
		height: 36%;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		place-items: center;
		opacity: 0.5;
	}
	.dock-grid i {
		width: 3px;
		height: 3px;
		border-radius: 9999px;
		background: var(--border-strong);
	}
</style>