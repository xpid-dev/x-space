<script lang="ts">
	import type { EmblemKind } from "./emblems";

	let { kind, size = 16 }: { kind: EmblemKind; size?: number } = $props();
</script>

<!-- Bespoke celestial emblem — stroke-consistent geometric line art (no emoji). -->
<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.5"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if kind === "earth"}
		<circle cx="12" cy="12" r="6" />
		<path d="M6.6 9.2h10.8M6.6 14.8h10.8" opacity="0.7" />
		<ellipse cx="12" cy="12" rx="10" ry="3.6" transform="rotate(-18 12 12)" opacity="0.9" />
	{:else if kind === "wormhole"}
		<path d="M12 3a9 9 0 0 1 9 9c0 3.4-2.2 5.6-5 5.6-2.4 0-4.2-1.6-4.2-3.8 0-1.8 1.4-3.2 3.2-3.2 1.4 0 2.4 1 2.4 2.2" />
		<path d="M12 21a9 9 0 0 1-9-9c0-3.4 2.2-5.6 5-5.6 2.4 0 4.2 1.6 4.2 3.8 0 1.8-1.4 3.2-3.2 3.2-1.4 0-2.4-1-2.4-2.2" opacity="0.75" />
		<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
	{:else if kind === "blackhole"}
		<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none" opacity="0.9" />
		<ellipse cx="12" cy="12" rx="9.5" ry="3.4" transform="rotate(-14 12 12)" />
		<path d="M4.5 8.2A9.5 3.4 0 0 1 12 5.5" opacity="0.6" />
	{:else if kind === "galaxy"}
		<path d="M12 12c0-4.4 3.4-7.6 7.6-7.2-1 3.4-3.6 5.6-7.6 7.2Z" />
		<path d="M12 12c0 4.4-3.4 7.6-7.6 7.2 1-3.4 3.6-5.6 7.6-7.2Z" opacity="0.75" />
		<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
	{:else if kind === "anomaly"}
		<path d="M12 3 21 19H3Z" />
		<path d="M12 8.5 16.5 16h-9Z" opacity="0.6" />
		<path d="M12 3V1.2M19.6 7.4l1.6-.9M4.4 7.4l-1.6-.9" opacity="0.8" />
	{:else if kind === "subspace"}
		<path d="M5 15a7 7 0 0 1 12-5" />
		<path d="M8 18a7 7 0 0 1 2.4-10.6" opacity="0.6" />
		<circle cx="16.5" cy="13.5" r="1.6" />
		<path d="M17.6 12.4 21 9M19 16.5l2.6.8" opacity="0.8" />
	{:else if kind === "rock"}
		<circle cx="12" cy="12" r="8" />
		<circle cx="9.4" cy="9.6" r="1.7" opacity="0.7" />
		<circle cx="14.8" cy="13.8" r="2.3" opacity="0.7" />
		<circle cx="10.2" cy="15.6" r="1" opacity="0.7" />
	{:else if kind === "mars"}
		<circle cx="12" cy="12" r="8" />
		<path d="M5.5 10.4c2.8 1.6 9.6 1.8 13-.6M7 16.2c2.4-1 5.6-1 8 .4" opacity="0.7" />
		<circle cx="12" cy="5.6" r="1.2" opacity="0.8" />
	{:else if kind === "asteroid"}
		<path d="m9 6 5-1.6 4 3.4-1.4 5-5.6 1.4L7 10.6Z" />
		<circle cx="17.6" cy="16.8" r="1.5" opacity="0.8" />
		<circle cx="6.4" cy="16.4" r="1" opacity="0.8" />
		<path d="M3.4 12.6 5 13.4M19.4 8.4l1.4-.8" opacity="0.6" />
	{:else if kind === "gas-giant"}
		<circle cx="12" cy="12" r="8" />
		<path d="M4.4 9.4h15.2M4.4 14.6h15.2" opacity="0.7" />
		<ellipse cx="14.6" cy="12" rx="2" ry="1.2" opacity="0.8" />
	{:else if kind === "ringed"}
		<circle cx="12" cy="12" r="5.6" />
		<ellipse cx="12" cy="12" rx="10" ry="3" transform="rotate(-16 12 12)" />
	{:else if kind === "ice"}
		<circle cx="12" cy="12" r="8" />
		<path d="M12 4v16M5 8.5l14 7M19 8.5l-14 7" opacity="0.55" />
		<circle cx="12" cy="12" r="2.6" opacity="0.9" />
	{:else if kind === "dwarf"}
		<circle cx="10.6" cy="13.4" r="5.4" />
		<circle cx="18.4" cy="6.6" r="2" opacity="0.8" />
		<path d="M4.4 18.6a11 11 0 0 1 15-15" opacity="0.5" stroke-dasharray="2 2.4" />
	{:else if kind === "gateway"}
		<circle cx="12" cy="12" r="4.4" />
		<path d="M12 7.6V3.4M12 16.4v4.2M7.6 12H3.4M16.4 12h4.2" />
		<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
	{:else}
		<path d="M15.6 3.8a9 9 0 1 0 4.6 13.4A7.4 7.4 0 0 1 15.6 3.8Z" />
		<circle cx="9.4" cy="13.6" r="1.4" opacity="0.7" />
		<circle cx="12.6" cy="17.4" r="0.9" opacity="0.7" />
	{/if}
</svg>