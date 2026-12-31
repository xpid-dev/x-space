<script lang="ts">
	/**
	 * One perimeter tile: sector ribbon (orbital index + emblem), legible name,
	 * price/readout, and the 2×2 ship docking bay. FX overlays (Earth grant
	 * pulse, accretion flare, portal ring) are keyed so each beat re-triggers.
	 */
	import type { Space } from '$lib/engine/types';
	import { padIndex, ribbonVar, tileReadout } from '$lib/view/space-meta';

	import SpaceEmblem from './SpaceEmblem.svelte';
	import type { GridCell } from './geometry';

	let {
		space,
		cell,
		occupied = false,
		earthFxKey = 0,
		captureFxKey = 0,
		portalFxKey = 0,
	}: {
		space: Space;
		cell: GridCell;
		occupied?: boolean;
		earthFxKey?: number;
		captureFxKey?: number;
		portalFxKey?: number;
	} = $props();

	const ribbon = $derived(ribbonVar(space));
	const readout = $derived(tileReadout(space));
	const isCorner = $derived(space.kind === 'corner');
	const isBlackHole = $derived(space.kind === 'corner' && space.cornerId === 'black-hole');
</script>

<article
	class="tile"
	class:tile-corner={isCorner}
	class:tile-blackhole={isBlackHole}
	class:tile-occupied={occupied}
	style:grid-column={`${cell.col + 1}`}
	style:grid-row={`${cell.row + 1}`}
	style:--ribbon={ribbon}
	aria-label={`Sector ${padIndex(space.index)} — ${space.name}`}
	data-space-index={space.index}
