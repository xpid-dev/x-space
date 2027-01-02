<script lang="ts">
	import type { HullClass } from '$lib/engine/types';

	let {
		hull,
		livery,
		size = 20,
	}: {
		hull: HullClass;
		livery: string;
		size?: number;
	} = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	aria-hidden="true"
	focusable="false"
>
	{#if hull === 'vanguard'}
		<!-- Delta-wing interceptor -->
		<path
			d="M12 2.4 21 20.4 12 15.8 3 20.4Z"
			fill={livery}
			stroke="rgba(6,10,19,0.6)"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<path d="M12 6.4 15.4 17 12 15.2 8.6 17Z" fill="rgba(6,10,19,0.45)" />
		<circle cx="12" cy="19.4" r="1.5" fill="#fff" opacity="0.85" />
	{:else if hull === 'cassini'}
		<!-- Dish-array deep-space probe -->
		<path
			d="M3.4 11.2a8.6 8.6 0 0 1 14-6.6L5.6 16.4Z"
			fill={livery}
			stroke="rgba(6,10,19,0.6)"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<path d="M4.8 12.4a6.4 6.4 0 0 1 10.2-4.8" stroke="rgba(6,10,19,0.45)" stroke-width="1" fill="none" />
		<path d="M9.2 13.6 14.4 18.8" stroke={livery} stroke-width="1.8" stroke-linecap="round" />
		<rect x="12.6" y="16.2" width="8" height="5.4" rx="1.2" fill={livery} stroke="rgba(6,10,19,0.6)" stroke-width="1" />
		<path d="M14.4 18.9h4.4" stroke="rgba(6,10,19,0.5)" stroke-width="1" />
		<circle cx="8.6" cy="7.6" r="1.5" fill="#fff" opacity="0.9" />
		<path d="M8.6 7.6 6.4 10.2" stroke="rgba(6,10,19,0.55)" stroke-width="1" />
	{:else if hull === 'helios'}
		<!-- Twin-nacelle solar clipper -->
		<rect x="2.6" y="8.6" width="5.4" height="10.8" rx="2" fill={livery} stroke="rgba(6,10,19,0.6)" stroke-width="1" />
		<rect x="16" y="8.6" width="5.4" height="10.8" rx="2" fill={livery} stroke="rgba(6,10,19,0.6)" stroke-width="1" />
		<path d="M12 3.2 14.6 9v11.4h-4.8V9Z" fill={livery} stroke="rgba(6,10,19,0.6)" stroke-width="1" stroke-linejoin="round" />
		<path d="M8 12h8M8 16h8" stroke="rgba(6,10,19,0.5)" stroke-width="1.2" />
		<circle cx="12" cy="6.6" r="1.2" fill="#fff" opacity="0.9" />
	{:else}
		<!-- Armored hexagonal cruiser -->
		<path
			d="M12 2.2 20.4 7v10L12 21.8 3.6 17V7Z"
			fill={livery}
			stroke="rgba(6,10,19,0.6)"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<path d="M12 6.6 16.6 9.3v5.4L12 17.4 7.4 14.7V9.3Z" fill="rgba(6,10,19,0.42)" />
		<circle cx="12" cy="12" r="1.6" fill="#fff" opacity="0.9" />
	{/if}
</svg>
