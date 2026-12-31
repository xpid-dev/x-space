<script lang="ts">
	import { game, callsign, liveryFor, pad2 } from '$lib/stores/game.svelte';
	import { centerVoid, tileRects, tokenCenter, tokenSize } from './ring-geometry';
	import FxLayer from './FxLayer.svelte';
	import ShipToken from './ShipToken.svelte';
	import Tile from './Tile.svelte';

	let width = $state(0);
	let height = $state(0);

	const rects = $derived(width > 0 && height > 0 ? tileRects(width, height) : []);
	const voidRect = $derived(width > 0 && height > 0 ? centerVoid(width, height) : null);

	function rectFor(index: number) {
		return rects[index] ?? null;
	}
</script>

<div
	class="board"
	data-board
	data-settled={game.busy ? 'false' : 'true'}
	bind:clientWidth={width}
	bind:clientHeight={height}
>
	{#each rects as rect (rect.index)}
		<Tile {rect} />
	{/each}

	<!-- Atmospheric center void: orbital rings + nebula wash behind the deck -->
	{#if voidRect}
		<div
			class="void-art"
			style="left:{voidRect.x}px;top:{voidRect.y}px;width:{voidRect.w}px;height:{voidRect.h}px"
			aria-hidden="true"
		>
			<span class="orbit o1"></span>
			<span class="orbit o2"></span>
			<span class="orbit o3"></span>
			<span class="crosshair ch-x"></span>
			<span class="crosshair ch-y"></span>
		</div>
	{/if}

	<!-- Ship token layer: tiles are absolute px, tokens glide tile-to-tile -->
	<div class="token-layer" aria-hidden="false">
		{#each game.game?.players ?? [] as player (player.id)}
			{@const pos = game.rendered[player.id] ?? 0}
			{@const rect = rectFor(pos)}
			{#if rect}
				{@const anchor = tokenCenter(rect, player.id)}
				{@const size = tokenSize(rect)}
				<div
					class="token"
					style="transform:translate({anchor.x - size / 2}px, {anchor.y - size / 2}px);width:{size}px;height:{size}px;transition-duration:{game.stepMs}ms"
					data-player={player.id}
					data-pos={pos}
					data-hull={player.hull}
					role="img"
					aria-label="{callsign(player)} ({player.hull}) at Sector {pad2(pos)}"
				>
					{#key pos}
						<div class="hop" style="animation-duration:{game.stepMs}ms">
							<ShipToken hull={player.hull} color={liveryFor(player.hull)} size={size} />
						</div>
					{/key}
				</div>
			{/if}
		{/each}
	</div>

	<FxLayer {rects} fx={game.fx} />

	<!-- HUD corner-bracket reticles -->
	<span class="reticle tl" aria-hidden="true"></span>
	<span class="reticle tr" aria-hidden="true"></span>
	<span class="reticle bl" aria-hidden="true"></span>
	<span class="reticle br" aria-hidden="true"></span>
</div>

<style>
	.board {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background:
			radial-gradient(1px 1px at 18% 32%, rgba(233, 238, 251, 0.35) 0, transparent 100%),
			radial-gradient(1px 1px at 72% 18%, rgba(233, 238, 251, 0.28) 0, transparent 100%),
			radial-gradient(1.5px 1.5px at 44% 64%, rgba(143, 123, 255, 0.3) 0, transparent 100%),
			radial-gradient(1px 1px at 86% 76%, rgba(75, 225, 255, 0.25) 0, transparent 100%),
			radial-gradient(ellipse at 50% 45%, #0c1424 0%, var(--background) 72%);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 0 60px rgba(0, 0, 0, 0.55);
	}

	.token-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 20;
	}

	.void-art {
		position: absolute;
		z-index: 5;
		pointer-events: none;
		background:
			radial-gradient(ellipse 60% 45% at 30% 30%, rgba(143, 123, 255, 0.07), transparent 70%),
			radial-gradient(ellipse 55% 40% at 72% 68%, rgba(75, 225, 255, 0.06), transparent 70%);
	}

	.orbit {
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		border: 1px solid rgba(75, 225, 255, 0.08);
		border-radius: 50%;
	}

	.orbit.o1 {
		width: 88%;
		height: 74%;
		rotate: -8deg;
	}

	.orbit.o2 {
		width: 64%;
		height: 52%;
		rotate: 14deg;
		border-color: rgba(143, 123, 255, 0.1);
	}

	.orbit.o3 {
		width: 38%;
		height: 30%;
		rotate: -22deg;
		border-style: dashed;
		border-color: rgba(233, 238, 251, 0.07);
	}

	.crosshair {
		position: absolute;
		background: rgba(75, 225, 255, 0.08);
	}

	.ch-x {
		left: 8%;
		right: 8%;
		top: 50%;
		height: 1px;
	}

	.ch-y {
		top: 8%;
		bottom: 8%;
		left: 50%;
		width: 1px;
	}

	.token {
		position: absolute;
		left: 0;
		top: 0;
		will-change: transform;
		transition-property: transform;
		transition-timing-function: cubic-bezier(0.35, 0.1, 0.3, 1);
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
	}

	/* Per-hop Z-lift + banking, retriggered each tile via {#key pos} */
	.hop {
		width: 100%;
		height: 100%;
		animation: hop-lift 200ms ease-out both;
	}

	@keyframes hop-lift {
		0% {
			transform: translateY(0) scale(1) rotate(0deg);
		}
		38% {
			transform: translateY(-26%) scale(1.18) rotate(-7deg);
		}
		72% {
			transform: translateY(-8%) scale(1.04) rotate(4deg);
		}
		100% {
			transform: translateY(0) scale(1) rotate(0deg);
		}
	}

	.reticle {
		position: absolute;
		width: 14px;
		height: 14px;
		border-color: var(--signal-ion);
		border-style: solid;
		border-width: 0;
		opacity: 0.55;
		pointer-events: none;
		z-index: 40;
	}
	.reticle.tl {
		top: 4px;
		left: 4px;
		border-top-width: 2px;
		border-left-width: 2px;
	}
	.reticle.tr {
		top: 4px;
		right: 4px;
		border-top-width: 2px;
		border-right-width: 2px;
	}
	.reticle.bl {
		bottom: 4px;
		left: 4px;
		border-bottom-width: 2px;
		border-left-width: 2px;
	}
	.reticle.br {
		bottom: 4px;
		right: 4px;
		border-bottom-width: 2px;
		border-right-width: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		.token {
			transition: none;
		}
		.hop {
			animation: none;
		}
	}
</style>