<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space, active = false }: { space: Space; active?: boolean } = $props();

	const ribbon = $derived(
		space.kind === "property"
			? `var(--sector-${space.group.toLowerCase().replaceAll(" ", "-")})`
			: space.kind === "galaxy"
				? "var(--space-galaxy)"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)"
					: space.corner === "earth"
						? "var(--corner-earth)"
						: space.corner === "blackhole"
							? "var(--corner-blackhole)"
							: "var(--corner-wormhole)",
	);
	const price = $derived(space.kind === "property" || space.kind === "galaxy" ? space.price : null);
	const mono = "font-mono text-[10px] tracking-[0.14em] tabular-nums";
</script>

<div
	class="relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden border border-border bg-[#111b2f] text-foreground {active
		? 'z-10 shadow-[0_0_0_2px_var(--signal-ion),0_0_18px_rgba(75,225,255,0.35)]'
		: ''}"
	data-tile={space.index}
	data-space-index={space.index}
>
	<div class="flex shrink-0 items-center gap-1 px-1.5 py-0.5" style="background: {ribbon}">
		<span class="{mono} font-bold text-[#060a13]">{String(space.index).padStart(2, "0")}</span>
		{#if space.kind === "corner"}
			<svg viewBox="0 0 16 16" class="h-3 w-3 shrink-0 text-[#060a13]" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="8" cy="8" r="1.6" fill="currentColor" /></svg>
		{:else if space.kind === "galaxy"}
			<svg viewBox="0 0 16 16" class="h-3 w-3 shrink-0 text-[#060a13]" aria-hidden="true"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z" fill="currentColor" /></svg>
		{:else if space.kind === "card"}
			<svg viewBox="0 0 16 16" class="h-3 w-3 shrink-0 text-[#060a13]" aria-hidden="true"><rect x="3" y="2" width="10" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M5 6h6M5 9h4" stroke="currentColor" stroke-width="1.6" /></svg>
		{:else}
			<svg viewBox="0 0 16 16" class="h-3 w-3 shrink-0 text-[#060a13]" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M2 8h12" stroke="currentColor" stroke-width="1.4" /></svg>
		{/if}
	</div>
	<div class="flex min-h-0 w-full min-w-0 flex-1 flex-col items-center justify-between gap-0.5 px-0.5 py-0.5 text-center">
		<!-- shrink-0 + w-full + overflow-wrap:anywhere: narrow tiles must wrap (even a
		     long single word like "Transmission") inside the tile — never shrink-to-content
		     or collapse under flex pressure when the cell is short. -->
		<span class="line-clamp-3 w-full shrink-0 min-w-0 font-semibold leading-tight [overflow-wrap:anywhere] {space.name.length > 15 ? 'text-[8px]' : 'text-[9px]'} sm:text-xs">{space.name}</span>
		{#if price !== null}
			<span class="{mono} shrink-0 leading-tight text-micro-foreground">{price} CR</span>
		{:else if space.kind === "corner"}
			<span class="{mono} shrink-0 leading-tight text-micro-foreground">{space.corner === "earth" ? "+200 CR" : space.corner === "blackhole" ? "TRAP" : "WARP ±14"}</span>
		{:else}
			<span class="{mono} shrink-0 leading-tight text-micro-foreground">EVENT</span>
		{/if}
		<!-- 2x2 ship docking bay (decorative: ships live in the overlay). Hidden on
		     phones, where the cell is too short for dock + name + price. -->
		<div class="hidden shrink-0 grid-cols-2 gap-0.5 min-[480px]:grid" aria-hidden="true">
			{#each [0, 1, 2, 3] as slot (slot)}
				<span class="block h-3 w-3 rounded-sm border border-dashed border-border-strong/70 bg-black/30 lg:h-5 lg:w-5"></span>
			{/each}
		</div>
	</div>
</div>
