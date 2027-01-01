<script lang="ts">
	import { SECTOR_LABEL, type BoardSpace, type HullId, type PlayerId } from "$lib/engine/types";
	import Emblem from "./Emblem.svelte";
	import ShipToken from "./ShipToken.svelte";

	export interface DockedToken {
		playerId: PlayerId;
		hull: HullId;
		color: string;
		active: boolean;
	}

	let { space, tokens, x, y }: { space: BoardSpace; tokens: DockedToken[]; x: number; y: number } = $props();

	const ribbonColor = $derived.by(() => {
		if (space.kind === "corner") {
			if (space.corner === "earth") return "var(--corner-earth)";
			if (space.corner === "black-hole") return "var(--corner-blackhole)";
			return "var(--corner-wormhole)";
		}
		if (space.kind === "galaxy") return "var(--space-galaxy)";
		if (space.kind === "card") return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		const map: Record<string, string> = {
			"inner-rock": "var(--sector-inner-rock)",
			"red-frontier": "var(--sector-red-frontier)",
			"asteroid-belt": "var(--sector-asteroid-belt)",
			"jovian-system": "var(--sector-jovian-system)",
			"ringed-sector": "var(--sector-ringed-sector)",
			"ice-giants": "var(--sector-ice-giants)",
			"kuiper-edge": "var(--sector-kuiper-edge)",
			"home-orbit": "var(--sector-home-orbit)",
		};
		return map[space.sector] ?? "var(--signal-ion)";
	});
	const readout = $derived(
		space.kind === "property"
			? `${space.price} CR`
			: space.kind === "galaxy"
				? `RENT ${space.rent[0]}+ CR`
				: space.kind === "corner" && space.corner === "earth"
					? "+200 CR"
					: space.kind === "corner" && space.corner === "black-hole"
						? "EVENT HORIZON"
						: space.kind === "corner"
							? "WARP +14"
							: "DRAW CARD",
	);
	const shortName = $derived(
		space.kind === "card" ? (space.deck === "anomaly" ? "Anomaly" : "Subspace") : space.kind === "corner" && space.corner.startsWith("wormhole") ? "Wormhole" : space.name === "Orbital Gateway" ? "Gateway" : space.name,
	);
</script>

<div
	data-tile={space.index}
	class="flex min-h-0 min-w-0 flex-col overflow-hidden border border-border bg-surface-elevated text-foreground"
	style={`grid-column:${x + 1};grid-row:${y + 1};background:var(--surface-elevated);box-shadow:inset 0 1px 0 rgba(233,238,251,.08), 0 4px 10px rgba(0,0,0,.5);`}
>
	<div class="flex items-center justify-between gap-1 px-1.5 py-0.5" style={`background:${ribbonColor};color:#060a13`}>
		<span class="font-mono text-[10px] font-bold tracking-[0.14em] sm:text-xs" style="font-variant-numeric:tabular-nums">
			{String(space.index).padStart(2, "0")}
		</span>
		<Emblem emblem={space.emblem} color="#060a13" />
	</div>
	<div class="flex min-h-0 min-w-0 flex-1 flex-col px-1 py-1">
		<p class="min-w-0 break-words font-display text-[9px] font-semibold leading-tight sm:text-xs lg:text-sm"><span class="sm:hidden">{shortName}</span><span class="hidden sm:inline">{space.name}</span></p>
		<p class="hidden min-w-0 font-mono text-[9px] tracking-[0.1em] sm:block sm:text-[10px]" style="color:var(--micro-foreground)">
			{space.kind === "property" || space.kind === "galaxy" ? SECTOR_LABEL[space.sector].toUpperCase() : space.kind.toUpperCase()}
		</p>
		<p class="min-w-0 whitespace-nowrap font-mono text-[8px] font-bold text-signal-mint sm:text-[11px]" style="color:var(--signal-mint);font-variant-numeric:tabular-nums"><span class="sm:hidden">{space.kind === "property" ? `${space.price} CR` : space.kind === "galaxy" ? `${space.rent[0]}+` : space.kind === "corner" && space.corner === "black-hole" ? "HORIZON" : space.kind === "corner" ? "WARP" : "DRAW"}</span><span class="hidden sm:inline">{readout}</span></p>
		<div class="mt-auto grid min-h-[32px] flex-1 grid-cols-2 grid-rows-2 gap-0.5 pt-1">
			{#each [0, 1, 2, 3] as slot (slot)}
				<div class="flex min-h-[16px] items-center justify-center border border-dashed border-border rounded-sm">
					{#if tokens[slot]}
						<span class="scale-[0.62] sm:scale-100"><ShipToken hull={tokens[slot].hull} color={tokens[slot].color} active={tokens[slot].active} size={24} /></span>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>
