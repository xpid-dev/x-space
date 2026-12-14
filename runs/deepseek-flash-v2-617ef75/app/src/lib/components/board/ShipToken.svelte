<script lang="ts">
	import type { HTMLAttributes } from "svelte/elements";
	import { SHIP_ICON_IDS, type ShipIconId } from "$lib/engine/types";
	import { playerColor } from "$lib/playerTheme";
	import { cn } from "$lib/utils";
	import ShipGlyph from "./ShipGlyph.svelte";

	let {
		playerId,
		colorIndex = playerId,
		shipIcon = SHIP_ICON_IDS[playerId % SHIP_ICON_IDS.length] ?? "rocket",
		hidden = false,
		class: className,
		...restProps
	}: HTMLAttributes<HTMLSpanElement> & {
		playerId: number;
		colorIndex?: number;
		shipIcon?: ShipIconId;
		hidden?: boolean;
	} = $props();

	const color = $derived(playerColor(colorIndex));
</script>

<span
	class={cn("ship-token", hidden && "ship-token--hidden", className)}
	style:--ship-color={color.hex}
	style:--ship-glow={color.glow}
	style:--ship-ink={color.ink}
	data-color={colorIndex}
	data-icon={shipIcon}
	aria-hidden={hidden ? "true" : undefined}
	{...restProps}
>
	<ShipGlyph icon={shipIcon} class="ship-token__glyph" />
</span>

<style>
	.ship-token {
		position: relative;
		display: inline-grid;
		place-items: center;
		width: 100%;
		height: 100%;
		aspect-ratio: 1;
		border-radius: 999px;
		background:
			radial-gradient(circle at 32% 26%, rgba(255, 255, 255, 0.92) 0%, transparent 34%),
			radial-gradient(
				circle at 50% 55%,
				var(--ship-color) 48%,
				color-mix(in oklab, var(--ship-color) 58%, #050816) 100%
			);
		border: 1.5px solid color-mix(in oklab, var(--ship-color) 55%, white);
		box-shadow:
			0 0 0 1px rgba(4, 8, 20, 0.8),
			0 0 10px var(--ship-glow),
			0 2px 4px rgba(0, 0, 0, 0.55);
		color: var(--ship-ink);
		line-height: 1;
		transition:
			transform 180ms ease,
			box-shadow 180ms ease;
	}

	.ship-token :global(.ship-token__glyph) {
		width: 64%;
		height: 64%;
		filter: drop-shadow(0 1px 1px color-mix(in oklab, var(--ship-color) 30%, black));
	}

	.ship-token--hidden {
		visibility: hidden;
	}
</style>
