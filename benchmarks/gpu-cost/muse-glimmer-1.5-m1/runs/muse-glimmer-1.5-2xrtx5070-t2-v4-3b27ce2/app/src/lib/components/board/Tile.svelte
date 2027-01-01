<script lang="ts">
	import type { Player, Space } from "$lib/engine/types.js";
	import ShipToken from "./ShipToken.svelte";

	interface Props {
		space: Space;
		x: number;
		y: number;
		playersAt: Player[];
		activePlayerId: string;
		displayPosition: number;
		highlighted: boolean;
	}

	let { space, x, y, playersAt, activePlayerId, displayPosition, highlighted }: Props = $props();

	const ribbon = $derived(
		space.kind === "property"
			? `var(${space.sectorVar})`
			: space.kind === "corner"
				? space.corner === "earth"
					? "var(--corner-earth)"
					: space.corner === "black-hole"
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
			? `${space.price} CR · RENT ${space.baseRent}`
			: space.kind === "corner"
				? space.corner === "earth"
					? "+200 CR GRANT"
					: space.corner === "black-hole"
						? "TRAP ZONE"
						: "WARP +14"
				: space.deck === "anomaly"
					? "EVENT DECK"
					: "TELEMETRY DECK",
	);
</script>

<section
	class="tile"
	data-space-index={space.index}
	data-space-name={space.name}
	data-highlighted={highlighted}
	style="grid-column: {x + 1}; grid-row: {y + 1}; --ribbon: {ribbon}"
	aria-label="Sector {String(space.index).padStart(2, '0')}: {space.name}"
>
	<div class="ribbon"><span class="index">{String(space.index).padStart(2, "0")}</span></div>
	<div class="emblem" aria-hidden="true">
		{#if space.kind === "corner" && space.corner === "earth"}
			<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="1.6" /><ellipse cx="12" cy="12" rx="10" ry="3.4" fill="none" stroke="currentColor" transform="rotate(-20 12 12)" /></svg>
		{:else if space.kind === "corner" && space.corner === "black-hole"}
			<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor" /><ellipse cx="12" cy="12" rx="10" ry="3.6" fill="none" stroke="currentColor" stroke-dasharray="4 3" transform="rotate(24 12 12)" /></svg>
		{:else if space.kind === "corner"}
			<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-dasharray="3 3" /><path d="M12 4 v4 M12 16 v4 M4 12 h4 M16 12 h4" stroke="currentColor" /></svg>
		{:else if space.kind === "galaxy"}
			<svg viewBox="0 0 24 24"><path d="M12 12 m0 -8 a8 8 0 1 1 -8 8 a5.5 5.5 0 1 0 5.5 -5.5 a3.2 3.2 0 1 1 -3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /></svg>
		{:else if space.kind === "card"}
			<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M9 8 h6 M9 12 h6 M9 16 h4" stroke="currentColor" stroke-width="1.5" /></svg>
		{:else}
			<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.4" fill="currentColor" opacity="0.85" /><ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="currentColor" transform="rotate(-18 12 12)" /></svg>
		{/if}
	</div>
	<div class="name">{space.name}</div>
	<div class="readout">{readout}</div>
	<div class="dock">
		{#each Array.from({ length: 4 }, (_, i) => i) as slot (slot)}
			<div class="dock-cell">
				{#if playersAt[slot]}
					{@const p = playersAt[slot]}
					{#if p}
						<ShipToken hull={p.hull} livery={p.livery} name={p.name} playerId={p.id} displayPosition={displayPosition} active={p.id === activePlayerId} trapped={p.inBlackHole} />
					{/if}
				{/if}
			</div>
		{/each}
	</div>
</section>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		padding: 3px 4px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 3px 8px rgba(0, 0, 0, 0.45);
		color: var(--ribbon);
	}
	.tile[data-highlighted="true"] {
		border-color: var(--signal-violet);
		box-shadow: 0 0 0 1.5px var(--signal-violet), 0 0 18px rgba(143, 123, 255, 0.55);
	}
	.ribbon {
		display: flex;
		align-items: center;
		height: 14px;
		padding: 0 4px;
		background: var(--ribbon);
		border-radius: 2px;
	}
	.index {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: #060a13;
	}
	.emblem {
		display: flex;
		justify-content: center;
		padding-top: 2px;
	}
	.emblem svg {
		width: 18px;
		height: 18px;
	}
	.name {
		font-family: var(--font-display);
		font-size: clamp(9px, 1.1vw, 13px);
		font-weight: 600;
		line-height: 1.05;
		text-align: center;
		color: var(--foreground);
		overflow-wrap: break-word;
	}
	.readout {
		font-family: var(--font-mono);
		font-size: clamp(7px, 0.8vw, 10px);
		letter-spacing: 0.06em;
		text-align: center;
		color: var(--micro-foreground);
	}
	.dock {
		margin-top: auto;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		min-height: 0;
		flex: 1;
	}
	.dock-cell {
		display: flex;
		align-items: stretch;
		justify-content: stretch;
		min-height: 0;
		overflow: hidden;
	}
	/* Mobile tiles are tall but narrow (~60x80px): keep the readout visible
	   (price/rent or special-space callout) by compacting the other rows and
	   letting the readout wrap to two lines instead of hiding it. */
	@media (max-width: 480px) {
		.tile {
			padding: 2px 3px;
		}
		.ribbon {
			height: 12px;
		}
		.index {
			font-size: 9px;
		}
		.emblem {
			padding-top: 0;
		}
		.emblem svg {
			width: 14px;
			height: 14px;
		}
		.name {
			font-size: 8px;
			line-height: 1.1;
			white-space: nowrap;
			text-overflow: ellipsis;
			overflow: hidden;
		}
		.readout {
			font-size: 7px;
			line-height: 1.15;
			white-space: normal;
		}
		.dock {
			gap: 1px;
		}
	}
</style>
