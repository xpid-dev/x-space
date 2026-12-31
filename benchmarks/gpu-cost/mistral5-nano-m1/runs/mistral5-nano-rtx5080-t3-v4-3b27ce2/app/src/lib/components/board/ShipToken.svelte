<script lang="ts">
	import type { Player } from '$lib/engine/types';

	let { player, orbital = false }: { player: Player; orbital?: boolean } = $props();
</script>

<div class="ship-token__body" class:orbital aria-hidden="true">
	<svg viewBox="0 0 48 48" focusable="false">
		<g fill="currentColor" stroke="currentColor" stroke-linejoin="round">
			{#if player.hull === 'vanguard'}
				<path d="M24 3 43 41 24 33 5 41Z" fill-opacity=".9" stroke-width="1.4" />
				<path d="m24 10 7 20-7-4-7 4Z" fill="#e9eefb" fill-opacity=".72" stroke="none" />
				<path d="M8 39 3 44M40 39l5 5" fill="none" stroke-width="2" />
			{:else if player.hull === 'cassini'}
				<circle cx="24" cy="18" r="9" fill-opacity=".22" stroke-width="1.5" />
				<path d="M14 15c5-8 15-8 20 0M17 11l14 14M31 11 17 25" fill="none" stroke-width="1.2" />
				<path d="M24 27v14M13 42h22M17 31l-5 8M31 31l5 8" fill="none" stroke-width="2" />
				<circle cx="24" cy="18" r="3" fill="#e9eefb" stroke="none" />
			{:else if player.hull === 'helios'}
				<path d="M9 7h8v27H9zM31 7h8v27h-8z" fill-opacity=".85" stroke-width="1.3" />
				<path d="m17 15 7-5 7 5v17l-7 7-7-7Z" fill-opacity=".55" stroke-width="1.4" />
				<path d="M13 34v7M35 34v7M24 10v25" fill="none" stroke-width="2" />
				<path d="M17 11h-8M39 11h-8" fill="none" stroke="#e9eefb" stroke-width="1.2" />
			{:else}
				<path d="m24 3 17 10v21l-17 11L7 34V13Z" fill-opacity=".82" stroke-width="1.5" />
				<path d="m24 10 10 6v14l-10 7-10-7V16Z" fill="#e9eefb" fill-opacity=".35" stroke="none" />
				<path d="M7 17 2 25l5 8M41 17l5 8-5 8M24 3v7M24 41v5" fill="none" stroke-width="1.8" />
			{/if}
		</g>
		<path class="ship-token__engine" d="M20 43h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
	</svg>
</div>

<style>
	.ship-token__body {
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.65));
		transform-style: preserve-3d;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.ship-token__engine {
		opacity: 0.8;
	}
	.ship-token__body.orbital {
		animation: orbital-hover 2.8s ease-in-out infinite;
	}
	@keyframes orbital-hover {
		0%, 100% { transform: translateZ(0) rotateX(12deg) rotateZ(-14deg) scale(0.86); }
		50% { transform: translateZ(8px) rotateX(18deg) rotateZ(-8deg) scale(0.9); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token__body.orbital {
			animation: none;
			transform: rotate(-12deg) scale(0.86);
		}
	}
</style>
