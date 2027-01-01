<script lang="ts">
	import type { Space } from "$lib/engine/types";
	import type { TileRect } from "./boardGeometry";
	import ShipToken from "./ShipToken.svelte";
	import type { Player } from "$lib/engine/types";

	let {
		space,
		rect,
		ships,
		active,
		hopping = false,
		fx,
	}: {
		space: Space;
		rect: TileRect;
		ships: Player[];
		active: boolean;
		hopping: boolean;
		fx: "warp" | "trapped" | "earth" | null;
	} = $props();

	const pad = (n: number) => String(n).padStart(2, "0");

	const ribbon = $derived(
		space.kind === "property"
			? `var(--sector-${space.sectorId})`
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
					? "EVENT"
					: "DIVIDEND",
	);
</script>

<section
	class="tile {active ? 'tile--active' : ''} {fx ? `tile--fx-${fx}` : ''}"
	style="left: {rect.left}%; top: {rect.top}%; width: {rect.width}%; height: {rect.height}%;"
	data-testid="tile"
	data-space={space.index}
	aria-label="Sector {pad(space.index)}: {space.name}"
>
	<div class="tile__ribbon" style="--ribbon: {ribbon}">
		<span class="tile__index">{pad(space.index)}</span>
		<svg viewBox="0 0 24 24" class="tile__emblem" aria-hidden="true" style="color: var(--ribbon)">
			{#if space.kind === "corner" && space.corner === "earth"}
				<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.6" />
				<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(-18 12 12)" />
			{:else if space.kind === "corner" && space.corner === "black-hole"}
				<ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="3.4" fill="currentColor" />
			{:else if space.kind === "corner"}
				<path d="M12 3a9 9 0 1 1-8.6 6" fill="none" stroke="currentColor" stroke-width="1.6" />
				<path d="M12 21a9 9 0 1 0 8.6-6" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="12" cy="12" r="2.6" fill="currentColor" />
			{:else if space.kind === "galaxy"}
				<path d="M12 12c0-4 3-6 6-6 2 0 4 1.5 4 3.5C22 13 19 16 15 16c-5 0-9-3-9-8" fill="none" stroke="currentColor" stroke-width="1.5" />
				<circle cx="12" cy="12" r="2" fill="currentColor" />
			{:else if space.kind === "card"}
				{#if space.deck === "anomaly"}
					<path d="M12 4 L20 19 L4 19 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
					<path d="M12 10 L12 15" stroke="currentColor" stroke-width="1.6" />
				{:else}
					<path d="M5 16 Q12 8 19 16 Q12 12 5 16 Z" fill="none" stroke="currentColor" stroke-width="1.6" />
					<path d="M12 12 L12 19" stroke="currentColor" stroke-width="1.6" />
					<circle cx="12" cy="19" r="1.6" fill="currentColor" />
				{/if}
			{:else}
				<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.6" />
				<circle cx="9.5" cy="10" r="1" fill="currentColor" />
				<circle cx="14.5" cy="13.5" r="1.2" fill="currentColor" />
			{/if}
		</svg>
	</div>
	<p class="tile__name">{space.name}</p>
	<p class="tile__readout">{readout}</p>
	<div class="tile__dock">
		{#each ships as player (player.id)}
			<ShipToken {player} {hopping} />
		{/each}
	</div>
</section>

<style>
	.tile {
		position: absolute;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		border-radius: 6px;
		box-shadow:
			inset 0 1px 0 rgb(233 238 251 / 0.08),
			0 4px 14px rgb(0 0 0 / 0.45);
		color: var(--foreground);
	}
	.tile--active {
		border-color: var(--signal-ion);
		box-shadow:
			inset 0 1px 0 rgb(233 238 251 / 0.12),
			0 0 0 1px var(--signal-ion),
			0 0 18px rgb(75 225 255 / 0.35);
	}
	.tile__ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		padding: 2px 5px;
		background: color-mix(in srgb, var(--ribbon) 22%, #060a13);
		border-bottom: 2px solid var(--ribbon);
		color: var(--ribbon);
	}
	.tile__index {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		font-variant-numeric: tabular-nums;
		color: var(--foreground);
	}
	.tile__emblem {
		width: 14px;
		height: 14px;
		flex: none;
	}
	.tile__name {
		padding: 3px 5px 0;
		font-size: clamp(0.55rem, 1.8vw, 0.68rem);
		font-weight: 600;
		line-height: 1.15;
		overflow-wrap: break-word;
		hyphens: auto;
	}
	@media (max-width: 520px) {
		.tile__name {
			font-size: 0.44rem;
			padding: 2px 2px 0;
		}
		.tile__readout {
			font-size: 0.48rem;
			padding: 1px 2px 0;
		}
		.tile__ribbon {
			padding: 1px 3px;
		}
	}
	.tile__readout {
		padding: 1px 5px 0;
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		overflow-wrap: break-word;
	}
	.tile__dock {
		margin-top: auto;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 1px;
		padding: 3px;
		min-height: 0;
	}
	@keyframes fx-warp {
		0%, 100% { box-shadow: 0 0 0 1px var(--signal-violet); }
		50% { box-shadow: 0 0 26px 4px rgb(143 123 255 / 0.7); }
	}
	@keyframes fx-trap {
		0%, 100% { box-shadow: 0 0 0 1px var(--signal-crimson); }
		50% { box-shadow: 0 0 26px 4px rgb(255 92 119 / 0.65); }
	}
	@keyframes fx-earth {
		0%, 100% { box-shadow: 0 0 0 1px var(--signal-mint); }
		50% { box-shadow: 0 0 24px 4px rgb(79 227 165 / 0.6); }
	}
	.tile--fx-warp { animation: fx-warp 0.45s ease-in-out 2; }
	.tile--fx-trapped { animation: fx-trap 0.35s ease-in-out 2; }
	.tile--fx-earth { animation: fx-earth 0.3s ease-in-out 2; }
	@media (prefers-reduced-motion: reduce) {
		.tile--fx-warp, .tile--fx-trapped, .tile--fx-earth { animation: none; }
	}
</style>
