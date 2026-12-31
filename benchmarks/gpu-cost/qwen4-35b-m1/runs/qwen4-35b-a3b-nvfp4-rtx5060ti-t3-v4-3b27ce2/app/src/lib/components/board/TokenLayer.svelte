<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { choreographer } from "$lib/motion/choreography.svelte";
	import { tokenSlotCenter, toPercent } from "./geometry";
	import ShipToken from "./ShipToken.svelte";

	function registerToken(node: HTMLElement, opts: { id: string; slot: number }) {
		choreographer.registerToken(opts.id, node, opts.slot);
		return {
			destroy() {
				choreographer.unregisterToken(opts.id);
			},
		};
	}

	let players = $derived(gameStore.game?.players ?? []);
</script>

<!-- Absolute overlay synced to geometry.ts slot math; positions are board
     percentages, so the layer is resize-proof without observers. -->
<div class="token-layer" aria-hidden="true">
	{#each players as player, slot (player.id)}
		{@const visual = choreographer.visual[player.id]}
		{@const point = tokenSlotCenter(visual?.space ?? player.position, slot)}
		<div
			class="token-slot"
			class:token-hidden={visual?.hidden ?? false}
			class:token-trapped={visual?.trapped ?? false}
			use:registerToken={{ id: player.id, slot }}
			style:left={toPercent(point.x)}
			style:top={toPercent(point.y)}
			style:--livery={player.livery}
			data-player={player.id}
			data-space={visual?.space ?? player.position}
		>
			<span class="token-hull"><ShipToken hull={player.hull} /></span>
			{#if visual?.trapped}
				<span class="trapped-badge" data-role="trapped-badge">TRAPPED</span>
			{/if}
		</div>
	{/each}
</div>

<style>
	.token-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		perspective: 900px;
		z-index: 10;
	}

	.token-slot {
		position: absolute;
		/* Ship size tracks the dock quadrant height (2.5cqh per row of the
		   40% band on an 8-row grid) so hulls never poke past the bay lines. */
		width: clamp(12px, 2.6cqh, 26px);
		height: clamp(12px, 2.6cqh, 26px);
		color: var(--livery);
		transform: translate(-50%, -50%);
		will-change: left, top, transform;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
		transition: opacity 120ms linear;
	}

	.token-hull {
		display: block;
		width: 100%;
		height: 100%;
	}

	.token-hidden {
		opacity: 0;
	}

	.token-trapped .token-hull {
		animation: trapped-hover 2.6s ease-in-out infinite;
		filter: drop-shadow(0 0 7px rgba(255, 92, 119, 0.8));
	}

	/* Reduced motion: reuse the same scoped selector — equal specificity +
	   later source order wins the cascade (a global app.css reset cannot:
	   Svelte appends scope classes). `none` also stops the infinite loop. */
	@media (prefers-reduced-motion: reduce) {
		.token-trapped .token-hull {
			animation: none;
		}
	}

	.trapped-badge {
		position: absolute;
		left: 50%;
		top: -12px;
		transform: translateX(-50%);
		font-family: var(--font-mono);
		font-size: clamp(6.5px, 1.1cqw, 9px);
		letter-spacing: 0.14em;
		color: var(--signal-crimson);
		background: color-mix(in srgb, var(--signal-crimson) 16%, var(--background));
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 55%, transparent);
		border-radius: 3px;
		padding: 1px 3px;
		white-space: nowrap;
		pointer-events: none;
	}
</style>