<script lang="ts">
	import { PopoverContent, PopoverTrigger, Root as PopoverRoot } from "$lib/components/ui/popover";
	import type { GameState, Player, Space } from "$lib/engine/types";
	import type { FlybyFx, WarpFx } from "$lib/view/fx";
	import { cn } from "$lib/utils";
	import PropertyInspector from "./PropertyInspector.svelte";
	import ShipIcon from "./ShipIcon.svelte";

	interface Props {
		space: Space;
		/** Players displayed on this tile (animation-aware positions). */
		occupants: Player[];
		activePlayerId: number;
		/** 1-based grid column / row for placement. */
		col: number;
		row: number;
		/** Full game state for the Property Inspector (read-only). */
		state?: GameState;
		/** Enhanced Visuals master switch; all FX below are gated on it. */
		enhanced?: boolean;
		warpFx?: WarpFx | null;
		flyby?: FlybyFx | null;
		/** This tile was stepped through in the current roll's trail. */
		inTrail?: boolean;
		/** A ship is trapped in the Event Horizon (space 14 only). */
		blackHoleActive?: boolean;
		/** Ownership/development snapshot for this space, if owned. */
		tileInfo?: {
			ownerId: number;
			tier: number;
			mortgaged: boolean;
			rent: number;
			ownerColor: string;
			ownerName: string;
		};
	}

	let { space, occupants, activePlayerId, col, row, tileInfo, state, enhanced = false, warpFx = null, flyby = null, inTrail = false, blackHoleActive = false }: Props = $props();

	const isWarpEndpoint = $derived(
		warpFx !== null && (warpFx.from === space.index || warpFx.to === space.index),
	);

	const isCorner = $derived(space.kind === "corner");
	const isActiveHere = $derived(occupants.some((p) => p.id === activePlayerId));

	function colorBarClass(): string {
		if (space.kind === "property") return "";
		if (space.kind === "galaxy") return "bg-fuchsia-400";
		if (space.kind === "card") return "bg-amber-300";
		return "";
	}
</script>

<PopoverRoot>
	<!-- PopoverTrigger renders the <button> root itself, and that button is
	     the grid item — grid placement must live here, not on the inner
	     div, or auto-placement fills the 8×8 grid row-major in SPACES
	     order instead of the perimeter mapping from geometry.ts. -->
	<!-- The inner div fills the trigger button. -->
	<PopoverTrigger
		class="flex h-full min-h-0 w-full min-w-0"
		style="grid-column: {col}; grid-row: {row};"
		aria-label="Inspect {space.name}"
	>
	<div
		class={cn(
			// Phones: shave padding/bar height so vertical names (10–11px) fit
			// inside the tile instead of clipping at its edges. h-full fills
			// the trigger button so every tile matches its grid cell.
			// w-full: as a flex child of the trigger button it otherwise
			// shrinks to content width instead of filling the grid cell.
			"relative flex h-full w-full min-h-0 min-w-0 cursor-pointer flex-col overflow-hidden border border-border/70 p-0.5 text-left sm:p-2",
		isCorner ? "bg-card/90" : "bg-background/70",
		isActiveHere && "ring-2 ring-primary/80",
		enhanced && inTrail && "fx-trail",
		enhanced && isWarpEndpoint && "fx-warp-host",
		tileInfo?.mortgaged && "opacity-60 saturate-50",
	)}
	style={tileInfo ? `box-shadow: inset 0 0 0 3px ${tileInfo.ownerColor};` : undefined}
	data-space={space.index}
	data-space-name={space.name}
	data-owner={tileInfo?.ownerId}
	data-tier={tileInfo?.tier}
	data-mortgaged={tileInfo?.mortgaged ? "true" : undefined}
	aria-label={space.name}
