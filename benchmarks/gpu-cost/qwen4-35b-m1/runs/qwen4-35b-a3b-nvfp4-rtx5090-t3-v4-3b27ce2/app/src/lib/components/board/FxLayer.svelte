<script lang="ts">
	import type { TileRect } from './ring-geometry';
	import type { FxInstance } from '$lib/stores/game.svelte';

	let {
		rects,
		fx
	}: {
		rects: TileRect[];
		fx: FxInstance[];
	} = $props();

	function center(index: number): { x: number; y: number } | null {
		const rect = rects[index];
		if (!rect) return null;
		return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
	}

	function streak(from: { x: number; y: number }, to: { x: number; y: number }) {
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const length = Math.hypot(dx, dy);
		const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
		return { left: from.x, top: from.y, length, angle };
	}
</script>

<div class="fx-layer" aria-hidden="true">
	{#each fx as effect (effect.id)}
		{#if effect.kind === 'earth'}
			{@const anchor = center(0)}
			{#if anchor}
				<div
					class="earth-badge"
					style="left:{anchor.x}px;top:{anchor.y}px;animation-duration:{effect.duration}ms"
				>
					+200 CR
				</div>
			{/if}
		{:else if effect.kind === 'warp'}
			{@const from = center(effect.space)}
			{@const to = center(effect.to)}
			{#if from && to}
				{@const beam = streak(from, to)}
				<div
					class="portal"
					style="left:{from.x}px;top:{from.y}px;animation-duration:{effect.duration}ms"
				></div>
				<div
					class="streak"
					style="left:{beam.left}px;top:{beam.top}px;width:{beam.length}px;transform:rotate({beam.angle}deg);animation-duration:{effect.duration}ms"
				></div>
				<div
					class="shockwave"
					style="left:{to.x}px;top:{to.y}px;animation-duration:{effect.duration}ms"
				></div>
			{/if}
		{:else}
			{@const anchor = center(14)}
			{#if anchor}
				<div
					class="capture"
					style="left:{anchor.x}px;top:{anchor.y}px;animation-duration:{effect.duration}ms"
				>
					<span class="ring r1"></span>
					<span class="ring r2"></span>
					<span class="core"></span>
				</div>
			{/if}
		{/if}
	{/each}
</div>

<style>
	.fx-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 30;
	}

	/* Earth flyby: floating telemetry badge */
	.earth-badge {
		position: absolute;
		transform: translate(-50%, -50%);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-mint);
		text-shadow: 0 0 12px rgba(79, 227, 165, 0.55);
		animation: earth-float 700ms ease-out both;
	}

	@keyframes earth-float {
		0% {
			opacity: 0;
			translate: -50% 6px;
		}
		18% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			translate: -50% -34px;
		}
	}

	/* Wormhole: portal ring → violet-cyan streak → exit shockwave */
	.portal,
	.shockwave {
		position: absolute;
		width: 44px;
		height: 44px;
		margin: -22px 0 0 -22px;
		border-radius: 9999px;
		border: 2px solid var(--signal-violet);
		box-shadow:
			0 0 18px rgba(143, 123, 255, 0.65),
			inset 0 0 12px rgba(75, 225, 255, 0.4);
		animation: portal-pulse 900ms ease-in-out both;
	}

	.shockwave {
		border-color: var(--signal-ion);
		animation-name: shockwave;
	}

	@keyframes portal-pulse {
		0% {
			transform: scale(0.2) rotate(0deg);
			opacity: 0;
		}
		30% {
			transform: scale(1) rotate(120deg);
			opacity: 1;
		}
		100% {
			transform: scale(0.4) rotate(300deg);
			opacity: 0;
		}
	}

	@keyframes shockwave {
		0%,
		55% {
			transform: scale(0.2);
			opacity: 0;
		}
		70% {
			transform: scale(1);
			opacity: 1;
		}
		100% {
			transform: scale(1.7);
			opacity: 0;
		}
	}

	.streak {
		position: absolute;
		height: 3px;
		margin-top: -1.5px;
		transform-origin: 0 50%;
		background: linear-gradient(90deg, var(--signal-violet), var(--signal-ion));
		border-radius: 2px;
		box-shadow: 0 0 14px rgba(143, 123, 255, 0.8);
		animation: streak-sweep 900ms ease-in-out both;
	}

	@keyframes streak-sweep {
		0%,
		35% {
			opacity: 0;
			scale: 0 1;
		}
		55% {
			opacity: 1;
			scale: 1 1;
		}
		85%,
		100% {
			opacity: 0;
			scale: 1 0.4;
		}
	}

	/* Black Hole capture: tilted accretion rings + core flare */
	.capture {
		position: absolute;
		width: 64px;
		height: 64px;
		margin: -32px 0 0 -32px;
		animation: capture-flare 800ms ease-in-out both;
	}

	.capture .ring {
		position: absolute;
		inset: 0;
		border-radius: 9999px;
		border: 2px solid var(--signal-crimson);
		box-shadow: 0 0 16px rgba(255, 92, 119, 0.6);
	}

	.capture .r1 {
		transform: rotateX(62deg) rotate(12deg);
		animation: ring-spin 1.1s linear infinite;
	}

	.capture .r2 {
		inset: 9px;
		border-color: var(--signal-amber);
		transform: rotateX(62deg) rotate(-24deg);
		animation: ring-spin 0.8s linear infinite reverse;
	}

	.capture .core {
		position: absolute;
		inset: 22px;
		border-radius: 9999px;
		background: radial-gradient(circle, #060a13 40%, rgba(255, 92, 119, 0.75) 100%);
	}

	@keyframes capture-flare {
		0% {
			opacity: 0;
			scale: 1.6;
		}
		35% {
			opacity: 1;
			scale: 1;
		}
		100% {
			opacity: 0.9;
			scale: 0.92;
		}
	}

	@keyframes ring-spin {
		from {
			rotate: 0deg;
		}
		to {
			rotate: 360deg;
		}
	}

	/* Reduced-motion safety net: the store fast-path skips FX entirely,
	   this guarantees no lingering animation even if one is spawned. */
	@media (prefers-reduced-motion: reduce) {
		.earth-badge,
		.portal,
		.shockwave,
		.streak,
		.capture,
		.capture .ring {
			animation: none;
		}
	}
</style>