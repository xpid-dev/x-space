<script lang="ts">
	import type { Hull } from '$lib/engine/types';

	let {
		hull,
		color,
		size = 24
	}: {
		hull: Hull;
		color: string;
		size?: number;
	} = $props();

	// Specular engine-glow gradient shared by all four hulls.
	const glowId = $derived(`ship-glow-${hull}`);
</script>

<svg
	viewBox="0 0 24 24"
	width={size}
	height={size}
	role="img"
	aria-hidden="true"
	style:display="block"
>
	<defs>
		<radialGradient id={glowId} cx="0.5" cy="0.85" r="0.5">
			<stop offset="0%" stop-color={color} stop-opacity="0.9" />
			<stop offset="100%" stop-color={color} stop-opacity="0" />
		</radialGradient>
	</defs>

	{#if hull === 'vanguard'}
		<!-- Delta-wing interceptor -->
		<path d="M12 1.5 21 20l-9-4.8L3 20 12 1.5Z" fill={color} fill-opacity="0.22" stroke={color} stroke-width="1.4" stroke-linejoin="round" />
		<path d="M12 6.5 16.5 17 12 14.6 7.5 17 12 6.5Z" fill={color} fill-opacity="0.5" stroke="none" />
		<circle cx="12" cy="10.5" r="1.3" fill="var(--foreground)" opacity="0.9" />
	{:else if hull === 'cassini'}
		<!-- Dish-array deep-space probe -->
		<circle cx="12" cy="12" r="9" fill="url(#{glowId})" stroke="none" opacity="0.5" />
		<path d="M6 10a6.5 6.5 0 0 1 11-3.5" fill="none" stroke={color} stroke-width="1.4" stroke-linecap="round" />
		<path d="M8 11.5a4.4 4.4 0 0 1 7.4-2.4" fill="none" stroke={color} stroke-width="1.2" stroke-linecap="round" opacity="0.7" />
		<rect x="10.4" y="12.5" width="3.2" height="5.5" rx="1" fill={color} fill-opacity="0.35" stroke={color} stroke-width="1.2" />
		<path d="M12 18v3.5M8.5 21.5h7" stroke={color} stroke-width="1.3" stroke-linecap="round" />
		<circle cx="12" cy="10.8" r="1.1" fill={color} />
	{:else if hull === 'helios'}
		<!-- Twin-nacelle solar clipper -->
		<path d="M4 8.5h4.6v11H4a1.6 1.6 0 0 1-1.6-1.6v-7.8A1.6 1.6 0 0 1 4 8.5Z" fill={color} fill-opacity="0.3" stroke={color} stroke-width="1.3" />
		<path d="M15.4 8.5H20a1.6 1.6 0 0 1 1.6 1.6v7.8a1.6 1.6 0 0 1-1.6 1.6h-4.6v-11Z" fill={color} fill-opacity="0.3" stroke={color} stroke-width="1.3" />
		<path d="M8.6 12h6.8M12 5.5v13" stroke={color} stroke-width="1.4" stroke-linecap="round" />
		<circle cx="12" cy="5" r="1.6" fill={color} />
	{:else}
		<!-- Armored hexagonal cruiser (Aegis) -->
		<path d="M12 2 20.5 7v10L12 22 3.5 17V7L12 2Z" fill={color} fill-opacity="0.22" stroke={color} stroke-width="1.4" stroke-linejoin="round" />
		<path d="M12 7.5 16.5 10v4L12 16.5 7.5 14v-4L12 7.5Z" fill={color} fill-opacity="0.5" stroke="none" />
		<circle cx="12" cy="12" r="1.4" fill="var(--foreground)" opacity="0.9" />
	{/if}
</svg>