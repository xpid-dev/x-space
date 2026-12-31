<script lang="ts">
	import type { Player } from "$lib/engine/types";
	import HullSvg from "./HullSvg.svelte";
	import { cn } from "$lib/utils";

	/**
	 * A fleet ship token in the overlay layer. The outer element carries
	 * the tile-to-tile position transition; the inner hull carries lift /
	 * banking, capture spiral, warp compression, and trapped hover.
	 */
	let {
		player,
		tile,
		x,
		y,
		size,
		hopMs,
		flying,
		teleport,
		bank,
		trapped,
		capturing,
		warping,
		active,
	}: {
		player: Player;
		tile: number;
		x: number;
		y: number;
		size: number;
		hopMs: number;
		flying: boolean;
		teleport: boolean;
		bank: number;
		trapped: boolean;
		capturing: boolean;
		warping: boolean;
		active: boolean;
	} = $props();

	const duration = $derived(teleport || !flying ? 0 : hopMs);
</script>

<div
	class="pointer-events-none absolute left-0 top-0 z-10"
	style="width: {size}px; height: {size}px; transform: translate3d({x}px, {y}px, 0); transition: transform {duration}ms cubic-bezier(0.33, 0.72, 0.42, 1); will-change: transform"
	data-player={player.id}
	data-tile={tile}
	data-trapped={trapped}
>
	{#if active}
		<div class="active-ring" aria-hidden="true"></div>
	{/if}
	<div
		class={cn(
			"hull relative size-full",
			flying && !warping && "hopping",
			trapped && !capturing && !warping && "trapped",
			capturing && "capturing",
			warping && "warping",
		)}
		style="--bank: {bank * 11}deg; --livery: {player.livery}"
	>
		<HullSvg shipId={player.shipId} livery={player.livery} />
	</div>
	{#if trapped}
		<div class="trap-ring" aria-hidden="true"></div>
	{/if}
</div>

<style>
	.hull {
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
		transition: transform 160ms cubic-bezier(0.34, 1.7, 0.64, 1);
	}
	.hopping {
		transform: scale(1.24) rotate(var(--bank)) translateZ(14px);
		filter:
			drop-shadow(0 8px 10px rgba(0, 0, 0, 0.6))
			drop-shadow(0 0 7px color-mix(in srgb, var(--signal-ion) 55%, transparent));
	}
	.capturing {
		animation: capture-spiral 800ms cubic-bezier(0.5, 0, 0.8, 0.6) both;
	}
	.trapped {
		animation: trapped-hover 3.4s ease-in-out infinite;
	}
	.warping {
		animation:
			warp-compress 467ms cubic-bezier(0.6, 0, 0.9, 0.4) forwards,
			warp-exit 383ms cubic-bezier(0.2, 0.6, 0.3, 1.2) 467ms forwards;
	}
	.active-ring {
		position: absolute;
		inset: -22%;
		border-radius: 9999px;
		border: 1px solid color-mix(in srgb, var(--signal-ion) 70%, transparent);
		box-shadow: 0 0 10px color-mix(in srgb, var(--signal-ion) 45%, transparent);
		animation: ring-breathe 2.2s ease-in-out infinite;
	}
	.trap-ring {
		position: absolute;
		inset: -30%;
		border-radius: 9999px;
		border: 1px dashed color-mix(in srgb, var(--signal-crimson) 65%, transparent);
		transform: rotateX(58deg);
		animation: portal-spin 5.5s linear infinite;
	}
</style>