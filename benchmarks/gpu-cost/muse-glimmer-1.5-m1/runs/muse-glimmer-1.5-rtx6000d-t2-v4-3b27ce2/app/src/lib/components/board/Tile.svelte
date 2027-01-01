<script lang="ts">
	import type { Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		playerIds,
		activePlayerId,
		fx = null,
	}: {
		space: Space;
		playerIds: number[];
		activePlayerId: number;
		fx: "warp" | "capture" | null;
	} = $props();

	const indexLabel = $derived(String(space.index).padStart(2, "0"));
	const isProperty = $derived(space.kind === "property");
	const isGalaxy = $derived(space.kind === "galaxy");
</script>

<div
	role="group"
	class="tile {fx ? `tile--${fx}` : ''}"
	data-index={space.index}
	data-kind={space.kind}
	data-name={space.name}
	style="--ribbon: var({space.colorToken})"
	aria-label="Sector {indexLabel} {space.name}{isProperty && space.kind === 'property' ? `, ${space.price} credits` : ''}{isGalaxy && space.kind === 'galaxy' ? `, base rent ${space.rentTiers[0]} credits` : ''}"
>
	<div class="ribbon">
		<span class="index">{indexLabel}</span>
		<svg class="emblem" viewBox="0 0 24 24" aria-hidden="true">
			{#if space.kind === "go"}
				<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6" />
				<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="1.2" />
			{:else if space.kind === "wormhole"}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="1.6" fill="currentColor" />
			{:else if space.kind === "blackhole"}
				<ellipse cx="12" cy="12" rx="10" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="3.4" fill="#060a13" stroke="currentColor" stroke-width="1.6" />
			{:else if isGalaxy}
				<path d="M12 12 m-8 0 a8 8 0 0 1 8 8 a5 5 0 0 0 -5 -5 a2.5 2.5 0 0 1 2.5 -2.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="1.8" fill="currentColor" />
			{:else if space.kind === "anomaly"}
				<path d="M12 4 L20 19 L4 19 Z" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="14" r="2.2" fill="currentColor" />
			{:else if space.kind === "subspace"}
				<path d="M5 15 A9 9 0 0 1 19 15" fill="none" stroke="currentColor" stroke-width="1.6" />
				<path d="M12 15 L19 21 M12 15 L5 21" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="15" r="1.8" fill="currentColor" />
			{:else if space.name === "Saturn"}
				<circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="currentColor" stroke-width="1.2" />
			{:else if space.name === "The Moon"}
				<path d="M17 15 A6 6 0 1 1 9 7 A4.5 4.5 0 0 0 17 15 Z" fill="currentColor" />
			{:else}
				<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="9.5" cy="9.5" r="1.4" fill="currentColor" opacity="0.7" />
			{/if}
		</svg>
	</div>
	<div class="tile-body">
		<span class="tile-name">{space.name}</span>
		{#if isProperty && space.kind === "property"}
			<span class="tile-price">{space.price} CR</span>
		{:else if isGalaxy && space.kind === "galaxy"}
			<span class="tile-price">RENT {space.rentTiers[0]} CR</span>
		{/if}
	</div>
	<div class="dock" role="group" aria-label="Ship docking bay">
		{#each [0, 1, 2, 3] as slot (slot)}
			<span class="dock-slot">
				{#if playerIds[slot] !== undefined}
					<ShipToken playerId={playerIds[slot]} position={space.index} active={playerIds[slot] === activePlayerId} />
				{/if}
			</span>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		overflow: hidden;
		border: 1px solid #1b2537;
		border-radius: 0.45rem;
		background: linear-gradient(180deg, #111b2f, #0a101d);
		color: #e9eefb;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 4px 10px rgba(0, 0, 0, 0.5);
	}
	.tile--warp {
		animation: warp-pulse 750ms ease-out;
		border-color: #8f7bff;
	}
	.tile--capture {
		animation: capture-pulse 700ms ease-out;
		border-color: #ff5c77;
	}
	@keyframes warp-pulse {
		0% { box-shadow: 0 0 0 0 rgba(143, 123, 255, 0.9); }
		100% { box-shadow: 0 0 0 14px rgba(143, 123, 255, 0); }
	}
	@keyframes capture-pulse {
		0% { box-shadow: 0 0 0 0 rgba(255, 92, 119, 0.9); }
		100% { box-shadow: 0 0 0 14px rgba(255, 92, 119, 0); }
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		padding: 0.2rem 0.35rem;
		background: var(--ribbon);
		color: #060a13;
	}
	.index {
		font-family: "Spline Sans Mono", monospace;
		font-size: clamp(0.55rem, 1.1vw, 0.8rem);
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.emblem {
		width: clamp(14px, 2vw, 20px);
		height: clamp(14px, 2vw, 20px);
		flex: none;
	}
	.tile-body {
		display: flex;
		flex-direction: column;
		justify-content: center;
		padding: 0.2rem 0.35rem;
		min-height: 0;
	}
	.tile-name {
		font-family: "Chakra Petch", sans-serif;
		font-size: clamp(0.55rem, 1.3vw, 0.85rem);
		font-weight: 600;
		line-height: 1.15;
		min-width: 0;
		white-space: normal;
		overflow-wrap: break-word;
	}
	.tile-price {
		font-family: "Spline Sans Mono", monospace;
		font-size: clamp(0.5rem, 1vw, 0.7rem);
		color: #9aa7c0;
		min-width: 0;
		white-space: normal;
		overflow-wrap: break-word;
	}
	.dock {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		padding: 0.25rem;
		margin-top: auto;
		min-height: 36px;
		border-top: 1px solid #1b2537;
		background: #0d1526;
	}
	.dock-slot {
		display: grid;
		place-items: center;
		min-width: 0;
		min-height: 0;
		border: 1px solid #1b2537;
		border-radius: 2px;
	}
	@media (max-width: 767px) {
		/* Narrow tiles: keep the full name and price visible, wrapping at
		   word boundaries only — never mid-word, never truncated. */
		.ribbon {
			padding: 0.15rem;
		}
		.index {
			font-size: 0.5rem;
		}
		.tile-body {
			padding: 0.15rem 0.2rem;
		}
		.tile-name {
			font-size: 0.55rem;
			line-height: 1.1;
			letter-spacing: -0.02em;
			overflow-wrap: normal;
		}
		.tile-price {
			font-size: 0.5rem;
			line-height: 1.1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile--warp,
		.tile--capture {
			animation: none;
		}
	}
</style>
