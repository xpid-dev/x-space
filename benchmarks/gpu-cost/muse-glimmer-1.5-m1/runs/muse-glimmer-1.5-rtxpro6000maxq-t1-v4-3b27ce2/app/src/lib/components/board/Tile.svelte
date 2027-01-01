<script lang="ts">
	import type { Space } from "$lib/engine/types.js";
	import ShipToken from "./ShipToken.svelte";

	export interface DockedShip {
		id: number;
		label: string;
		hull: string;
		color: string;
		position: number;
		settledPosition: number;
		active: boolean;
		hopping: boolean;
		warping: boolean;
		trapped: boolean;
	}

	interface Props {
		space: Space;
		ships: DockedShip[];
		isActive: boolean;
	}
	let { space, ships, isActive }: Props = $props();

	const ribbon = $derived.by(() => {
		switch (space.kind) {
			case "corner":
				return space.corner === "earth"
					? "var(--corner-earth)"
					: space.corner === "black-hole"
						? "var(--corner-blackhole)"
						: "var(--corner-wormhole)";
			case "property":
				return `var(${space.sectorToken})`;
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		}
	});

	const readout = $derived.by(() => {
		if (space.kind === "property" || space.kind === "galaxy") return `${space.price} CR`;
		if (space.kind === "corner") {
			if (space.corner === "earth") return "+200 CR";
			if (space.corner === "black-hole") return "EVENT HORIZON";
			return "WARP +14";
		}
		return space.deck === "anomaly" ? "EVENT DECK" : "GRANTS";
	});
</script>

<article
	class="tile {isActive ? 'tile-active' : ''}"
	data-index={space.index}
	data-name={space.name}
	style="--ribbon: {ribbon}"
	aria-label="Sector {String(space.index).padStart(2, '0')}: {space.name}"
>
	<header class="tile-ribbon">
		<span class="tile-index font-mono">{String(space.index).padStart(2, "0")}</span>
		<span class="tile-emblem" aria-hidden="true">
			<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8">
				{#if space.kind === "corner" && space.corner === "earth"}
					<circle cx="12" cy="12" r="6" />
					<ellipse cx="12" cy="12" rx="11" ry="4" transform="rotate(-20 12 12)" />
				{:else if space.kind === "corner" && space.corner === "black-hole"}
					<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
					<ellipse cx="12" cy="12" rx="11" ry="4" />
				{:else if space.kind === "corner"}
					<path d="M12 2a10 10 0 1 0 10 10" />
					<path d="M12 22a10 10 0 1 1-10-10" opacity="0.55" />
					<circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
				{:else if space.kind === "galaxy"}
					<circle cx="12" cy="12" r="3" />
					<path d="M12 12c1-4 4-6 8-6M12 12c-1 4-4 6-8 6M12 12c4-1 6-4 6-8M12 12c-4 1-6 4-6 8" />
				{:else if space.kind === "card" && space.deck === "anomaly"}
					<path d="M12 3l8 17H4z" />
					<path d="M12 9v5" />
				{:else if space.kind === "card"}
					<path d="M4 18a8 8 0 0 1 16 0" />
					<path d="M12 10V4M9 6l3-2 3 2" />
				{:else}
					<circle cx="12" cy="12" r="7" />
					<ellipse cx="12" cy="12" rx="11" ry="3.5" transform="rotate(-15 12 12)" />
				{/if}
			</svg>
		</span>
	</header>
	<div class="tile-body">
		<h3 class="tile-name">{space.name}</h3>
		<p class="tile-readout font-mono">{readout}</p>
		<div class="tile-dock" role="group" aria-label="Ship docking bay">
			{#each ships as ship (ship.id)}
				<ShipToken
					hull={ship.hull}
					color={ship.color}
					label={ship.label}
					position={ship.position}
					settledPosition={ship.settledPosition}
					active={ship.active}
					hopping={ship.hopping}
					warping={ship.warping}
					trapped={ship.trapped}
				/>
			{/each}
			{#if ships.length === 0}
				<span class="dock-empty font-mono" aria-hidden="true">·</span>
			{/if}
		</div>
	</div>
</article>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: linear-gradient(160deg, #111b2f, #0a101d);
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.5);
	}
	.tile-active {
		border-color: var(--signal-ion);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 0 0 1px var(--signal-ion),
			0 0 14px rgba(75, 225, 255, 0.35);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		padding: 3px 6px;
		background: color-mix(in srgb, var(--ribbon) 22%, #0a101d);
		border-bottom: 2px solid var(--ribbon);
		color: var(--ribbon);
	}
	.tile-index {
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--foreground);
	}
	.tile-emblem {
		display: grid;
		place-items: center;
	}
	.tile-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		gap: 2px;
		padding: 3px 4px 4px;
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.tile-name {
		font-size: clamp(9px, 0.85vw + 5px, 13px);
		font-weight: 600;
		line-height: 1.15;
		text-align: center;
		overflow-wrap: break-word;
	}
	.tile-readout {
		font-size: clamp(8px, 0.6vw + 4px, 11px);
		color: var(--muted-foreground);
		letter-spacing: 0.06em;
		font-variant-numeric: tabular-nums;
	}
	.tile-dock {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 1px;
		width: 100%;
		flex: 1;
		min-height: 0;
		align-items: center;
		justify-items: center;
	}
	.dock-empty {
		color: var(--micro-foreground);
		font-size: 14px;
	}
</style>
