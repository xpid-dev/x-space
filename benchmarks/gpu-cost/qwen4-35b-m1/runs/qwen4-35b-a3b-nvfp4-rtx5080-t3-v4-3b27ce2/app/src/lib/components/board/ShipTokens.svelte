<script lang="ts">
	import { choreography } from '../../stores/choreography.svelte';
	import { dockCellCenter, tileCenter, tokenSize, type BoardMetrics } from './geometry';
	import { fleetSlot } from './fleet';
	import ShipSvg from './ShipSvg.svelte';

	let { metrics }: { metrics: BoardMetrics } = $props();

	/** Deterministic dock-cell assignment so 4 ships never overlap on one tile. */
	function dockCellOf(playerId: number): { dr: number; dc: number } {
		return { dr: playerId < 2 ? 0 : 1, dc: playerId % 2 };
	}
</script>

<div class="tokens-layer" aria-hidden="true">
	{#each choreography.tokens as token, id (id)}
		{@const slot = fleetSlot(id)}
		{@const size = tokenSize(metrics)}
		{@const cell = dockCellOf(id)}
		{@const target =
			token.mode === 'captured' || token.mode === 'held'
				? tileCenter(token.pos, metrics)
				: dockCellCenter(token.pos, cell.dr, cell.dc, metrics)}
		<div
			class="token-anchor"
			class:warping={token.mode === 'warping'}
			style="width: {size}px; height: {size}px; transform: translate3d({target.cx - size / 2}px, {target.cy - size / 2}px, 0); transition-duration: {choreography.hopMs}ms; --bank: {token.bank}deg; --hop-ms: {choreography.hopMs}ms;"
			data-testid="token-{id}"
			data-pos={token.pos}
			data-mode={token.mode}
		>
			<div class="token-bank">
				{#key token.hopSeq}
					<div
						class="token-hop"
						class:hopping={token.mode === 'hopping'}
						class:captured={token.mode === 'captured'}
						class:held={token.mode === 'held'}
					>
						<ShipSvg hull={slot.hull} color={slot.color} />
					</div>
				{/key}
			</div>
		</div>
	{/each}
</div>

<style>
	.tokens-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		perspective: 700px;
		z-index: 30;
	}

	.token-anchor {
		position: absolute;
		left: 0;
		top: 0;
		will-change: transform;
		transition:
			transform cubic-bezier(0.36, 0.86, 0.42, 1),
			opacity 140ms ease;
	}

	.token-anchor.warping {
		opacity: 0;
	}

	.token-bank {
		width: 100%;
		height: 100%;
		transform: rotate(var(--bank, 0deg));
		transition: transform 140ms ease;
	}

	.token-hop {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}

	.token-hop.hopping {
		animation: token-hop-lift var(--hop-ms, 170ms) ease-out;
	}

	@keyframes token-hop-lift {
		0% {
			transform: translateZ(0) scale(1);
			filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.6));
		}
		45% {
			transform: translateZ(22px) scale(1.16);
			filter: drop-shadow(0 10px 8px rgba(0, 0, 0, 0.75));
		}
		100% {
			transform: translateZ(0) scale(1);
			filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.6));
		}
	}

	.token-hop.captured {
		animation:
			capture-spiral 800ms cubic-bezier(0.3, 0.1, 0.3, 1) forwards,
			capture-hover 2600ms ease-in-out 800ms infinite;
	}

	@keyframes capture-spiral {
		0% {
			transform: rotate(0deg) scale(1.25);
			opacity: 1;
		}
		100% {
			transform: rotate(540deg) scale(0.82);
			opacity: 0.92;
		}
	}

	@keyframes capture-hover {
		0%,
		100% {
			transform: rotate(540deg) scale(0.82) translateY(0);
		}
		50% {
			transform: rotate(540deg) scale(0.82) translateY(-7%);
		}
	}

	.token-hop.held {
		animation: held-shake 450ms ease-in-out;
	}

	@keyframes held-shake {
		0%,
		100% {
			transform: translateX(0) rotate(0deg);
		}
		20% {
			transform: translateX(-9%) rotate(-7deg);
		}
		40% {
			transform: translateX(8%) rotate(6deg);
		}
		60% {
			transform: translateX(-6%) rotate(-5deg);
		}
		80% {
			transform: translateX(5%) rotate(4deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.token-anchor {
			transition-duration: 0ms !important;
		}
		.token-hop.hopping,
		.token-hop.captured,
		.token-hop.held {
			animation: none;
		}
	}
</style>