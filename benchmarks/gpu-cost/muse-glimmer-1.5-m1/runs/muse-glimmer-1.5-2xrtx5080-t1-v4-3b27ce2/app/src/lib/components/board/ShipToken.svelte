<script lang="ts">
	let {
		hull,
		color,
		playerId,
		position,
		active = false,
		hopping = false,
	}: {
		hull: string;
		color: string;
		playerId: number;
		position: number;
		active?: boolean;
		hopping?: boolean;
	} = $props();
</script>

<span
	class="ship-token"
	class:active
	class:hopping
	role="img"
	data-position={position}
	data-player-id={playerId}
	data-hull={hull}
	style="--livery: {color}"
	aria-label="{hull} ship, sector {position}"
>
	{#if hull === "Vanguard"}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<path d="M16 3 29 27 16 21 3 27Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
			<circle cx="16" cy="17" r="2.6" fill="#060a13" />
		</svg>
	{:else if hull === "Cassini"}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<rect x="12" y="10" width="8" height="14" rx="3" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
			<circle cx="16" cy="8" r="5.5" fill="none" stroke="var(--livery)" stroke-width="2.2" />
			<path d="M16 8 21 3M16 8 11 3" stroke="var(--livery)" stroke-width="1.6" />
			<path d="M9 26h14" stroke="#e9eefb" stroke-width="1.6" />
		</svg>
	{:else if hull === "Helios"}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<path d="M16 4v18M8 10h16M6 20h20" stroke="var(--livery)" stroke-width="2.2" stroke-linecap="round" />
			<rect x="13" y="12" width="6" height="10" rx="2" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.3" />
			<circle cx="8" cy="10" r="2.4" fill="#e9eefb" /><circle cx="24" cy="10" r="2.4" fill="#e9eefb" />
		</svg>
	{:else}
		<!-- Aegis -->
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<path d="M16 3 28 10v12L16 29 4 22V10Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
			<path d="M16 9 23 13v6l-7 4-7-4v-6Z" fill="#060a13" />
			<circle cx="16" cy="16" r="2.4" fill="var(--livery)" />
		</svg>
	{/if}
</span>

<style>
	.ship-token {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-token svg {
		width: 100%;
		height: 100%;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 6px var(--livery)) drop-shadow(0 3px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-token.hopping {
		animation: hop-lift 190ms ease-out;
	}
	@keyframes hop-lift {
		0% {
			transform: translateY(0) scale(1);
		}
		40% {
			transform: translateY(-45%) scale(1.12) rotate(-4deg);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.hopping {
			animation: none;
		}
	}
</style>
