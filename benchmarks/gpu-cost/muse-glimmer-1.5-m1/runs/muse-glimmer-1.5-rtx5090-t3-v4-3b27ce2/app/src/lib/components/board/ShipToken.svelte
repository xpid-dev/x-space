<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let { hull, color, name, space, settled, active }: { hull: HullId; color: string; name: string; space: number; settled: boolean; active: boolean } = $props();
</script>

<div
	class="ship-token {active ? 'ship-token--active' : ''}"
	data-player={name}
	data-space={space}
	data-settled={settled}
	role="img"
	aria-label="{name} ship ({hull})"
>
	<svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
		{#if hull === 'vanguard'}
			<polygon points="20,4 34,32 20,26 6,32" fill={color} stroke="#060a13" stroke-width="1.5" />
			<polygon points="20,4 26,24 20,26 14,24" fill="#e9eefb" opacity="0.75" />
		{:else if hull === 'cassini'}
			<circle cx="20" cy="20" r="6" fill={color} stroke="#060a13" stroke-width="1.5" />
			<ellipse cx="20" cy="12" rx="13" ry="5" fill="none" stroke={color} stroke-width="2.5" />
			<line x1="20" y1="12" x2="20" y2="20" stroke={color} stroke-width="2" />
			<line x1="20" y1="26" x2="12" y2="35" stroke={color} stroke-width="2.5" />
			<line x1="20" y1="26" x2="28" y2="35" stroke={color} stroke-width="2.5" />
		{:else if hull === 'helios'}
			<rect x="16" y="10" width="8" height="20" rx="3" fill={color} stroke="#060a13" stroke-width="1.5" />
			<rect x="5" y="14" width="7" height="12" rx="2" fill={color} opacity="0.8" stroke="#060a13" />
			<rect x="28" y="14" width="7" height="12" rx="2" fill={color} opacity="0.8" stroke="#060a13" />
			<circle cx="20" cy="17" r="3" fill="#e9eefb" />
			<line x1="12" y1="18" x2="28" y2="18" stroke="#060a13" stroke-width="1.5" />
		{:else}
			<polygon points="20,3 35,12 35,28 20,37 5,28 5,12" fill={color} stroke="#060a13" stroke-width="1.5" />
			<polygon points="20,9 29,14 29,26 20,31 11,26 11,14" fill="#060a13" opacity="0.35" />
			<circle cx="20" cy="20" r="3.5" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
		background: #05080f;
		filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.65));
	}
	.ship-token--active {
		transform: translateY(-2px) scale(1.12);
		filter: drop-shadow(0 0 6px var(--signal-ion)) drop-shadow(0 3px 4px rgb(0 0 0 / 0.7));
	}
	@media (prefers-reduced-motion: no-preference) {
		.ship-token {
			animation: hop 180ms ease-out;
		}
		@keyframes hop {
			0% {
				transform: translateY(-6px) scale(1.1);
			}
			100% {
				transform: translateY(0) scale(1);
			}
		}
	}
</style>
