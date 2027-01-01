<script lang="ts">
	interface Props {
		hull: string;
		color: string;
		label: string;
		position: number;
		settledPosition: number;
		active?: boolean;
		hopping?: boolean;
		warping?: boolean;
		trapped?: boolean;
	}
	let {
		hull,
		color,
		label,
		position,
		settledPosition,
		active = false,
		hopping = false,
		warping = false,
		trapped = false,
	}: Props = $props();
</script>

<div
	class="ship-token {active ? 'ship-active' : ''} {hopping ? 'ship-hop' : ''} {warping
		? 'ship-warp'
		: ''} {trapped ? 'ship-trapped' : ''}"
	data-player={label}
	data-position={position}
	data-settled-position={settledPosition}
	data-hull={hull}
	role="img"
	aria-label="{label} ship {hull} at sector {String(position).padStart(2, '0')}"
	style="--livery: {color}"
>
	<svg viewBox="0 0 48 48" aria-hidden="true">
		{#if hull === 'cassini'}
			<!-- Dish-array deep-space probe -->
			<ellipse cx="24" cy="18" rx="15" ry="8" fill="none" stroke="var(--livery)" stroke-width="2.5" />
			<ellipse cx="24" cy="18" rx="7" ry="3.6" fill="var(--livery)" opacity="0.85" />
			<line x1="24" y1="18" x2="24" y2="34" stroke="var(--livery)" stroke-width="2.5" />
			<rect x="19" y="34" width="10" height="6" rx="1.5" fill="var(--livery)" />
			<circle cx="24" cy="43" r="2.2" fill="#4be1ff" />
		{:else if hull === 'helios'}
			<!-- Twin-nacelle solar clipper -->
			<path d="M24 6 L30 22 L24 42 L18 22 Z" fill="var(--livery)" />
			<rect x="7" y="18" width="7" height="12" rx="2" fill="var(--livery)" opacity="0.85" />
			<rect x="34" y="18" width="7" height="12" rx="2" fill="var(--livery)" opacity="0.85" />
			<circle cx="24" cy="13" r="2.4" fill="#fff" opacity="0.9" />
		{:else if hull === 'aegis'}
			<!-- Armored hexagonal cruiser -->
			<polygon points="24,5 40,14 40,34 24,43 8,34 8,14" fill="none" stroke="var(--livery)" stroke-width="3" />
			<polygon points="24,13 33,18.5 33,29.5 24,35 15,29.5 15,18.5" fill="var(--livery)" opacity="0.9" />
			<circle cx="24" cy="24" r="3" fill="#060a13" />
		{:else}
			<!-- Vanguard delta-wing interceptor (default) -->
			<path d="M24 4 L32 26 L42 38 L30 33 L24 44 L18 33 L6 38 L16 26 Z" fill="var(--livery)" />
			<circle cx="24" cy="22" r="3" fill="#fff" opacity="0.9" />
		{/if}
	</svg>
	<span class="ship-tag font-mono">{label}</span>
</div>

<style>
	.ship-token {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0;
		min-width: 0;
		padding: 1px;
		border-radius: 6px;
	}
	.ship-token svg {
		width: 100%;
		max-width: 24px;
		max-height: 26px;
		object-fit: contain;
		height: auto;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-tag {
		font-size: 8px;
		letter-spacing: 0.08em;
		color: var(--livery);
		line-height: 1;
		font-weight: 700;
		text-align: center;
		overflow: hidden;
		white-space: nowrap;
		max-width: 100%;
	}
	.ship-active {
		outline: 1.5px solid var(--signal-ion);
		outline-offset: -1.5px;
		background: rgba(75, 225, 255, 0.12);
	}
	.ship-hop {
		animation: hop 190ms ease-out;
	}
	.ship-warp {
		animation: warp-streak 750ms ease-in-out;
	}
	.ship-trapped {
		animation: spiral-in 750ms ease-in;
	}
	@keyframes hop {
		0% {
			transform: translateY(0) scale(1);
		}
		45% {
			transform: translateY(-12px) scale(1.12) rotate(-3deg);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@keyframes warp-streak {
		0% {
			transform: scale(1.25) rotate(14deg);
			filter: drop-shadow(0 0 10px var(--signal-violet));
		}
		50% {
			transform: scale(0.8) rotate(-8deg);
		}
		100% {
			transform: scale(1) rotate(0deg);
		}
	}
	@keyframes spiral-in {
		0% {
			transform: rotate(0deg) scale(1);
		}
		100% {
			transform: rotate(120deg) scale(0.82);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-hop,
		.ship-warp,
		.ship-trapped {
			animation: none;
		}
	}
</style>
