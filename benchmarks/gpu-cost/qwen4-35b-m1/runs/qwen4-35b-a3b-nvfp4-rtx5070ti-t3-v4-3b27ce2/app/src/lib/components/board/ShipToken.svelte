<script lang="ts">
	import type { Player } from "$lib/engine/types";
	import HullGlyph from "../icons/HullGlyph.svelte";

	let {
		player,
		x,
		y,
		size,
		pos,
		active,
		trapped,
		capturing,
		warping,
		warpArrivalNonce,
		bank,
		flying,
		hopMs,
	}: {
		player: Player;
		x: number;
		y: number;
		size: number;
		pos: number;
		active: boolean;
		trapped: boolean;
		capturing: boolean;
		warping: boolean;
		warpArrivalNonce: number | null;
		bank: number;
		flying: boolean;
		hopMs: number;
	} = $props();
</script>

<div
	class="ship-token"
	class:active
	class:trapped
	class:capturing
	class:warping
	class:warp-in={warpArrivalNonce !== null}
	class:flying
	style="transform: translate({x}px, {y}px) translate(-50%, -50%); width: {size}px; height: {size}px; --hop-ms: {hopMs}ms; --bank: {bank}deg; --livery: {player.livery};"
	data-player={player.id}
	data-pos={pos}
	data-active={active ? "true" : "false"}
>
	{#key pos}
		<div class="ship-token-body">
			<HullGlyph hull={player.hull} livery={player.livery} size={size} />
		</div>
	{/key}
	{#if trapped}
		<div class="ship-capture-ring" aria-hidden="true"></div>
	{/if}
	{#if warpArrivalNonce !== null}
		{#key warpArrivalNonce}
			<div class="ship-shockwave" aria-hidden="true"></div>
		{/key}
	{/if}
</div>

<style>
	.ship-token {
		position: absolute;
		left: 0;
		top: 0;
		z-index: 30;
		pointer-events: none;
		will-change: transform;
	}

	.ship-token.flying {
		transition: transform var(--hop-ms) cubic-bezier(0.34, 0.1, 0.36, 1);
	}

	.ship-token.active {
		z-index: 34;
		filter: drop-shadow(0 0 5px color-mix(in srgb, var(--livery) 65%, transparent));
	}

	.ship-token-body {
		width: 100%;
		height: 100%;
		animation: hop-arc var(--hop-ms) cubic-bezier(0.3, 0.1, 0.4, 1);
	}

	/* Z-lift arc with heading bank + tactile landing pulse, replayed per hop. */
	@keyframes hop-arc {
		0% {
			transform: translateY(0) scale(1) rotate(0deg);
		}
		42% {
			transform: translateY(-36%) scale(1.16) rotate(var(--bank, 0deg));
		}
		78% {
			transform: translateY(5%) scale(0.92) rotate(0deg);
		}
		100% {
			transform: translateY(0) scale(1) rotate(0deg);
		}
	}

	/* Trapped ships rest in a subtle tilted orbital hover (DESIGN-BRIEF §5.4). */
	.ship-token.trapped .ship-token-body {
		animation: orbital-hover 2.8s ease-in-out infinite;
	}

	@keyframes orbital-hover {
		0%,
		100% {
			transform: translateY(0) rotate(-4deg) scale(0.94);
		}
		50% {
			transform: translateY(-14%) rotate(4deg) scale(0.98);
		}
	}

	.ship-token.capturing .ship-token-body {
		animation: capture-spiral 750ms cubic-bezier(0.32, 0, 0.42, 1);
	}

	@keyframes capture-spiral {
		0% {
			transform: translate(0, 0) rotate(0deg) scale(1);
		}
		55% {
			transform: translate(20%, -28%) rotate(190deg) scale(0.7);
		}
		100% {
			transform: translate(0, 0) rotate(360deg) scale(1);
		}
	}

	.ship-token.warping .ship-token-body {
		animation: warp-out 300ms ease-in forwards;
	}

	@keyframes warp-out {
		0% {
			transform: scale(1) rotate(0deg);
			opacity: 1;
			filter: blur(0);
		}
		100% {
			transform: scale(0.12) rotate(160deg);
			opacity: 0;
			filter: blur(2px);
		}
	}

	.ship-token.warp-in .ship-token-body {
		animation: warp-in 340ms ease-out;
	}

	@keyframes warp-in {
		0% {
			transform: scale(0.12) rotate(-160deg);
			opacity: 0;
			filter: blur(2px);
		}
		100% {
			transform: scale(1) rotate(0deg);
			opacity: 1;
			filter: blur(0);
		}
	}

	.ship-capture-ring {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 150%;
		height: 150%;
		transform: translate(-50%, -50%);
		border-radius: 50%;
		border: 1px dashed color-mix(in srgb, var(--signal-crimson) 70%, transparent);
		animation: ring-spin 5.5s linear infinite;
	}

	@keyframes ring-spin {
		from {
			transform: translate(-50%, -50%) rotate(0deg);
		}
		to {
			transform: translate(-50%, -50%) rotate(360deg);
		}
	}

	.ship-shockwave {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 12px;
		height: 12px;
		margin: -6px;
		border-radius: 50%;
		border: 2px solid var(--signal-violet);
		animation: shockwave 560ms ease-out forwards;
	}

	@keyframes shockwave {
		0% {
			transform: scale(0.4);
			opacity: 1;
		}
		100% {
			transform: scale(6.5);
			opacity: 0;
		}
	}

	/* Reduced motion: engine-facing beats already settle at 0ms in the
	   choreography store; kill the residual decorative loops/pops. */
	@media (prefers-reduced-motion: reduce) {
		.ship-token-body,
		.ship-capture-ring,
		.ship-shockwave {
			animation: none;
		}
		.ship-token.flying {
			transition: none;
		}
	}
</style>