<script lang="ts">
	import { choreography } from '../../stores/choreography.svelte';
	import { tileCenter, type BoardMetrics } from './geometry';

	let { metrics }: { metrics: BoardMetrics } = $props();

	const anyTrapped = $derived(
		choreography.tokens.some((token) => token.mode === 'captured' || token.mode === 'held'),
	);
</script>

<div class="fx-layer" aria-hidden="true">
	{#if choreography.warpFx}
		{@const fx = choreography.warpFx}
		{@const from = tileCenter(fx.from, metrics)}
		{@const to = tileCenter(fx.to, metrics)}
		<div class="warp-fx">
			<svg
				class="warp-svg"
				width={metrics.width}
				height={metrics.height}
				viewBox="0 0 {metrics.width} {metrics.height}"
			>
				<defs>
					<linearGradient id="warp-grad" gradientUnits="userSpaceOnUse" x1={from.cx} y1={from.cy} x2={to.cx} y2={to.cy}>
						<stop offset="0%" stop-color="var(--corner-wormhole)" />
						<stop offset="100%" stop-color="var(--signal-ion)" />
					</linearGradient>
				</defs>
				<line
					class="warp-streak"
					x1={from.cx}
					y1={from.cy}
					x2={to.cx}
					y2={to.cy}
					pathLength="1"
					stroke="url(#warp-grad)"
					stroke-width="3"
					stroke-linecap="round"
				/>
			</svg>
			<div class="portal portal-in" style="left: {from.cx}px; top: {from.cy}px;"></div>
			<div class="portal portal-out" style="left: {to.cx}px; top: {to.cy}px;"></div>
		</div>
	{/if}

	{#if choreography.grantFx}
		{@const grant = choreography.grantFx}
		{@const earth = tileCenter(0, metrics)}
		{#key grant.seq}
			<div class="grant-badge" style="left: {earth.cx}px; top: {earth.cy}px;">
				+{grant.amount} CR
			</div>
		{/key}
	{/if}

	{#if anyTrapped}
		{@const hole = tileCenter(14, metrics)}
		<div class="accretion" style="left: {hole.cx}px; top: {hole.cy}px;"></div>
	{/if}
</div>

<style>
	.fx-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 40;
	}

	/* ── Wormhole warp set-piece ─────────────────────────────────────── */
	.warp-fx {
		position: absolute;
		inset: 0;
	}

	.warp-svg {
		position: absolute;
		inset: 0;
		overflow: visible;
	}

	.warp-streak {
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		animation: warp-streak 850ms cubic-bezier(0.5, 0, 0.6, 1) forwards;
		filter: drop-shadow(0 0 6px rgba(143, 123, 255, 0.9));
	}

	@keyframes warp-streak {
		0% {
			stroke-dashoffset: 1;
			opacity: 0.2;
		}
		35% {
			opacity: 1;
		}
		75% {
			stroke-dashoffset: 0;
			opacity: 1;
		}
		100% {
			stroke-dashoffset: 0;
			opacity: 0;
		}
	}

	.portal {
		position: absolute;
		width: 54px;
		height: 54px;
		margin: -27px 0 0 -27px;
		border-radius: 50%;
		border: 2px solid var(--corner-wormhole);
		box-shadow:
			0 0 14px rgba(143, 123, 255, 0.7),
			inset 0 0 10px rgba(75, 225, 255, 0.45);
	}

	.portal-in {
		animation: portal-open 420ms ease-out forwards;
	}

	.portal-out {
		border-color: var(--signal-ion);
		animation: portal-shock 480ms ease-out 480ms forwards;
		opacity: 0;
	}

	@keyframes portal-open {
		0% {
			transform: scale(0.2) rotate(0deg);
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
		100% {
			transform: scale(1.25) rotate(200deg);
			opacity: 0.9;
		}
	}

	@keyframes portal-shock {
		0% {
			transform: scale(0.3);
			opacity: 0;
		}
		30% {
			opacity: 1;
		}
		100% {
			transform: scale(1.7);
			opacity: 0;
		}
	}

	/* ── Earth flyby grant badge ─────────────────────────────────────── */
	.grant-badge {
		position: absolute;
		transform: translate(-50%, -50%);
		padding: 3px 9px;
		border-radius: 4px;
		border: 1px solid var(--signal-mint);
		background: rgba(6, 10, 19, 0.88);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
		box-shadow: 0 0 16px rgba(79, 227, 165, 0.35);
		animation: grant-float 750ms ease-out forwards;
	}

	@keyframes grant-float {
		0% {
			opacity: 0;
			transform: translate(-50%, -30%) scale(0.8);
		}
		25% {
			opacity: 1;
			transform: translate(-50%, -60%) scale(1.05);
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -160%) scale(1);
		}
	}

	/* ── Black Hole accretion ring ──────────────────────────────────── */
	.accretion {
		position: absolute;
		width: 74px;
		height: 74px;
		margin: -37px 0 0 -37px;
		border-radius: 50%;
		background: conic-gradient(
			from 0deg,
			transparent 0%,
			rgba(255, 92, 119, 0.55) 12%,
			transparent 30%,
			rgba(255, 184, 77, 0.4) 55%,
			transparent 72%,
			rgba(255, 92, 119, 0.5) 88%,
			transparent 100%
		);
		-webkit-mask: radial-gradient(circle, transparent 44%, black 46%, black 62%, transparent 64%);
		mask: radial-gradient(circle, transparent 44%, black 46%, black 62%, transparent 64%);
		animation: accretion-spin 3200ms linear infinite;
		filter: drop-shadow(0 0 8px rgba(255, 92, 119, 0.5));
	}

	@keyframes accretion-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.warp-streak,
		.portal-in,
		.portal-out,
		.grant-badge,
		.accretion {
			animation: none;
		}
		.grant-badge {
			opacity: 1;
		}
	}
</style>