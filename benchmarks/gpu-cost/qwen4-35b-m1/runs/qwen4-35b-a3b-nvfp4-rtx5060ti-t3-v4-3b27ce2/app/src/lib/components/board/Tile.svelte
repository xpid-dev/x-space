<script lang="ts">
	import { EARTH_GRANT, accentForSpace } from "$lib/engine/board";
	import type { Space } from "$lib/engine/types";
	import { choreographer } from "$lib/motion/choreography.svelte";
	import { getRingCell } from "./geometry";
	import TileEmblem from "./TileEmblem.svelte";

	let { space }: { space: Space } = $props();

	const cell = $derived(getRingCell(space.index));
	const accent = $derived(accentForSpace(space));
	const orbital = $derived(String(space.index).padStart(2, "0"));
	const activeFx = $derived(
		choreographer.fx !== null && choreographer.fx.space === space.index
			? choreographer.fx
			: null,
	);
</script>

<div
	class="tile"
	class:tile-corner={space.kind === "corner"}
	style:--accent={accent}
	style:grid-row={cell.row + 1}
	style:grid-column={cell.col + 1}
	data-space={space.index}
	data-kind={space.kind}
	title={space.name}
>
	<div class="tile-ribbon">
		<span class="tile-index">{orbital}</span>
		<span class="tile-emblem"><TileEmblem space={space} /></span>
	</div>
	<div class="tile-body">
		<div class="tile-name">{space.name}</div>
		{#if space.kind === "property" || space.kind === "galaxy"}
			<div class="tile-price">{space.price} CR</div>
		{/if}
	</div>
	<div class="tile-dock" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
	{#if activeFx}
		{#key activeFx.nonce}
			<div class="tile-fx" data-fx={activeFx.kind} aria-hidden="true">
				{#if activeFx.kind === "grant"}
					<div class="fx-grant">+{EARTH_GRANT} CR</div>
				{:else}
					<div class="fx-ring"></div>
					{#if activeFx.kind === "warp"}
						<div class="fx-ring fx-ring-delayed"></div>
					{/if}
				{/if}
			</div>
		{/key}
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
		border: 1px solid var(--border);
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.05) 0%, rgba(233, 238, 251, 0) 14%),
			linear-gradient(160deg, var(--surface-elevated) 0%, var(--card) 78%);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.06);
	}

	.tile-corner {
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.06) 0%, rgba(233, 238, 251, 0) 16%),
			linear-gradient(160deg, var(--surface-bezel) 0%, var(--card) 82%);
	}

	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		flex: none;
		height: clamp(11px, 2.3cqw, 19px);
		padding: 0 clamp(2px, 0.5cqw, 6px);
		background:
			linear-gradient(90deg, color-mix(in srgb, var(--accent) 34%, transparent), transparent 82%),
			var(--muted);
		border-bottom: 1px solid color-mix(in srgb, var(--accent) 55%, var(--border));
		color: var(--accent);
	}

	.tile-index {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(7px, 1.15cqw, 10px);
		letter-spacing: 0.08em;
		color: var(--foreground);
		opacity: 0.92;
	}

	.tile-emblem {
		display: inline-flex;
		height: calc(clamp(11px, 2.3cqw, 19px) - 5px);
		aspect-ratio: 1;
		flex: none;
	}

	.tile-body {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 1px;
		flex: 1 1 auto;
		min-height: 0;
		padding: clamp(1px, 0.4cqw, 5px) clamp(2px, 0.5cqw, 6px);
	}

	.tile-name {
		font-family: var(--font-display);
		font-weight: 600;
		line-height: 1.12;
		letter-spacing: 0.02em;
		font-size: clamp(8px, 1.42cqw, 11.5px);
		color: var(--foreground);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		/* Long words ("Transmission") must break so the clamp lands on an
		   ellipsis instead of slicing a glyph run mid-word. */
		overflow-wrap: break-word;
		overflow: hidden;
	}

	.tile-price {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(7px, 1.05cqw, 9.5px);
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
	}

	/* Phone-width boards: prices are decorative in Milestone 1 (no economy
	   actions yet) — dropping them buys the two-line name room back. */
	@container (max-width: 420px) {
		.tile-price {
			display: none;
		}
	}

	.tile-dock {
		/* Flex child (not absolute): reserves the bottom 40% of the tile so
		   names/prices can never collide with the docking bay. */
		flex: 0 0 40%;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		pointer-events: none;
		background: rgba(6, 10, 19, 0.35);
		border-top: 1px solid rgba(27, 37, 55, 0.9);
	}

	.tile-dock i {
		border: 0.5px solid rgba(42, 56, 82, 0.55);
		box-shadow: inset 0 0 6px rgba(6, 10, 19, 0.5);
	}

	.tile-fx {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 5;
	}

	.fx-ring {
		position: absolute;
		inset: 6%;
		border-radius: 10px;
		border: 2px solid var(--fx-color, var(--signal-ion));
		box-shadow: 0 0 14px var(--fx-color, var(--signal-ion));
		animation: fx-ring-pulse 520ms cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
	}

	.fx-ring-delayed {
		animation-delay: 140ms;
		opacity: 0;
	}

	[data-fx="warp"] .fx-ring {
		--fx-color: var(--signal-violet);
		border-radius: 50%;
		animation: fx-portal 620ms cubic-bezier(0.3, 0.6, 0.3, 1) forwards;
	}

	[data-fx="capture"] .fx-ring {
		--fx-color: var(--signal-crimson);
		border-radius: 50%;
		animation: fx-accretion 760ms cubic-bezier(0.4, 0, 0.6, 1) forwards;
	}

	[data-fx="release"] .fx-ring {
		--fx-color: var(--signal-mint);
	}

	.fx-grant {
		position: absolute;
		left: 50%;
		top: 34%;
		transform: translate(-50%, -50%);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(8px, 1.3cqw, 13px);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--signal-mint);
		text-shadow: 0 0 10px rgba(79, 227, 165, 0.65);
		animation: fx-grant-drift 720ms cubic-bezier(0.2, 0.6, 0.3, 1) forwards;
		z-index: 6;
	}

	/* Reduced motion: reuse the scoped selectors above — equal specificity +
	   later source order wins (see app.css note). 0.01ms keeps `forwards` fill
	   so fx layers snap straight to their hidden end frame. */
	@media (prefers-reduced-motion: reduce) {
		.fx-ring,
		[data-fx="warp"] .fx-ring,
		[data-fx="capture"] .fx-ring,
		.fx-grant {
			animation-duration: 0.01ms;
		}
	}
</style>