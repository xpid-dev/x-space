<script lang="ts">
	import { fleetFor } from "./fleet";

	let { playerId, position, active = false }: { playerId: number; position: number; active?: boolean } = $props();

	const spec = $derived(fleetFor(playerId));
</script>

<span
	class="ship-token {active ? 'ship-token--active' : ''}"
	data-player={playerId}
	data-position={position}
	data-hull={spec.hull}
	aria-label="{spec.name} ship at sector {String(position).padStart(2, '0')}"
	role="img"
	style="color: {spec.color}"
>
	<svg viewBox="0 0 32 32" aria-hidden="true">
		{#if spec.hull === "vanguard"}
			<path d="M16 3 L27 26 L16 21 L5 26 Z" fill="currentColor" stroke="#060a13" stroke-width="1.4" />
			<path d="M16 3 L16 21" stroke="#060a13" stroke-width="1" opacity="0.5" />
		{:else if spec.hull === "cassini"}
			<ellipse cx="16" cy="11" rx="11" ry="6" fill="none" stroke="currentColor" stroke-width="2.4" />
			<path d="M16 11 L16 26 M11 26 L21 26" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
			<circle cx="16" cy="11" r="2.4" fill="currentColor" />
		{:else if spec.hull === "helios"}
			<rect x="14" y="6" width="4" height="20" rx="2" fill="currentColor" />
			<rect x="5" y="11" width="4" height="10" rx="2" fill="currentColor" />
			<rect x="23" y="11" width="4" height="10" rx="2" fill="currentColor" />
			<circle cx="16" cy="16" r="3.4" fill="#060a13" stroke="currentColor" stroke-width="1.6" />
		{:else}
			<polygon points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5" fill="currentColor" stroke="#060a13" stroke-width="1.4" />
			<polygon points="16,9 21,12.5 21,19.5 16,23 11,19.5 11,12.5" fill="#060a13" opacity="0.75" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 20px;
		min-height: 20px;
		transition: transform 160ms ease;
	}
	.ship-token svg {
		width: 86%;
		height: 86%;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
	}
	.ship-token--active {
		transform: translateZ(8px) scale(1.12);
		filter: drop-shadow(0 0 6px currentColor);
	}
</style>
