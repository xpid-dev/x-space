<script lang="ts">
	import type { PlayerState } from '$lib/engine/types';
	import { shipIcon } from '$lib/ship-icons';
	import { cn } from '$lib/utils';

	interface Props {
		player: PlayerState;
		left: string;
		top: string;
		/** Width in `cqw` units (container query width — board-relative). */
		size: string;
		trapped?: boolean;
		active?: boolean;
		/** Enhanced Visuals mode — adds the glow treatment and GPU-cheap transition. */
		enhanced?: boolean;
		/** Disable all transitions — used for the instant origin jump. */
		noTransition?: boolean;
		color: string;
	}

	let { player, left, top, size, trapped = false, active = false, enhanced = false, noTransition = false, color }: Props = $props();

	const Ship = $derived(shipIcon(player.icon));
</script>

<div
	class={cn('token', trapped ? 'token-trapped' : '', active ? 'token-active' : '', enhanced ? 'token-enhanced' : '', noTransition ? 'token-no-transition' : '')}
	style="left: {left}; top: {top}; width: {size}; --token-color: {color}; --pulse-color: {color};"
	data-testid="ship-token-{player.id}"
	data-pos={player.position}
	aria-label="{player.name} — position {player.position}"
	role="img"
>
	{#if trapped}
		<span class="vortex" aria-hidden="true"></span>
	{/if}
	<span class="disc" aria-hidden="true">
		<Ship class="ship-icon" />
	</span>
</div>

<style>
	.token {
		position: absolute;
		z-index: 20;
		transform: translate(-50%, -50%);
		display: grid;
		place-items: center;
		filter: drop-shadow(0 0 6px rgba(0, 0, 0, 0.55));
		/* Tokens are display-only — never block tile clicks (Property Inspector). */
		pointer-events: none;
	}
	.disc {
		position: relative;
		width: 100%;
		height: auto;
		aspect-ratio: 1;
		border-radius: 999px;
		background: radial-gradient(circle at 34% 30%, #1b2337 0%, #0b101f 62%, #070b16 100%);
		border: 2px solid var(--token-color);
		box-shadow:
			0 0 10px color-mix(in srgb, var(--token-color) 55%, transparent),
			inset 0 1px 2px rgba(255, 255, 255, 0.16);
		display: grid;
		place-items: center;
		z-index: 2;
		transition: border-color 250ms ease, box-shadow 250ms ease;
	}
	.ship-icon {
		width: 52%;
		height: 52%;
		color: var(--token-color);
		filter: drop-shadow(0 0 5px color-mix(in srgb, var(--token-color) 80%, transparent));
		transform: rotate(38deg);
	}
	.token-active .disc {
		animation: pulse-ring 1.6s ease-in-out infinite;
	}
	/* Enhanced Visuals — the ship carries a brighter halo + glow. */
	.token-enhanced {
		filter: drop-shadow(0 0 9px color-mix(in srgb, var(--token-color) 62%, transparent));
	}
	.token-enhanced .disc {
		box-shadow:
			0 0 18px color-mix(in srgb, var(--token-color) 72%, transparent),
			inset 0 1px 2px rgba(255, 255, 255, 0.22);
	}
	/* Enhanced stepping — glides tile to tile on each step (no transition in Classic). */
	.token-enhanced {
		transition:
			left 108ms cubic-bezier(0.3, 0.7, 0.35, 1),
			top 108ms cubic-bezier(0.3, 0.7, 0.35, 1);
	}
	/* Instant jumps during animation startup — no backward glide. */
	.token-no-transition,
	.token-no-transition .disc {
		transition: none !important;
	}
	.token-trapped .disc {
		border-color: #fb7185;
		box-shadow: 0 0 14px rgba(251, 113, 133, 0.45);
		animation: none;
	}
	.vortex {
		position: absolute;
		inset: -38%;
		border-radius: 999px;
		background: conic-gradient(
			from 0deg,
			transparent 0deg,
			rgba(251, 113, 133, 0.65) 55deg,
			transparent 130deg,
			transparent 200deg,
			rgba(251, 113, 133, 0.75) 260deg,
			transparent 330deg
		);
		animation: vortex-spin 1.6s linear infinite;
		z-index: 1;
		filter: blur(1px);
	}
</style>