>
	{#if enhanced && isWarpEndpoint && warpFx}
		<span
			class="fx-warp-flash pointer-events-none absolute inset-0 z-10"
			data-testid="warp-flash"
			data-space={space.index}
			aria-hidden="true"
		></span>
	{/if}
	{#if enhanced && blackHoleActive && space.index === 14}
		<span
			class="fx-vortex pointer-events-none absolute inset-0 z-0"
			data-testid="black-hole-vortex"
			aria-hidden="true"
		></span>
	{/if}
	{#if enhanced && flyby && space.index === 0}
		<span class="fx-flyby-badge" data-testid="earth-flyby-badge" aria-hidden="true">
			+{flyby.amount} CR
		</span>
	{/if}
	{#if tileInfo}
		<span
			class="absolute top-0.5 right-0.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-background text-[9px] font-black text-black shadow sm:h-5 sm:w-5"
			style="background-color: {tileInfo.ownerColor};"
			title="Owned by {tileInfo.ownerName}"
			aria-label="Owned by {tileInfo.ownerName}"
		>
			{tileInfo.ownerName.charAt(0)}
		</span>
	{/if}
	{#if space.kind === "property"}
		<div class="h-1 shrink-0 rounded-sm border-t-4 sm:h-1.5" style="border-color: {space.color};"></div>
	{:else if space.kind !== "corner"}
		<div class="h-1 shrink-0 rounded-sm {colorBarClass()} sm:h-1.5"></div>
	{/if}

	<div class="flex min-h-0 w-full min-w-0 flex-1 flex-col items-stretch justify-center gap-0.5 max-sm:px-0 max-sm:pt-0 sm:px-0.5 sm:pt-1 text-center">
		<!-- Phones: tall, narrow tiles run the name vertically (writing-mode)
			 at a legible 10–12px — the token grid below collapses when empty,
			 giving the name the full tile height instead of cramping at 8px. -->
		<span
			class={cn(
				// min-h-0 (not shrink-0): on phones the vertical name must shrink
				// to the tile's height so it wraps into columns instead of
				// overflowing and clipping its terminal letters.
				// w-full: in vertical writing mode this is the inline size,
				// giving two-word names room to wrap into a second column
				// instead of clipping it (Wormhole Alpha/Beta).
				"min-h-0 w-full min-w-0 font-bold leading-snug uppercase sm:tracking-wide",
				space.name.length > 12 ? "text-[8px]" : space.name.length > 8 ? "text-[10px]" : "text-xs",
				space.name.length > 18
					? "max-sm:text-[9px] max-sm:leading-[1.15] max-sm:[writing-mode:vertical-rl]"
					: space.name.length > 12
						? "max-sm:text-[10px] max-sm:leading-[1.15] max-sm:[writing-mode:vertical-rl]"
						: "max-sm:text-[11px] max-sm:leading-[1.15] max-sm:[writing-mode:vertical-rl]",
			)}
		>
			{space.name}
		</span>
		{#if tileInfo && !tileInfo.mortgaged}
			<span class="text-[10px] leading-none font-mono text-emerald-300">rent ¢{tileInfo.rent}</span>
		{:else if space.kind === "property"}
			<span class="text-[10px] leading-none text-muted-foreground">¢{space.price}</span>
		{:else if space.kind === "galaxy"}
			<span class="text-[10px] leading-none text-muted-foreground">¢{space.price}</span>
		{:else if space.kind === "corner"}
			<span class="hidden line-clamp-3 text-[10px] leading-tight text-muted-foreground sm:block">{space.tagline}</span>
		{:else}
			<span class="text-[10px] leading-none text-muted-foreground sm:block">
				{space.deck === "anomaly" ? "⚠ Draw" : "✦ Draw"}
			</span>
		{/if}
	</div>

	{#if tileInfo && !tileInfo.mortgaged && tileInfo.tier > 0}
		<div class="flex shrink-0 items-center justify-center gap-0.5" aria-label={tileInfo.tier === 4 ? "Starbase" : `${tileInfo.tier} Outpost${tileInfo.tier > 1 ? "s" : ""}`}>
			{#if tileInfo.tier === 4}
				<span class="rounded bg-amber-300 px-1 py-px text-[8px] font-black tracking-wider text-black">★ STARBASE</span>
			{:else}
				{#each Array(tileInfo.tier) as _, i (i)}
					<span class="text-[9px] leading-none text-cyan-300 sm:text-[11px]" aria-hidden="true">⬢</span>
				{/each}
			{/if}
		</div>
	{:else if tileInfo?.mortgaged}
		<span class="hidden shrink-0 text-[8px] font-bold tracking-wider text-destructive sm:block">MORTGAGED</span>
	{/if}

	<!-- 2×2 token sub-grid: slot = player index, ships never overlap.
		 On phones an empty grid is hidden so tall tiles keep their height
		 for the (vertical) name; it appears as soon as a ship lands. -->
	<div
		class={cn("grid shrink-0 grid-cols-2 gap-0.5", occupants.length === 0 && "max-sm:hidden")}
		aria-hidden="false"
	>
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const occupant = occupants.find((p) => p.id === slot)}
			<div class="flex h-4 items-center justify-center sm:h-6">
				{#if occupant}
					<span
						class={cn(
							"flex h-4 w-4 items-center justify-center rounded-full border-2 border-background text-[9px] font-black text-black shadow sm:h-5 sm:w-5",
							enhanced && "fx-ship-glow",
						)}
						style="background-color: {occupant.color};"
						data-player={occupant.id}
						data-space={space.index}
						title={occupant.name}
						aria-label="{occupant.name} ship"
					>
						<ShipIcon icon={occupant.icon} class="h-3 w-3 sm:h-3.5 sm:w-3.5" />
					</span>
				{/if}
			</div>
		{/each}
	</div>
	</div>
	</PopoverTrigger>
	{#if state}
		<PopoverContent sideOffset={6} class="w-auto max-h-[75dvh] overflow-visible p-0 shadow-2xl" data-inspector-panel>
			<PropertyInspector {space} {state} />
		</PopoverContent>
	{/if}
</PopoverRoot>
