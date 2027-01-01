<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		tokens,
		active = false,
		fx = null,
		rail = false,
	}: {
		space: Space;
		tokens: Player[];
		active?: boolean;
		fx?: "warp" | "capture" | "earth" | null;
		/** Wide side-rail column (1 or 8): room for larger name type. */
		rail?: boolean;
	} = $props();

	const displayName = $derived(
		space.name.replace(/\S{8,}/g, (word) => {
			const mid = Math.floor(word.length / 2);
			return `${word.slice(0, mid)}\u00AD${word.slice(mid)}`;
		}),
	);
	const ribbon = $derived(
		space.kind === "property"
			? space.sectorVar
			: space.kind === "galaxy"
				? "--space-galaxy"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "--space-anomaly"
						: "--space-subspace"
					: space.corner === "earth"
						? "--corner-earth"
						: space.corner === "black-hole"
							? "--corner-blackhole"
							: "--corner-wormhole",
	);
	const readout = $derived(
		space.kind === "property"
			? `${space.price} CR · RENT ${space.baseRent}`
			: space.kind === "galaxy"
				? "WARP GATE"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "EVENT CARDS"
						: "TRANSMISSIONS"
					: space.corner === "earth"
						? "+200 CR GRANT"
						: space.corner === "black-hole"
							? "EVENT HORIZON"
							: "WARP 14",
	);
</script>

<div
	class="tile"
	class:active
	class:rail
	data-testid="tile-{space.index}"
	data-fx={fx ?? ""}
	style="--ribbon: var({ribbon})"