>
	<div class="tile-ribbon">
		<span class="tile-index">{padIndex(space.index)}</span>
		<span class="tile-emblem"><SpaceEmblem {space} /></span>
	</div>

	<div class="tile-body">
		<h3 class="tile-name">{space.name}</h3>
		<p class="tile-readout">{readout}</p>
	</div>

	<div class="tile-bay" aria-hidden="true"><i></i><i></i><i></i><i></i></div>

	{#key earthFxKey}
		{#if earthFxKey > 0}
			<div class="tile-fx" aria-hidden="true">
				<span class="earth-ring"></span>
				<span class="earth-badge">+200 CR</span>
			</div>
		{/if}
	{/key}
	{#key captureFxKey}
		{#if captureFxKey > 0}
			<div class="tile-fx" aria-hidden="true">
				<span class="accretion-ring"></span>
			</div>
		{/if}
	{/key}
	{#key portalFxKey}
		{#if portalFxKey > 0}
			<div class="tile-fx" aria-hidden="true">
				<span class="portal-ring"></span>
				<span class="portal-ring portal-ring-b"></span>
			</div>
		{/if}
	{/key}
</article>

<style>
	.tile {
		container-type: size;
		position: relative;
		margin: 1.5px;
		display: flex;
		flex-direction: column;
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.05), rgba(233, 238, 251, 0) 30%),
			var(--surface-elevated);
		border: 1px solid var(--border);
		border-radius: 4px;
		box-shadow:
			0 4px 10px rgba(0, 0, 0, 0.45),
			inset 0 1px 0 rgba(233, 238, 251, 0.08);
		overflow: hidden;
		min-width: 0;
		min-height: 0;
	}

	.tile-corner {
		border-color: color-mix(in srgb, var(--ribbon) 45%, var(--border-strong));
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.06), rgba(233, 238, 251, 0) 34%),
			color-mix(in srgb, var(--ribbon) 7%, var(--surface-elevated));
	}

	.tile-blackhole {
		background:
			linear-gradient(180deg, rgba(255, 92, 119, 0.1), rgba(233, 238, 251, 0) 38%),
			color-mix(in srgb, var(--corner-blackhole) 10%, var(--surface-elevated));
	}

	.tile-ribbon {
		flex: 0 0 auto;
		height: 26cqh;
		min-height: 12px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4%;
		padding: 0 5%;
		background: var(--ribbon);
		color: #060a13;
		border-bottom: 1px solid rgba(6, 10, 19, 0.35);
	}

	.tile-index {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		font-size: clamp(7px, 11cqmin, 12px);
		letter-spacing: 0.08em;
		line-height: 1;
	}

	.tile-emblem {
		width: 17cqmin;
		height: 17cqmin;
		min-width: 9px;
		min-height: 9px;
		display: block;
		color: #060a13;
		opacity: 0.85;
	}

	.tile-body {
		/* Fixed text zone (ribbon 26% + body 39% = 65%) so ships docking in
		   the bay below (top 65%) never collide with the name/readout. */
		flex: 0 0 39%;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.5cqmin;
		padding: 2% 6% 0;
		min-height: 0;
		overflow: hidden;
	}

	/* Tiny phone tiles: drop the decorative readout, keep index + name crisp. */
	@container (max-height: 52px) {
		.tile-readout {
			display: none;
		}
	}

	.tile-name {
		font-family: var(--font-display);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		line-height: 1.08;
		color: var(--foreground);
		font-size: clamp(7.5px, 12.5cqmin, 12px);
		overflow-wrap: anywhere;
	}

	.tile-readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(6.5px, 9.5cqmin, 10px);
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		line-height: 1.1;
		white-space: nowrap;
	}

	/* 2×2 ship docking bay — visible while the tile hosts ships. */
	.tile-bay {
		position: absolute;
		left: 17%;
		top: 65%;
		width: 66%;
		height: 32%;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 4%;
		opacity: 0;
		transition: opacity 220ms ease;
		pointer-events: none;
	}

	.tile-occupied .tile-bay {
		opacity: 1;
	}

	.tile-bay i {
		border: 1px solid color-mix(in srgb, var(--signal-ion) 26%, transparent);
		border-radius: 2px;
		background: rgba(6, 10, 19, 0.35);
	}

	/* ——— FX overlays ——— */
	.tile-fx {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.earth-ring {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 70%;
		aspect-ratio: 1;
		border: 2px solid var(--signal-mint);
		border-radius: 50%;
		transform: translate(-50%, -50%) scale(0.3);
		opacity: 0;
		animation: earth-ring-pulse 620ms ease-out 60ms;
	}

	@keyframes earth-ring-pulse {
		0% {
			transform: translate(-50%, -50%) scale(0.3);
			opacity: 0.95;
		}
		100% {
			transform: translate(-50%, -50%) scale(1.7);
			opacity: 0;
		}
	}

	.earth-badge {
		position: absolute;
		left: 50%;
		top: 8%;
		transform: translateX(-50%);
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: clamp(7px, 11cqmin, 11px);
		letter-spacing: 0.1em;
		color: var(--signal-mint);
		text-shadow: 0 0 8px rgba(79, 227, 165, 0.65);
		animation: earth-badge-float 750ms ease-out;
		white-space: nowrap;
	}

	@keyframes earth-badge-float {
		0% {
			opacity: 0;
			transform: translate(-50%, 6px);
		}
		18% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -16px);
		}
	}

	.accretion-ring {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 92%;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 2px solid var(--corner-blackhole);
		box-shadow:
			0 0 14px rgba(255, 92, 119, 0.55),
			inset 0 0 10px rgba(255, 184, 77, 0.4);
		transform: translate(-50%, -50%) rotate(0deg) scale(0.4);
		opacity: 0;
		animation: accretion-flare 700ms ease-out;
	}

	@keyframes accretion-flare {
		0% {
			transform: translate(-50%, -50%) rotate(0deg) scale(0.4);
			opacity: 0;
		}
		25% {
			opacity: 1;
		}
		100% {
			transform: translate(-50%, -50%) rotate(160deg) scale(1.25);
			opacity: 0;
		}
	}

	.portal-ring {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 84%;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 2px solid var(--corner-wormhole);
		box-shadow: 0 0 16px rgba(143, 123, 255, 0.6);
		transform: translate(-50%, -50%) scale(0.3);
		opacity: 0;
		animation: portal-open 750ms ease-out;
	}

	.portal-ring-b {
		border-color: var(--signal-ion);
		animation-delay: 120ms;
	}

	@keyframes portal-open {
		0% {
			transform: translate(-50%, -50%) scale(0.3) rotate(0deg);
			opacity: 0;
		}
		30% {
			opacity: 1;
		}
		100% {
			transform: translate(-50%, -50%) scale(1.35) rotate(200deg);
			opacity: 0;
		}
	}

	/* Reduced motion: collapse FX beats to instant state (DESIGN-BRIEF §5). */
	@media (prefers-reduced-motion: reduce) {
		.tile-bay {
			transition: none;
		}
		.earth-ring,
		.earth-badge,
		.accretion-ring,
		.portal-ring {
			animation: none;
			opacity: 0;
		}
	}
</style>