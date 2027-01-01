<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space }: { space: Space } = $props();
	const color = $derived(
		space.kind === "property"
			? `var(--sector-${space.group})`
			: space.kind === "galaxy"
				? "var(--space-galaxy)"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)"
					: space.corner === "earth"
						? "var(--corner-earth)"
						: space.corner === "black-hole"
							? "var(--corner-blackhole)"
							: "var(--corner-wormhole)",
	);
</script>

<svg viewBox="0 0 40 28" class="emblem" style="color: {color}" aria-hidden="true">
	{#if space.kind === "corner" && space.corner === "black-hole"}
		<circle cx="20" cy="14" r="5" fill="currentColor" /><ellipse cx="20" cy="14" rx="13" ry="5" fill="none" stroke="currentColor" stroke-width="1.6" transform="rotate(-18 20 14)" /><ellipse cx="20" cy="14" rx="9" ry="3.4" fill="none" stroke="var(--signal-amber)" stroke-width="1.2" transform="rotate(-18 20 14)" />
	{:else if space.kind === "corner" && space.corner !== "earth"}
		<circle cx="14" cy="14" r="7" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="26" cy="14" r="7" fill="none" stroke="var(--signal-ion)" stroke-width="1.8" /><path d="M18 11 L22 17 M22 11 L18 17" stroke="#e9eefb" stroke-width="1.4" />
	{:else if space.kind === "corner"}
		<circle cx="20" cy="14" r="6.5" fill="currentColor" opacity="0.85" /><ellipse cx="20" cy="14" rx="13" ry="4.6" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-16 20 14)" />
	{:else if space.kind === "galaxy"}
		<path d="M20 4 A10 10 0 0 1 30 14 A7 7 0 0 1 20 21 A4 4 0 0 1 16 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /><circle cx="20" cy="14" r="2" fill="currentColor" />
	{:else if space.kind === "card" && space.deck === "anomaly"}
		<path d="M20 3 L23 12 L32 14 L23 16 L20 25 L17 16 L8 14 L17 12 Z" fill="currentColor" /><circle cx="20" cy="14" r="2.4" fill="#060a13" />
	{:else if space.kind === "card"}
		<path d="M20 4 L26 12 L20 24 L14 12 Z" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="20" cy="14" r="2.6" fill="currentColor" />
	{:else}
		<circle cx="20" cy="14" r="8" fill="currentColor" opacity="0.9" /><path d="M12 14 A8 8 0 0 1 28 14" fill="none" stroke="#e9eefb" stroke-width="1.4" opacity="0.8" />
	{/if}
</svg>

<style>
	.emblem {
		width: 100%;
		max-width: 40px;
		height: auto;
	}
</style>
