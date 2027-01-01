<script lang="ts">
	let {
		playerId,
		hull,
		color,
		position,
		flying = false,
		trapped = false,
	}: {
		playerId: number;
		hull: string;
		color: string;
		position: number;
		flying?: boolean;
		trapped?: boolean;
	} = $props();
</script>

<div
	class="ship-token {flying ? 'flying' : ''} {trapped ? 'trapped' : ''}"
	data-player={playerId}
	data-position={position}
	data-hull={hull}
	role="img"
	title="{hull} (Player {playerId + 1})"
	aria-label="{hull} ship, player {playerId + 1}, sector {String(position).padStart(2, '0')}"
>
	<svg viewBox="0 0 40 40" class="h-full w-full" aria-hidden="true">
		{#if hull === 'Cassini'}
			<circle cx="20" cy="20" r="6" fill={color} />
			<ellipse cx="20" cy="20" rx="17" ry="7" fill="none" stroke={color} stroke-width="2" transform="rotate(-30 20 20)" />
			<path d="M20 14 L20 5 M14 20 L5 20" stroke={color} stroke-width="2" />
		{:else if hull === 'Helios'}
			<path d="M20 4 L26 20 L34 30 L20 25 L6 30 L14 20 Z" fill={color} />
			<circle cx="20" cy="19" r="3.5" fill="#060a13" />
			<path d="M20 25 L20 35" stroke={color} stroke-width="2" />
		{:else if hull === 'Aegis'}
			<polygon points="20,4 34,13 34,27 20,36 6,27 6,13" fill="none" stroke={color} stroke-width="2.5" />
			<polygon points="20,11 28,17 28,25 20,30 12,25 12,17" fill={color} opacity="0.85" />
		{:else}
			<!-- Vanguard delta-wing interceptor (default) -->
			<path d="M20 3 L27 22 L36 33 L23 28 L20 35 L17 28 L4 33 L13 22 Z" fill={color} />
			<path d="M20 8 L23 20 L20 24 L17 20 Z" fill="#060a13" opacity="0.55" />
		{/if}
	</svg>
	<span class="token-label" style="color: {color}">{playerId + 1}</span>
</div>

<style>
	.ship-token {
		position: relative;
		width: 100%;
		height: 100%;
		min-width: 20px;
		min-height: 20px;
		display: grid;
		place-items: center;
		perspective: 200px;
	}
	.ship-token .token-label {
		position: absolute;
		right: 1px;
		bottom: 0;
		font-family: "Spline Sans Mono", monospace;
		font-size: 8px;
		font-weight: 700;
		line-height: 1;
	}
	.ship-token.flying {
		animation: hop 180ms ease-in-out;
	}
	.ship-token.trapped {
		transform: rotate(-14deg) scale(0.9);
		opacity: 0.75;
	}
	@keyframes hop {
		0%, 100% { transform: translateY(0) scale(1); }
		45% { transform: translateY(-38%) scale(1.12); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.flying { animation: none; }
	}
</style>
