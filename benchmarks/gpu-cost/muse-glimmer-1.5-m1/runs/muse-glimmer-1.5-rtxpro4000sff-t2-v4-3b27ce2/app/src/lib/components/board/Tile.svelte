<script lang="ts">
	import type { Player, Space } from "$lib/engine/types.js";
	import { gridPlacement } from "$lib/view/choreography.js";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		ships,
		flyingPlayerId = -1,
		earthPulse = false,
		warpActive = false,
		captureActive = false,
	}: {
		space: Space;
		ships: Player[];
		flyingPlayerId?: number;
		earthPulse?: boolean;
		warpActive?: boolean;
		captureActive?: boolean;
	} = $props();

	const placement = $derived(gridPlacement(space.index));

	function ribbonColor(): string {
		switch (space.kind) {
			case "corner":
				return space.corner === "earth"
					? "var(--corner-earth)"
					: space.corner === "blackhole"
						? "var(--corner-blackhole)"
						: "var(--corner-wormhole)";
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return space.deck === "cosmic-anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
			case "property":
				return `var(--sector-${space.sector})`;
		}
	}

	function readout(): string {
		if (space.kind === "property") return `${space.price} CR · RENT ${space.baseRent}`;
		if (space.kind === "corner" && space.corner === "earth") return "+200 CR GRANT";
		if (space.kind === "corner" && space.corner === "blackhole") return "DOUBLES / 50 CR";
		if (space.kind === "corner") return "WARP ±14";
		if (space.kind === "galaxy") return "WARP GATE";
		return space.deck === "cosmic-anomaly" ? "EVENT DECK" : "GRANT DECK";
	}
</script>

<section
	data-testid="tile-{space.index}"
	data-index={space.index}
	class="tile {space.kind} {captureActive ? 'capture' : ''} {warpActive ? 'warp' : ''}"
	style:grid-row={placement.row}
	style:grid-column={placement.col}
	style:--ribbon={ribbonColor()}
	aria-label="Sector {space.index}: {space.name}"
>
	<div class="ribbon">
		<span class="index">{String(space.index).padStart(2, "0")}</span>
		<span class="emblem" aria-hidden="true">
			{#if space.kind === "corner" && space.corner === "earth"}
				<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.6" /><ellipse cx="10" cy="10" rx="10" ry="3.4" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
			{:else if space.kind === "corner" && space.corner === "blackhole"}
				<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3.4" fill="currentColor" /><ellipse cx="10" cy="10" rx="9" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.4" transform="rotate(-18 10 10)" /></svg>
			{:else if space.kind === "corner"}
				<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2.4" /></svg>
			{:else if space.kind === "galaxy"}
				<svg viewBox="0 0 20 20"><path d="M10 3a7 7 0 1 1-7 7 M10 6a4 4 0 1 0 4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /><circle cx="10" cy="10" r="1.8" fill="currentColor" /></svg>
			{:else if space.kind === "card"}
				<svg viewBox="0 0 20 20"><rect x="5" y="3" width="10" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(8 10 10)" /><rect x="4" y="4" width="10" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
			{:else}
				<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="5.4" fill="none" stroke="currentColor" stroke-width="1.5" /><ellipse cx="10" cy="10" rx="9" ry="2.8" fill="none" stroke="currentColor" stroke-width="1.1" /></svg>
			{/if}
		</span>
	</div>
	<p class="name">{space.name}</p>
	<p class="readout">{readout()}</p>
	<div class="dock">
		{#each ships as ship (ship.id)}
			<ShipToken player={ship} slot={ship.id} flying={flyingPlayerId === ship.id} />
		{/each}
	</div>
	{#if earthPulse && space.index === 0}
		<span class="earth-badge" aria-hidden="true">+200 CR</span>
	{/if}
</section>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		min-height: 0;
		padding: 4px 5px;
		overflow: hidden;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border);
		border-top: 2px solid var(--ribbon);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 0.08);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		color: var(--ribbon);
	}
	.index {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		font-variant-numeric: tabular-nums;
	}
	.emblem {
		display: inline-flex;
		width: 16px;
		height: 16px;
	}
	.emblem svg {
		width: 100%;
		height: 100%;
	}
	.ribbon {
		flex: none;
	}
	.name {
		flex: none;
		font-size: clamp(0.5rem, 1.1vw, 0.8rem);
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: 0.04em;
		overflow-wrap: anywhere;
		/* Three lines: long names ("Subspace Transmission") wrap to three
		   rows on narrow tiles. The portrait board is tall enough for all
		   three, so no line is ever clamped away. */
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}
	.readout {
		flex: none;
		min-height: 1.1em;
		line-height: 1.15;
		font-family: var(--font-mono);
		font-size: clamp(0.46rem, 0.9vw, 0.68rem);
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		/* Wrap instead of ellipsizing: a 45px-wide tile cannot hold
		   "360 CR · RENT 72" on one line at any legible size, so the
		   readout takes two lines and every value stays visible. */
		overflow-wrap: break-word;
	}
	@media (max-width: 560px) {
		.tile {
			padding: 1px 2px;
			gap: 1px;
		}
		.emblem {
			width: 10px;
			height: 10px;
		}
		.index {
			font-size: 0.48rem;
			line-height: 1;
		}
		.name {
			/* 0.4rem keeps "Transmission" on one line instead of orphaning
			   its final letter on a third row. */
			font-size: 0.4rem;
			line-height: 1;
		}
		.readout {
			font-size: 0.4rem;
			line-height: 1.08;
			letter-spacing: 0.02em;
		}
	}
	/* Short (landscape-phone) viewports: shrink the header so the dock
	   keeps a usable floor instead of being clipped away. */
	@media (max-height: 520px) {
		.emblem {
			width: 12px;
			height: 12px;
		}
		.name {
			font-size: 0.52rem;
			line-height: 1.05;
		}
		.readout {
			font-size: 0.44rem;
		}
	}
	.dock {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		flex: 1 1 auto;
		/* Never collapse: ship tokens must stay visible on every tile. */
		min-height: 16px;
		/* Inset shadow, not a border: a 1px border would eat 2px from the
		   grid content box and shrink every ship row below legibility. */
		box-shadow: inset 0 0 0 1px var(--border);
		background: rgb(6 10 19 / 0.45);
	}
	.earth-badge {
		position: absolute;
		top: 38%;
		left: 50%;
		transform: translateX(-50%);
		padding: 3px 7px;
		font-family: var(--font-mono);
		font-size: 0.72rem;
		font-weight: 700;
		color: #03121a;
		background: var(--signal-mint);
		border-radius: 4px;
		pointer-events: none;
		animation: rise 750ms ease-out forwards;
		z-index: 3;
	}
	.tile.warp {
		border-color: var(--signal-violet);
		box-shadow: 0 0 0 1px var(--signal-violet), 0 0 18px rgb(143 123 255 / 0.55);
	}
	.tile.capture {
		border-color: var(--signal-crimson);
		box-shadow: 0 0 0 1px var(--signal-crimson), 0 0 18px rgb(255 92 119 / 0.55);
	}
	@keyframes rise {
		from {
			opacity: 1;
			transform: translate(-50%, 0);
		}
		to {
			opacity: 0;
			transform: translate(-50%, -26px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.earth-badge {
			animation: none;
		}
	}
</style>
