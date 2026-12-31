<script lang="ts">
	import { GO_CREDITS } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import { cellCenterPercent } from "./geometry";

	// Board-space coordinates: the 8×8 topology maps to a 0..8 viewBox so the
	// warp beam stretches with any viewport aspect (non-scaling strokes keep
	// line weight crisp under the stretch).
	const CELL = 1;
	const toBoardX = (percentX: number) => (percentX / 100) * 8 * CELL;
	const toBoardY = (percentY: number) => (percentY / 100) * 8 * CELL;
</script>

<div class="fx-layer pointer-events-none absolute inset-0" aria-hidden="true">
	{#each gameStore.fxList as fx (fx.id)}
		{#if fx.kind === "warp"}
			{@const a = cellCenterPercent(fx.from)}
			{@const b = cellCenterPercent(fx.to)}
			<svg class="warp-beam" viewBox="0 0 8 8" preserveAspectRatio="none">
				<line
					x1={toBoardX(a.x)}
					y1={toBoardY(a.y)}
					x2={toBoardX(b.x)}
					y2={toBoardY(b.y)}
					class="warp-beam-glow"
					vector-effect="non-scaling-stroke"
				/>
				<line
					x1={toBoardX(a.x)}
					y1={toBoardY(a.y)}
					x2={toBoardX(b.x)}
					y2={toBoardY(b.y)}
					class="warp-beam-core"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
			<div class="warp-portal warp-portal-a" style="left: {a.x}%; top: {a.y}%;">
				<span class="warp-ring"></span>
				<span class="warp-shock"></span>
			</div>
			<div class="warp-portal warp-portal-b" style="left: {b.x}%; top: {b.y}%;">
				<span class="warp-ring"></span>
				<span class="warp-shock"></span>
			</div>
		{:else if fx.kind === "capture"}
			{@const c = cellCenterPercent(fx.to)}
			<div class="capture-fx" style="left: {c.x}%; top: {c.y}%;">
				<span class="capture-disk"></span>
				<span class="capture-spiral"></span>
			</div>
		{:else}
			{@const e = cellCenterPercent(fx.from)}
			<div class="flyby-fx" style="left: {e.x}%; top: {e.y}%;">
				<span class="flyby-ring"></span>
				<span class="flyby-badge">+{GO_CREDITS} CR</span>
			</div>
		{/if}
	{/each}
</div>

<style>
	.fx-layer {
		z-index: 25;
	}

	/* — Wormhole warp — */
	.warp-beam {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.warp-beam-glow {
		stroke: color-mix(in srgb, var(--signal-violet) 55%, transparent);
		stroke-width: 7;
		stroke-linecap: round;
		animation: warp-dash 800ms ease-out both;
	}

	.warp-beam-core {
		stroke: var(--signal-ion);
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-dasharray: 6 5;
		animation: warp-dash 800ms linear both;
	}

	.warp-portal {
		position: absolute;
		width: 12%;
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
	}

	.warp-ring {
		position: absolute;
		inset: 0;
		border-radius: 50%;
		border: 2px solid var(--signal-violet);
		box-shadow:
			0 0 14px color-mix(in srgb, var(--signal-violet) 70%, transparent),
			inset 0 0 10px color-mix(in srgb, var(--signal-ion) 45%, transparent);
		animation: warp-spin 800ms linear both;
	}

	.warp-shock {
		position: absolute;
		inset: -30%;
		border-radius: 50%;
		border: 2px solid var(--signal-ion);
		animation: ring-shock 800ms ease-out both;
	}

	/* — Black Hole capture — */
	.capture-fx {
		position: absolute;
		width: 16%;
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
	}

	.capture-disk {
		position: absolute;
		inset: 0;
		border-radius: 50%;
		border: 2px solid var(--signal-crimson);
		box-shadow:
			0 0 16px color-mix(in srgb, var(--signal-crimson) 65%, transparent),
			inset 0 0 12px color-mix(in srgb, var(--signal-amber) 50%, transparent);
		transform: rotateX(58deg);
		animation: capture-spin 750ms linear both;
	}

	.capture-spiral {
		position: absolute;
		inset: -20%;
		border-radius: 50%;
		border: 1.5px dashed var(--signal-amber);
		animation: capture-suck 750ms ease-in both;
	}

	/* — Earth flyby grant badge — */
	.flyby-fx {
		position: absolute;
		width: 10%;
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
	}

	.flyby-ring {
		position: absolute;
		inset: -40%;
		border-radius: 50%;
		border: 2px solid var(--signal-mint);
		animation: ring-shock 650ms ease-out both;
	}

	.flyby-badge {
		position: absolute;
		left: 50%;
		top: -10%;
		transform: translateX(-50%);
		padding: 2px 6px;
		border: 1px solid var(--signal-mint);
		border-radius: 3px;
		background: color-mix(in srgb, var(--card) 88%, transparent);
		font-family: var(--font-mono);
		font-size: 10px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.1em;
		white-space: nowrap;
		color: var(--signal-mint);
		animation: flyby-badge 650ms ease-out both;
	}

	@media (prefers-reduced-motion: reduce) {
		.warp-beam-glow,
		.warp-beam-core,
		.warp-ring,
		.warp-shock,
		.capture-disk,
		.capture-spiral,
		.flyby-ring,
		.flyby-badge {
			animation-duration: 1ms;
		}
	}
</style>