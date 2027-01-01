<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let { space, row, col, docked, activePlayerId, flyingPlayerId = null }: {
		space: Space;
		/** CSS-grid placement, from perimeterPositions() in Board.svelte. */
		row: number;
		col: number;
		docked: { player: Player; slot: number }[];
		activePlayerId: number;
		flyingPlayerId?: number | null;
	} = $props();

	const ribbon = $derived(
		space.kind.type === "property"
			? `var(--sector-${space.kind.group})`
			: space.kind.type === "galaxy"
				? "var(--space-galaxy)"
				: space.kind.type === "card"
					? space.kind.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)"
					: space.kind.corner === "earth"
						? "var(--corner-earth)"
						: space.kind.corner === "black-hole"
							? "var(--corner-blackhole)"
							: "var(--corner-wormhole)",
	);
	const readout = $derived(
		space.kind.type === "property"
			? `${space.kind.price} CR`
			: space.kind.type === "galaxy"
				? `GATE ${space.kind.price} CR`
				: space.kind.type === "card"
					? space.kind.deck === "anomaly"
						? "ANOMALY"
						: "SUBSPACE"
					: space.kind.corner === "earth"
						? "+200 CR"
						: space.kind.corner === "black-hole"
							? "TRAP"
							: "WARP +14",
	);
	const isCorner = $derived(space.kind.type === "corner");
</script>

<section
	class="tile"
	class:corner={isCorner}
	class:active={docked.some((d) => d.player.id === activePlayerId)}
	style="--ribbon:{ribbon}; grid-row: {row}; grid-column: {col}"
	data-space={space.index}
	data-space-name={space.name}
	aria-label="Space {space.index} {space.name}"
>
	<div class="ribbon">
		<span class="index">{String(space.index).padStart(2, "0")}</span>
		<span class="emblem" aria-hidden="true">
			{#if space.kind.type === "corner" && space.kind.corner === "black-hole"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor" /><ellipse cx="12" cy="12" rx="10" ry="3.5" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-18 12 12)" /></svg>
			{:else if space.kind.type === "corner" && space.kind.corner !== "earth"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="currentColor" /><path d="M12 2 A10 10 0 0 1 22 12 M12 22 A10 10 0 0 1 2 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2" /></svg>
			{:else if space.kind.type === "corner"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.6" /><ellipse cx="12" cy="12" rx="10.5" ry="3" fill="none" stroke="currentColor" stroke-width="1.3" transform="rotate(-20 12 12)" /></svg>
			{:else if space.kind.type === "galaxy"}
				<svg viewBox="0 0 24 24"><path d="M12 12 m-8 0 a8 8 0 1 0 16 0 a5 5 0 1 1 -10 0" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="12" cy="12" r="2.2" fill="currentColor" /></svg>
			{:else if space.kind.type === "card" && space.kind.deck === "anomaly"}
				<svg viewBox="0 0 24 24"><path d="M12 3 L21 20 L3 20 Z" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M12 9 L16 17 L8 17 Z" fill="currentColor" /></svg>
			{:else if space.kind.type === "card"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="currentColor" /><path d="M12 9 L12 3 M9 5.5 L12 3 L15 5.5 M5 16 A10 10 0 0 0 19 16 M8 19 A6 6 0 0 0 16 19" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
			{:else if space.name === "The Moon"}
				<svg viewBox="0 0 24 24"><path d="M14 3 A10 10 0 1 0 21 15 A8 8 0 0 1 14 3 Z" fill="currentColor" /></svg>
			{:else if space.name === "Saturn"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="currentColor" /><ellipse cx="12" cy="12" rx="10.5" ry="3" fill="none" stroke="currentColor" stroke-width="1.4" transform="rotate(-18 12 12)" /></svg>
			{:else}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="9" cy="9" r="1.4" fill="currentColor" /><circle cx="15" cy="14" r="1" fill="currentColor" /></svg>
			{/if}
		</span>
	</div>
	<p class="name">{space.name}</p>
	<p class="readout">{readout}</p>
	<div class="dock">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const entry = docked.find((d) => d.slot === slot)}
			<span class="slot">
				{#if entry}
					<ShipToken player={entry.player} position={space.index} active={entry.player.id === activePlayerId} flying={flyingPlayerId === entry.player.id} />
				{/if}
			</span>
		{/each}
	</div>
</section>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		min-height: 0;
		padding: 3px 4px 4px;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border);
		border-top: 3px solid var(--ribbon);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.55);
		overflow: hidden;
	}
	.tile.corner { background: linear-gradient(180deg, #16233b, #0a101d); border-top-width: 4px; }
	.tile.active { border-color: var(--signal-ion); box-shadow: inset 0 1px 0 rgba(233,238,251,.08), 0 0 0 1px var(--signal-ion), 0 0 14px rgba(75,225,255,.35); }
	.ribbon { display: flex; align-items: center; justify-content: space-between; gap: 3px; color: var(--ribbon); }
	.index { font-family: var(--font-mono); font-size: 0.6rem; letter-spacing: 0.12em; font-variant-numeric: tabular-nums; }
	.emblem svg { display: block; width: 15px; height: 15px; }
	/* Wrap on word boundaries only — break-word split long names mid-word
	   ("Wormhol/e Beta") on narrow tiles. Tiles are sized so every word
	   fits on its own line. */
	.name { font-family: var(--font-display); font-weight: 600; font-size: clamp(0.55rem, 0.9vw + 0.3rem, 0.8rem); line-height: 1.05; overflow-wrap: normal; word-break: normal; }
	.readout { font-family: var(--font-mono); font-size: clamp(0.5rem, 0.8vw + 0.25rem, 0.68rem); letter-spacing: 0.04em; color: var(--muted-foreground); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.dock { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 1px; flex: 1; min-height: 26px; margin-top: 2px; }
	.slot { display: grid; place-items: center; min-width: 0; min-height: 0; background: rgba(6, 10, 19, 0.55); border: 1px solid rgba(42, 56, 82, 0.6); border-radius: 3px; }
	@media (max-width: 640px) {
		.tile { padding: 2px 3px 3px; gap: 1px; }
		.index { font-size: 0.5rem; }
		.emblem svg { width: 11px; height: 11px; }
		/* 6x10 perimeter: ~61px-wide tiles. Name wraps to at most two
		   word-boundary lines; dock shrinks with the smaller tokens. */
		.name { font-size: 0.52rem; letter-spacing: -0.02em; line-height: 1.1; }
		.readout { font-size: 0.48rem; letter-spacing: 0.02em; }
		.dock { min-height: 32px; }
	}
</style>
