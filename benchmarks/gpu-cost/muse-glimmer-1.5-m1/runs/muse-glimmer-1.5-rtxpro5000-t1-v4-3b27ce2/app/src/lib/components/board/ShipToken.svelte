<script lang="ts">
	import type { Player } from '$lib/engine/types';

	let {
		player,
		active = false,
		hopping = false,
		warping = false,
	}: { player: Player; active?: boolean; hopping?: boolean; warping?: boolean } = $props();
</script>

<svg
	viewBox="0 0 32 32"
	class="h-full w-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.7)] {hopping
		? 'scale-125 -translate-y-1.5'
		: warping
			? 'scale-150 opacity-80'
			: ''}"
	aria-hidden="true"
	focusable="false"
>
	{#if player.hullIndex === 0}
		<!-- Vanguard: elongated delta-wing interceptor -->
		<path
			d="M16 1 L20.5 13 L29 21 L20 19 L16 28 L12 19 L3 21 L11.5 13 Z"
			fill={player.livery}
			stroke="#e9eefb"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<path d="M16 5 L18 12 L16 24 L14 12 Z" fill="#e9eefb" opacity="0.9" />
	{:else if player.hullIndex === 1}
		<!-- Cassini: parabolic dish on a mast over a probe body -->
		<path
			d="M4 10 A13 13 0 0 0 28 10 L23.5 10 A8.5 8.5 0 0 1 8.5 10 Z"
			fill={player.livery}
			stroke="#e9eefb"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<path d="M16 10 L16 19 M16 19 L12 24 M16 19 L20 24" stroke={player.livery} stroke-width="2" stroke-linecap="round" />
		<rect x="11.5" y="24" width="9" height="5" rx="1" fill={player.livery} stroke="#e9eefb" stroke-width="0.8" />
		<circle cx="16" cy="8" r="1.6" fill="#e9eefb" />
	{:else if player.hullIndex === 2}
		<!-- Helios: twin-nacelle clipper with solar panels -->
		<path
			d="M16 2 L18.5 9 L18.5 21 L16 29 L13.5 21 L13.5 9 Z"
			fill={player.livery}
			stroke="#e9eefb"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<rect x="2" y="11" width="8" height="5" rx="1" fill={player.livery} stroke="#e9eefb" stroke-width="0.8" />
		<rect x="22" y="11" width="8" height="5" rx="1" fill={player.livery} stroke="#e9eefb" stroke-width="0.8" />
		<path d="M4 13.5h4M24 13.5h4" stroke="#0a101d" stroke-width="1" />
		<circle cx="16" cy="9" r="2" fill="#e9eefb" />
	{:else}
		<!-- Aegis: hexagonal armored cruiser with prow -->
		<path
			d="M16 2 L28 8 L28 24 L16 30 L4 24 L4 8 Z"
			fill={player.livery}
			stroke="#e9eefb"
			stroke-width="1"
			stroke-linejoin="round"
		/>
		<path d="M16 7 L23 11 L23 21 L16 25 L9 21 L9 11 Z" fill="#0a101d" opacity="0.5" />
		<path d="M16 7 L16 25 M9 11 L23 21 M23 11 L9 21" stroke="#e9eefb" stroke-width="0.7" opacity="0.6" />
		<circle cx="16" cy="16" r="2.4" fill="#e9eefb" />
	{/if}
	{#if active}
		<circle
			cx="16"
			cy="16"
			r="14.5"
			fill="none"
			stroke="#e9eefb"
			stroke-width="1.4"
			stroke-dasharray="3 2.4"
			opacity="0.9"
		/>
	{/if}
</svg>
