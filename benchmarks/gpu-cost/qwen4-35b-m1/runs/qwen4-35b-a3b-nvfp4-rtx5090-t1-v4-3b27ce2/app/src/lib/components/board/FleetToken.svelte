<script lang="ts">
	import type { HullClass } from "$lib/engine/types";
	import { SHIP_ART } from "./art";
	import { cn } from "$lib/utils";

	let {
		hullClass,
		livery,
		label,
		class: className,
	}: {
		hullClass: HullClass;
		livery: string;
		label: string;
		class?: string;
	} = $props();

	const art = $derived(SHIP_ART[hullClass]);
</script>

<svg
	viewBox="0 0 24 24"
	class={cn("block h-full w-full", className)}
	role="img"
	aria-label={label}
>
	<path
		d={art.body}
		fill={livery}
		stroke="rgba(6, 10, 19, 0.6)"
		stroke-width="1"
		stroke-linejoin="round"
	/>
	<path
		d={art.detail}
		fill="none"
		stroke="rgba(233, 238, 251, 0.82)"
		stroke-width="1"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
	<ellipse
		cx="9.4"
		cy="7.2"
		rx="2"
		ry="0.9"
		fill="rgba(233, 238, 251, 0.32)"
		transform="rotate(-28 9.4 7.2)"
	/>
</svg>