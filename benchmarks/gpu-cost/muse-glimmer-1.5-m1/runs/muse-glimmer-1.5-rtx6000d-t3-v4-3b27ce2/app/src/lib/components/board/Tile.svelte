<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import Emblems from "./Emblems.svelte";
	import ShipToken from "./ShipToken.svelte";

	let { space, occupants, active, highlighted, style }: { space: Space; occupants: Player[]; active: boolean; highlighted: boolean; style: string } = $props();

	// Soft hyphens at syllable points: only take effect when a narrow mobile
	// tile would otherwise break a long word mid-letter (hyphens:auto has no
	// dictionary in headless Chromium). Invisible when the word fits.
	const HYPHENATED: Record<string, string> = {
		"Subspace Transmission": "Subspace Trans\u00ADmission",
		Sombrero: "Som\u00ADbre\u00ADro",
		Triangulum: "Tri\u00ADan\u00ADgu\u00ADlum",
		"Orbital Gateway": "Orbital Gate\u00ADway",
		"Wormhole Alpha": "Worm\u00ADhole Alpha",
		"Wormhole Beta": "Worm\u00ADhole Beta",
	};
	const displayName = $derived(HYPHENATED[space.name] ?? space.name);

	const ribbon = $derived(
		space.kind === "property"
			? `var(${space.colorToken})`
			: space.kind === "corner"
				? space.corner === "earth"
					? "var(--corner-earth)"
					: space.corner === "blackhole"
						? "var(--corner-blackhole)"
						: "var(--corner-wormhole)"
				: space.kind === "galaxy"
					? "var(--space-galaxy)"
					: space.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)",
	);
	const readout = $derived(
		space.kind === "property" || space.kind === "galaxy"
			? `${space.price} CR`
			: space.kind === "corner" && space.corner === "earth"
				? "+200 CR"
				: space.kind === "corner" && space.corner === "blackhole"
					? "TRAP"
					: space.kind === "corner"
						? "WARP +14"
						: space.deck.toUpperCase(),
	);
</script>

<div class="tile" role="region" data-space-index={space.index} class:active class:highlighted aria-label="{space.name}, sector {space.index}" {style}>
	<div class="ribbon" style="--ribbon: {ribbon}">
		<span class="idx">{String(space.index).padStart(2, "0")}</span>
		<span class="emblem"><Emblems {space} /></span>
	</div>
	<div class="name" class:long-name={space.name === "Subspace Transmission" || space.name === "Andromeda"}>{displayName}</div>
	<div class="readout">{readout}</div>
	<div class="dock">
		{#each occupants as player (player.id)}
			<div class="cell"><ShipToken {player} position={space.index} /></div>
		{/each}
		{#if occupants.length < 4}
			{#each Array(4 - occupants.length).keys() as i (i)}
				<div class="cell empty"></div>
			{/each}
		{/if}
	</div>
</div>

<style>
	.tile {
		display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border); border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, .08), 0 4px 10px rgba(0, 0, 0, .45);
	}
	.tile.active { border-color: var(--signal-ion); box-shadow: 0 0 0 1px var(--signal-ion), 0 0 14px rgba(75, 225, 255, .35); }
	.tile.highlighted { animation: tile-arrival 260ms ease-out; }
	@keyframes tile-arrival {
		0% { box-shadow: 0 0 0 2px var(--signal-ion), 0 0 22px rgba(75, 225, 255, .7); background: color-mix(in srgb, var(--signal-ion) 18%, var(--card)); }
		100% { box-shadow: inset 0 1px 0 rgba(233, 238, 251, .08), 0 4px 10px rgba(0, 0, 0, .45); }
	}
	.ribbon {
		display: flex; align-items: center; justify-content: space-between; gap: 4px;
		padding: 2px 5px; background: color-mix(in srgb, var(--ribbon) 22%, var(--card));
		border-bottom: 2px solid var(--ribbon); color: var(--ribbon);
	}
	.idx { font-family: var(--font-mono); font-size: 10px; font-weight: 700; letter-spacing: .08em; color: var(--foreground); font-variant-numeric: tabular-nums; }
	.emblem { display: grid; place-items: center; width: 18px; height: 18px; flex: none; }
	.emblem :global(svg) { width: 100%; height: 100%; }
	.name {
		min-width: 0; width: 100%; box-sizing: border-box; padding: 3px 4px 0; font-family: var(--font-display); font-weight: 600; font-size: 11px; line-height: 1.15;
		white-space: normal; overflow: hidden; overflow-wrap: break-word; hyphens: auto; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical;
	}
	.readout { padding: 0 4px; white-space: normal; font-family: var(--font-mono); font-size: 9px; line-height: 1.15; letter-spacing: .04em; color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
	.dock { display: grid; grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(2, 1fr); gap: 2px; flex: 1; min-height: 0; padding: 3px 4px 4px; }
	.cell { display: grid; place-items: center; min-width: 0; min-height: 0; perspective: 140px; border: 1px dashed rgba(130, 145, 175, .22); border-radius: 4px; }
	.cell.empty { opacity: .45; }
	@media (max-width: 640px) {
		/* ~46px cells: 3-line names + wrapping readouts so no text clips or
		   overflows the tile ("WARP +14" / "Subspace Transmission"). */
		.ribbon { padding: 2px 3px; gap: 3px; }
		.name { padding: 2px 2px 0; font-size: 8px; line-height: 1.1; }
		.name.long-name { font-size: 7px; font-weight: 400; letter-spacing: -0.03em; }
		.readout { padding: 0 2px; font-size: 7px; line-height: 1.15; }
		.idx { font-size: 8px; }
		.emblem { width: 13px; height: 13px; }
		.dock { gap: 1px; padding: 2px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.tile.highlighted { animation: none; }
	}
</style>
