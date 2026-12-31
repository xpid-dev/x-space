<script lang="ts">
	import type { HullClass } from '$lib/engine/types';

	let {
		hull,
		color,
		label = hull,
		active = false,
	}: { hull: HullClass; color: string; label?: string; active?: boolean } = $props();
</script>

<svg
	class="ship-token"
	class:active
	style={`--ship-livery: ${color}`}
	viewBox="0 0 64 64"
	role="img"
	aria-label={label}
>
	<title>{label}</title>
	<g class="engine-glow" fill="none" stroke="var(--ship-livery)" stroke-width="2">
		<path d="M25 55 L32 63 L39 55" />
		<path d="M29 56 L32 60 L35 56" opacity=".55" />
	</g>
	{#if hull === 'vanguard'}
		<path d="M32 3 L58 51 L38 44 L32 59 L26 44 L6 51 Z" fill="var(--ship-livery)" stroke="#e9eefb" stroke-width="1.2" />
		<path d="M32 12 L42 39 L32 34 L22 39 Z" fill="#0a101d" stroke="#e9eefb" stroke-width="1" />
		<path d="M12 47 L27 42 M52 47 L37 42" stroke="#060a13" stroke-width="2" />
	{:else if hull === 'cassini'}
		<path d="M25 24 L39 24 L43 49 L21 49 Z" fill="var(--ship-livery)" stroke="#e9eefb" stroke-width="1.2" />
		<path d="M12 14 Q32 -2 52 14 Q32 30 12 14 Z" fill="#111b2f" stroke="var(--ship-livery)" stroke-width="2" />
		<path d="M32 14 L32 3 M20 17 L14 8 M44 17 L50 8" stroke="#e9eefb" stroke-width="1.5" />
		<circle cx="32" cy="14" r="3" fill="#4be1ff" />
		<path d="M23 49 L18 58 M41 49 L46 58" stroke="var(--ship-livery)" stroke-width="3" />
	{:else if hull === 'helios'}
		<path d="M32 5 L40 23 L38 53 L26 53 L24 23 Z" fill="var(--ship-livery)" stroke="#e9eefb" stroke-width="1.2" />
		<path d="M17 18 L24 22 L22 51 L14 47 Z M47 18 L40 22 L42 51 L50 47 Z" fill="#111b2f" stroke="var(--ship-livery)" stroke-width="2" />
		<path d="M8 22 L23 27 M56 22 L41 27 M8 39 L22 35 M56 39 L42 35" stroke="#4be1ff" stroke-width="2" />
		<path d="M32 13 L37 25 L32 31 L27 25 Z" fill="#060a13" />
	{:else}
		<path d="M32 4 L55 17 L58 43 L32 59 L6 43 L9 17 Z" fill="var(--ship-livery)" stroke="#e9eefb" stroke-width="1.2" />
		<path d="M32 12 L46 21 L47 39 L32 49 L17 39 L18 21 Z" fill="#111b2f" stroke="#e9eefb" stroke-width="1" />
		<path d="M32 18 L40 25 L37 39 L32 43 L27 39 L24 25 Z" fill="var(--ship-livery)" opacity=".75" />
		<path d="M9 25 L20 29 M55 25 L44 29 M12 42 L23 37 M52 42 L41 37" stroke="#060a13" stroke-width="2" />
	{/if}
</svg>

<style>
	.ship-token {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
		filter: drop-shadow(0 2px 2px rgb(0 0 0 / 65%));
		transform-style: preserve-3d;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 5px var(--ship-livery)) drop-shadow(0 3px 3px rgb(0 0 0 / 70%));
	}
	.engine-glow {
		opacity: .8;
	}
</style>