>
	<div class="ribbon">
		<span class="idx">{String(space.index).padStart(2, "0")}</span>
		{#if space.kind === "property"}<span class="ribbon-price">{space.price} CR</span>{/if}
		<svg class="emblem" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			{#if space.kind === "property"}
				<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="2.4" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="11" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.7" />
			{:else if space.kind === "galaxy"}
				<path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" stroke-width="2" />
				<path d="M12 7a5 5 0 1 0 5 5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="1.8" fill="currentColor" />
			{:else if space.kind === "card"}
				{#if space.deck === "anomaly"}
					<path d="M12 3 L19 17 L5 17 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
					<circle cx="12" cy="14" r="1.8" fill="currentColor" />
				{:else}
					<path d="M4 12a8 8 0 1 1 16 0" fill="none" stroke="currentColor" stroke-width="2" />
					<circle cx="12" cy="12" r="2" fill="currentColor" />
					<path d="M12 14 L12 20" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
				{/if}
			{:else if space.corner === "earth"}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
				<path d="M4 12h16M12 4c-2.4 2.6-2.4 13.4 0 16M12 4c2.4 2.6 2.4 13.4 0 16" fill="none" stroke="currentColor" stroke-width="1.2" />
			{:else if space.corner === "black-hole"}
				<circle cx="12" cy="12" r="4" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-18 12 12)" />
			{:else}
				<path d="M5 5c7 2 7 12 14 14M19 5c-7 2-7 12-14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
				<circle cx="12" cy="12" r="2" fill="currentColor" />
			{/if}
		</svg>
	</div>
	<!-- Soft hyphens at the midpoint of long words (8+ chars) so names
		 wrap as ANDRO-MEDA / TRANSMIS-SION instead of arbitrary mid-word
		 splits; shorter words wrap only at spaces. -->
	<p class="name" title={space.name}>{displayName}</p>
	{#if space.kind === "property"}<p class="price-line">{space.price} CR</p>{/if}
	<p class="readout">{readout}</p>
	<div class="dock" aria-hidden="false">
		{#each tokens as player (player.id)}
			<div class="dock-cell" data-testid="ship-token-{player.id}" data-position={space.index}>
				<ShipToken hull={player.hull} color={player.color} name={player.name} {active} />
			</div>
		{/each}
		{#each Array.from({ length: Math.max(0, 4 - tokens.length) }, (_, i) => i) as slot (slot)}
			<div class="dock-cell empty" data-slot={slot}></div>
		{/each}
	</div>
	{#if fx === "warp"}
		<div class="fx-ring warp" aria-hidden="true"></div>
	{/if}
	{#if fx === "capture"}
		<div class="fx-ring capture" aria-hidden="true"></div>
	{/if}
	{#if fx === "earth"}
		<div class="earth-badge" aria-hidden="true">+200 CR</div>
	{/if}
</div>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.55);
		padding: 3px;
	}
	.tile.active {
		border-color: var(--signal-ion);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 0 0 1px var(--signal-ion), 0 0 14px rgba(75, 225, 255, 0.35);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		background: var(--ribbon);
		color: #060a13;
		padding: 1px 5px;
		border-radius: 2px;
		min-width: 0;
	}
	.idx {
		font-family: var(--font-mono);
		font-size: clamp(9px, 1.4vw, 13px);
		font-weight: 700;
		letter-spacing: 0.12em;
		font-variant-numeric: tabular-nums;
		flex: none;
	}
	.emblem {
		width: clamp(12px, 1.8vw, 18px);
		height: clamp(12px, 1.8vw, 18px);
		flex: none;
		min-width: 0;
	}
	.price-line {
		display: none;
	}
	.name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: clamp(9px, 1.5vw, 14px);
		line-height: 1.15;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		overflow-wrap: normal;
		word-break: normal;
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		margin-top: 3px;
		min-height: 0;
	}
	.readout {
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.2vw, 11px);
		color: var(--muted-foreground);
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.ribbon-price {
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.2vw, 11px);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		flex: none;
		white-space: nowrap;
	}
	@media (max-width: 900px) and (orientation: portrait) {
		.readout {
			display: none;
		}
		/* Two-word names wrap to two lines at tablet width; allow a third
			 line instead of truncating, shrinking the name slightly. */
		.name {
			font-size: 10px;
			-webkit-line-clamp: 3;
			line-clamp: 3;
		}
		.dock {
			min-height: 14px;
		}
	}
	@media (max-width: 640px) {
		.tile {
			padding: 1px;
		}
		.ribbon {
			padding: 1px 4px;
			gap: 3px;
		}
		.idx {
			font-size: 8px;
		}
		.emblem {
			width: 10px;
			height: 10px;
		}
		/* Price moves below the name: idx + price + emblem cannot fit a
			 ~43px ribbon without overflowing the tile. */
		.ribbon-price {
			display: none;
		}
		/* Names wrap at word boundaries / soft hyphens (see displayName)
			instead of shrinking to microtype. Narrow 1fr columns (~42px)
			cap at 7.5px; wide rails keep 9.5px. */
		.price-line {
			display: block;
			font-family: var(--font-mono);
			font-size: 9.5px;
			font-weight: 700;
			letter-spacing: 0.04em;
			color: var(--foreground);
			white-space: nowrap;
			line-height: 1.1;
			margin-top: 1px;
		}
		.name {
			font-size: 7.5px;
			line-height: 1.1;
			letter-spacing: -0.02em;
			-webkit-line-clamp: 3;
			line-clamp: 3;
			margin-top: 1px;
			overflow-wrap: normal;
			hyphens: manual;
		}
		.tile.rail .name {
			font-size: 9.5px;
		}
		/* Single token row: hides empty dock cells so real ships get the
			full tile width, and frees height for the name/price above. */
		.dock {
			flex: none;
			height: 12px;
			margin-top: 1px;
			grid-template-columns: repeat(4, 1fr);
			grid-template-rows: 1fr;
			gap: 1px;
		}
		.dock-cell.empty {
			display: none;
		}
		.dock-cell {
			border: none;
			background: none;
		}
	}
	.dock {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		margin-top: 3px;
		min-height: 0;
	}
	.dock-cell {
		display: grid;
		place-items: center;
		background: rgba(6, 10, 19, 0.55);
		border: 1px dashed rgba(133, 147, 173, 0.35);
		border-radius: 3px;
		min-height: 0;
	}
	.dock-cell.empty {
		opacity: 0.4;
	}
	.fx-ring {
		position: absolute;
		inset: 4px;
		border-radius: 50%;
		pointer-events: none;
	}
	.fx-ring.warp {
		border: 3px solid var(--signal-violet);
		box-shadow: 0 0 24px var(--signal-violet), inset 0 0 18px rgba(143, 123, 255, 0.6);
		animation: fx-expand 0.42s ease-out forwards;
	}
	.fx-ring.capture {
		border: 3px solid var(--signal-crimson);
		box-shadow: 0 0 24px var(--signal-crimson), inset 0 0 18px rgba(255, 92, 119, 0.6);
		animation: fx-expand 0.42s ease-out forwards;
	}
	@keyframes fx-expand {
		from {
			transform: scale(0.4);
			opacity: 0.2;
		}
		to {
			transform: scale(1.15);
			opacity: 1;
		}
	}
	.earth-badge {
		position: absolute;
		top: 28%;
		left: 50%;
		transform: translateX(-50%);
		font-family: var(--font-mono);
		font-weight: 700;
		color: var(--signal-mint);
		background: rgba(6, 10, 19, 0.85);
		border: 1px solid var(--signal-mint);
		padding: 2px 6px;
		border-radius: 3px;
		animation: earth-float 0.7s ease-out forwards;
		pointer-events: none;
		z-index: 3;
	}
	@keyframes earth-float {
		from {
			opacity: 0;
			transform: translate(-50%, 8px);
		}
		30% {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: translate(-50%, -16px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.fx-ring,
		.earth-badge {
			animation: none;
		}
	}
</style>
