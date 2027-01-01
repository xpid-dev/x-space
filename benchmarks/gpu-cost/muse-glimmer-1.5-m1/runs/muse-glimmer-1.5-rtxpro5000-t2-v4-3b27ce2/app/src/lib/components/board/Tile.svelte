<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		players,
		compact = false,
	}: { space: Space; players: Player[]; compact?: boolean } = $props();

	const SECTOR_VAR: Record<string, string> = {
		"Inner Rock": "var(--sector-inner-rock)",
		"Red Frontier": "var(--sector-red-frontier)",
		"Asteroid Belt": "var(--sector-asteroid-belt)",
		"Jovian System": "var(--sector-jovian-system)",
		"Ringed Sector": "var(--sector-ringed-sector)",
		"Ice Giants": "var(--sector-ice-giants)",
		"Kuiper Edge": "var(--sector-kuiper-edge)",
		"Home Orbit": "var(--sector-home-orbit)",
	};
	const KIND_VAR: Record<string, string> = {
		earth: "var(--corner-earth)",
		wormhole: "var(--corner-wormhole)",
		blackhole: "var(--corner-blackhole)",
		galaxy: "var(--space-galaxy)",
		anomaly: "var(--space-anomaly)",
		subspace: "var(--space-subspace)",
	};
	const accent = $derived(
		space.kind === "property" ? (SECTOR_VAR[space.colorGroup] ?? "var(--signal-ion)") : (KIND_VAR[space.kind] ?? "var(--signal-ion)"),
	);
	const readout = $derived(
		space.kind === "property" || space.kind === "galaxy"
			? `${space.basePrice} CR`
			: space.kind === "earth"
				? "+200 CR"
				: space.kind === "wormhole"
					? `→ ${String(space.destination ?? 0).padStart(2, "0")}`
					: space.kind === "blackhole"
						? "TRAP"
						: "EVENT",
	);
</script>

<section
	class="tile"
	class:compact
	data-space={space.index}
	data-kind={space.kind}
	aria-label={`${String(space.index).padStart(2, "0")} ${space.name}${readout ? `, ${readout}` : ""}`}
	style="--accent: {accent};"
>
	<div class="ribbon">
		<span class="index">{String(space.index).padStart(2, "0")}</span>
		<svg class="emblem" viewBox="0 0 16 16" aria-hidden="true">
			{#if space.kind === "wormhole"}
				<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2" />
				<circle cx="8" cy="8" r="1.8" fill="currentColor" />
			{:else if space.kind === "blackhole"}
				<circle cx="8" cy="8" r="3" fill="currentColor" />
				<ellipse cx="8" cy="8" rx="7" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(-20 8 8)" />
			{:else if space.kind === "galaxy"}
				<path d="M8 1.5 C12 4.5 12 11.5 8 14.5 C4 11.5 4 4.5 8 1.5 Z" fill="none" stroke="currentColor" stroke-width="1.4" />
				<circle cx="8" cy="8" r="1.6" fill="currentColor" />
			{:else if space.kind === "earth"}
				<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5" />
				<ellipse cx="8" cy="8" rx="7.2" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.1" />
			{:else if space.kind === "anomaly"}
				<path d="M8 1 L10 6 L15 6 L11 9.5 L12.5 15 L8 11.5 L3.5 15 L5 9.5 L1 6 L6 6 Z" fill="currentColor" opacity="0.9" />
			{:else if space.kind === "subspace"}
				<path d="M2 10 A7 7 0 0 1 14 10" fill="none" stroke="currentColor" stroke-width="1.5" />
				<path d="M4.5 12 A4 4 0 0 1 11.5 12" fill="none" stroke="currentColor" stroke-width="1.5" />
				<circle cx="8" cy="13.5" r="1.4" fill="currentColor" />
			{:else}
				<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.5" />
				<circle cx="6" cy="6" r="1" fill="currentColor" opacity="0.8" />
			{/if}
		</svg>
	</div>
	<div class="body">
		<div class="info">
			<h3 class="name">{space.name}</h3>
			<p class="readout">{readout}</p>
		</div>
		<div class="dock" role="group" aria-label="Ship docking bay">
			{#each players as player (player.id)}
				<ShipToken {player} space={space.index} {compact} />
			{/each}
		</div>
	</div>
</section>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 8px rgba(0, 0, 0, 0.55);
		color: var(--accent);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		padding: 2px 5px;
		background: color-mix(in srgb, var(--accent) 26%, #0a101d);
		border-bottom: 1px solid var(--accent);
		color: var(--accent);
	}
	.index {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--foreground);
		font-variant-numeric: tabular-nums;
	}
	.emblem { width: 14px; height: 14px; flex: none; }
	.body {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 0;
		padding: 3px 5px;
		color: var(--foreground);
	}
	.info { flex: 1; min-width: 0; }
	.name {
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
		line-height: 1.15;
		color: var(--foreground);
	}
	.readout {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.dock {
		display: grid;
		grid-template-columns: repeat(2, auto);
		grid-template-rows: repeat(2, auto);
		gap: 2px;
		align-content: center;
		justify-items: center;
		flex: none;
		min-width: 32px;
	}
	.compact .name { font-size: 9px; }
	.compact .readout { display: none; }
</style>
