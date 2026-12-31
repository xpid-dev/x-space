<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let {
		space,
		class: className = "",
	}: {
		space: Space;
		class?: string;
	} = $props();

	function emblemKey(): string {
		if (space.kind === "corner") return `corner-${space.corner}`;
		if (space.kind === "card") return `card-${space.deck}`;
		if (space.kind === "galaxy") return "galaxy";
		return `group-${space.group}`;
	}
</script>

<!-- Bespoke celestial emblem set — stroke-consistent, tinted via currentColor. -->
<svg
	viewBox="0 0 32 32"
	class={className}
	aria-hidden="true"
	fill="none"
	stroke="currentColor"
	stroke-width="1.6"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	{#if emblemKey() === "corner-earth"}
		<circle cx="16" cy="16" r="6.6" fill="currentColor" fill-opacity="0.16" />
		<ellipse cx="16" cy="16" rx="11.6" ry="4.1" transform="rotate(-16 16 16)" stroke-opacity="0.85" />
		<circle cx="26.2" cy="10.4" r="1.15" fill="currentColor" stroke="none" />
	{:else if emblemKey() === "corner-wormhole-alpha" || emblemKey() === "corner-wormhole-beta"}
		<circle cx="16" cy="16" r="10.6" stroke-dasharray="2.4 3.2" stroke-opacity="0.8" />
		<path
			d="M16 6.5 A9.5 9.5 0 0 1 25.5 16 A6.6 6.6 0 0 1 18.9 22.6 A4.2 4.2 0 0 1 14.7 18.4 A2.4 2.4 0 0 1 17.1 16"
			fill="currentColor"
			fill-opacity="0.1"
		/>
	{:else if emblemKey() === "corner-blackhole"}
		<circle cx="16" cy="16" r="4.4" fill="currentColor" fill-opacity="0.9" stroke="none" />
		<circle cx="16" cy="16" r="6.8" stroke-opacity="0.75" />
		<ellipse cx="16" cy="16" rx="11.8" ry="4.2" transform="rotate(-14 16 16)" stroke-opacity="0.9" />
	{:else if emblemKey() === "galaxy"}
		<path d="M16 4.5 A11.5 11.5 0 0 1 27.5 16" />
		<path d="M16 27.5 A11.5 11.5 0 0 1 4.5 16" />
		<path d="M16 9.6 A6.4 6.4 0 0 1 22.4 16" stroke-opacity="0.7" />
		<path d="M16 22.4 A6.4 6.4 0 0 1 9.6 16" stroke-opacity="0.7" />
		<circle cx="16" cy="16" r="2.2" fill="currentColor" stroke="none" />
	{:else if emblemKey() === "card-anomaly"}
		<path d="M16 7 L25.5 24 L6.5 24 Z" fill="currentColor" fill-opacity="0.14" />
		<path d="M16 7 L16 2.5 M11.4 8.6 L8.4 4.8 M20.6 8.6 L23.6 4.8" stroke-opacity="0.85" />
		<path d="M9.5 18.5 L22.5 18.5" stroke-opacity="0.6" />
	{:else if emblemKey() === "card-subspace"}
		<path d="M7 12.5 Q16 22.5 25 12.5" fill="currentColor" fill-opacity="0.12" />
		<path d="M7 12.5 L25 12.5" />
		<path d="M16 18.5 L16 26 M11 26 L21 26" />
		<path d="M11.6 8.6 A6.4 6.4 0 0 1 20.4 8.6" stroke-opacity="0.85" />
		<path d="M13.8 5.4 A4 4 0 0 1 18.2 5.4" stroke-opacity="0.6" />
	{:else if emblemKey() === "group-inner-rock"}
		<circle cx="16" cy="16" r="8" fill="currentColor" fill-opacity="0.12" />
		<circle cx="13.2" cy="13.4" r="1.6" stroke-opacity="0.8" />
		<circle cx="19.2" cy="17.4" r="1.2" stroke-opacity="0.8" />
		<circle cx="14" cy="19.8" r="0.9" stroke-opacity="0.8" />
	{:else if emblemKey() === "group-red-frontier"}
		<circle cx="14.6" cy="17.4" r="7" fill="currentColor" fill-opacity="0.14" />
		<path d="M8.6 15.4 L20.6 15.4 M9.8 19.6 L19.4 19.6" stroke-opacity="0.65" />
		<circle cx="24.6" cy="8.4" r="1.7" />
	{:else if emblemKey() === "group-asteroid-belt"}
		<path d="M4 21 A15 15 0 0 1 28 10.5" stroke-dasharray="2.2 3" stroke-opacity="0.7" />
		<circle cx="10.4" cy="13.4" r="3" fill="currentColor" fill-opacity="0.16" />
		<circle cx="19.4" cy="9.4" r="2.1" />
		<circle cx="21.6" cy="19.6" r="2.6" fill="currentColor" fill-opacity="0.16" />
	{:else if emblemKey() === "group-jovian-system"}
		<circle cx="16" cy="16" r="8.6" fill="currentColor" fill-opacity="0.12" />
		<path d="M8.4 12.8 L23.6 12.8 M7.6 16.4 L24.4 16.4 M9.2 20 L22.8 20" stroke-opacity="0.7" />
		<ellipse cx="19.4" cy="16.4" rx="2" ry="1.1" fill="currentColor" fill-opacity="0.5" stroke="none" />
	{:else if emblemKey() === "group-ringed-sector"}
		<circle cx="16" cy="16" r="6.4" fill="currentColor" fill-opacity="0.14" />
		<ellipse cx="16" cy="16" rx="11.6" ry="3.7" transform="rotate(-18 16 16)" />
	{:else if emblemKey() === "group-ice-giants"}
		<circle cx="16" cy="16" r="7.6" fill="currentColor" fill-opacity="0.12" />
		<path d="M16 8.4 L16 23.6 M9.4 12.2 L22.6 19.8 M22.6 12.2 L9.4 19.8" stroke-opacity="0.65" />
	{:else if emblemKey() === "group-kuiper-edge"}
		<circle cx="13" cy="15.6" r="5" fill="currentColor" fill-opacity="0.14" />
		<path d="M20.4 5.6 A13.4 13.4 0 0 1 26.6 21.4" stroke-dasharray="2 2.8" stroke-opacity="0.75" />
		<circle cx="23.4" cy="9" r="1" fill="currentColor" stroke="none" />
		<circle cx="25.4" cy="15.4" r="1" fill="currentColor" stroke="none" />
		<circle cx="22.6" cy="20.6" r="1" fill="currentColor" stroke="none" />
	{:else if emblemKey() === "group-home-orbit"}
		<path
			d="M19.6 4.8 A11.4 11.4 0 1 0 19.6 27.2 A8.8 8.8 0 1 1 19.6 4.8 Z"
			fill="currentColor"
			fill-opacity="0.16"
		/>
		<circle cx="24.8" cy="8.6" r="1.05" fill="currentColor" stroke="none" />
		<circle cx="26.6" cy="14.6" r="0.8" fill="currentColor" stroke="none" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>