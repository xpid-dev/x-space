<script lang="ts">
	import type { HullId, SectorId, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	interface DockedShip {
		id: number;
		name: string;
		color: string;
		hull: HullId;
		active: boolean;
		hop: boolean;
	}

	interface Props {
		space: Space;
		ships: DockedShip[];
		highlight?: "warp" | "capture" | "earth" | null;
	}
	let { space, ships, highlight = null }: Props = $props();

	const SECTOR_VAR: Record<SectorId, string> = {
		"inner-rock": "var(--sector-inner-rock)",
		"red-frontier": "var(--sector-red-frontier)",
		"asteroid-belt": "var(--sector-asteroid-belt)",
		"jovian-system": "var(--sector-jovian-system)",
		"ringed-sector": "var(--sector-ringed-sector)",
		"ice-giants": "var(--sector-ice-giants)",
		"kuiper-edge": "var(--sector-kuiper-edge)",
		"home-orbit": "var(--sector-home-orbit)",
	};

	const ribbon = $derived(
		space.kind === "property"
			? SECTOR_VAR[space.sector]
			: space.kind === "galaxy"
				? "var(--space-galaxy)"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)"
					: space.corner === "earth"
						? "var(--corner-earth)"
						: space.corner === "black-hole"
							? "var(--corner-blackhole)"
							: "var(--corner-wormhole)",
	);
	const indexLabel = $derived(String(space.index).padStart(2, "0"));
	const readout = $derived(
		space.kind === "property" || space.kind === "galaxy"
			? `${space.price} CR`
			: space.kind === "corner"
				? space.corner === "earth"
					? "+200 CR"
					: space.corner === "black-hole"
						? "TRAP"
						: "WARP ±14"
				: space.deck === "anomaly"
					? "ANOMALY"
					: "SUBSPACE",
	);
</script>

<div
	class="tile"
	class:highlight-warp={highlight === "warp"}
	class:highlight-capture={highlight === "capture"}
	class:highlight-earth={highlight === "earth"}
	data-testid="tile-{space.index}"
	data-index={space.index}
	style="--ribbon:{ribbon}"
>
	<div class="ribbon">
		<span class="idx" aria-hidden="true">{indexLabel}</span>
		<span class="emblem" aria-hidden="true">
			{#if space.kind === "corner" && space.corner === "earth"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="12" cy="12" rx="10" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.4" transform="rotate(-20 12 12)"/></svg>
			{:else if space.kind === "corner" && space.corner === "black-hole"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.4" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="currentColor" stroke-width="1.6" transform="rotate(-18 12 12)"/></svg>
			{:else if space.kind === "corner"}
				<svg viewBox="0 0 24 24"><path d="M12 3 A9 9 0 1 1 3 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 3 L3 8 L8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>
			{:else if space.kind === "galaxy"}
				<svg viewBox="0 0 24 24"><path d="M12 12 m0 -2 a2 2 0 1 1 -2 2 a4.5 4.5 0 1 1 4.5 -4.5 a7 7 0 1 1 -7 7 a9.5 9.5 0 1 1 9.5 -9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
			{:else if space.kind === "card" && space.deck === "anomaly"}
				<svg viewBox="0 0 24 24"><path d="M12 3 L18 17 L6 17 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8 V13 M12 16 L12 19" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
			{:else if space.kind === "card"}
				<svg viewBox="0 0 24 24"><path d="M12 20 V10 M12 10 L4 5 M12 10 L20 5 M7 17 A7 7 0 0 1 17 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
			{:else}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="10" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(-18 12 12)"/></svg>
			{/if}
		</span>
	</div>
	<p class="name">{space.name}</p>
	<p class="readout">{readout}</p>
	<div class="dock" role="group" aria-label="Ship docking bay">
		{#each Array.from({ length: 4 }, (_, i) => i) as slot (slot)}
			<span class="cell">
				{#if ships[slot]}
					{@const ship = ships[slot]}
					<ShipToken hull={ship.hull} color={ship.color} name={ship.name} active={ship.active} hop={ship.hop} />
				{/if}
			</span>
		{/each}
	</div>
</div>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 4px 10px rgba(0, 0, 0, 0.45);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		padding: 0.15rem 0.35rem;
		background: var(--ribbon);
		color: #060a13;
		font-family: var(--font-mono);
	}
	.idx {
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
	}
	.emblem {
		display: grid;
		place-items: center;
		width: 1rem;
		height: 1rem;
	}
	.emblem svg {
		width: 100%;
		height: 100%;
	}
	.name {
		padding: 0.2rem 0.3rem 0;
		font-size: clamp(0.52rem, 1.4vw, 0.85rem);
		font-weight: 600;
		line-height: 1.1;
		overflow-wrap: normal;
	}
	.readout {
		padding: 0.1rem 0.3rem 0.2rem;
		font-family: var(--font-mono);
		font-size: clamp(0.52rem, 1.3vw, 0.75rem);
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.dock {
		margin-top: auto;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		padding: 0.2rem;
		min-height: 44px;
	}
	.cell {
		display: grid;
		place-items: center;
		min-width: 0;
		min-height: 0;
	}
	.tile.highlight-warp {
		animation: warp-flash 850ms ease;
	}
	.tile.highlight-capture {
		animation: capture-flash 800ms ease;
	}
	.tile.highlight-earth {
		animation: earth-pulse 700ms ease;
	}
	@keyframes warp-flash {
		0%, 100% { box-shadow: inset 0 0 0 1px var(--border), 0 0 0 rgba(143, 123, 255, 0); }
		40% { box-shadow: inset 0 0 0 2px var(--signal-violet), 0 0 22px rgba(143, 123, 255, 0.85); }
	}
	@keyframes capture-flash {
		0%, 100% { box-shadow: inset 0 0 0 1px var(--border), 0 0 0 rgba(255, 92, 119, 0); }
		40% { box-shadow: inset 0 0 0 2px var(--signal-crimson), 0 0 22px rgba(255, 92, 119, 0.85); }
	}
	@keyframes earth-pulse {
		0%, 100% { box-shadow: inset 0 0 0 1px var(--border), 0 0 0 rgba(79, 227, 165, 0); }
		40% { box-shadow: inset 0 0 0 2px var(--signal-mint), 0 0 18px rgba(79, 227, 165, 0.8); }
	}
	/* Narrow screens use the 6×10 ring (~64×80px tiles): keep labels
	 * horizontal and clamp the name to two lines so ribbon + name +
	 * readout + 2×2 dock always fit inside the tile (no scroll overflow). */
	@media (max-width: 480px) {
		.ribbon {
			padding: 1px 3px;
		}
		.idx {
			font-size: 0.58rem;
		}
		.emblem {
			width: 0.8rem;
			height: 0.8rem;
		}
		.name {
			min-height: 0;
			padding: 1px 3px 0;
			font-size: 0.55rem;
			line-height: 1;
			display: -webkit-box;
			line-clamp: 2;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
		}
		.readout {
			padding: 0 3px 1px;
			font-size: 0.52rem;
			line-height: 1.1;
		}
		.dock {
			padding: 1px;
			gap: 1px;
			min-height: 0;
		}
		.dock :global(.ship-token) {
			min-width: 16px;
			min-height: 16px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile.highlight-warp,
		.tile.highlight-capture,
		.tile.highlight-earth {
			animation: none;
		}
	}
</style>
