<script lang="ts">
	import type { ShipHull } from '$lib/engine/types';
	import { liveryOf } from './fleet';

	let {
		hull,
		active = false,
		captured = false,
	}: {
		hull: ShipHull;
		active?: boolean;
		captured?: boolean;
	} = $props();

	const livery = $derived(liveryOf(hull));
</script>

<div
	class="ship-token"
	class:token-active={active}
	class:token-captured={captured}
	data-hull={hull}
	style="--livery: {livery.color}; --livery-glow: {livery.glow}; --livery-edge: {livery.edge};"
	aria-hidden="true"
>
	<div class="token-body">
		<svg viewBox="0 0 24 24" focusable="false">
			{#if hull === 'vanguard'}
				<!-- Delta-wing interceptor -->
				<path class="hull" d="M12 2.2L20 19.8 12 15.6 4 19.8Z" />
				<path class="hull-detail" d="M12 7.4l2 4.6h-4z" />
				<circle class="engine" cx="9.4" cy="18.6" r="1.1" />
				<circle class="engine" cx="14.6" cy="18.6" r="1.1" />
			{:else if hull === 'cassini'}
				<!-- Dish-array deep-space probe -->
				<path class="hull" d="M11.2 9.4L4.6 6a7.4 7.4 0 0 1 10.2-4.4z" />
				<path class="hull" d="M10.7 9h2.6v10.6h-2.6z" />
				<path class="hull-detail" d="M12 19.6l-2.6 2.6M12 19.6l2.6 2.6" />
				<circle class="engine" cx="12" cy="8.2" r="1.2" />
			{:else if hull === 'helios'}
				<!-- Twin-nacelle solar clipper -->
				<path class="hull" d="M9 6.4h6v11.2H9z" />
				<path class="hull" d="M4.8 4.6h3.2v14.8H4.8zM16 4.6h3.2v14.8H16z" />
				<path class="hull-detail" d="M12 1.8l2 3h-4z" />
				<circle class="engine" cx="6.4" cy="20.6" r="1" />
				<circle class="engine" cx="17.6" cy="20.6" r="1" />
			{:else}
				<!-- Armored hexagonal cruiser -->
				<path class="hull" d="M12 2.4l7.6 4.4v8.8L12 20l-7.6-4.4V6.8z" />
				<path class="hull-detail" d="M12 7.6l3.4 3.6L12 14.8l-3.4-3.6z" />
				<circle class="engine" cx="12" cy="21.4" r="1.1" />
			{/if}
			<ellipse class="specular" cx="9.2" cy="6.4" rx="2.1" ry="1.1" transform="rotate(-24 9.2 6.4)" />
		</svg>
	</div>
</div>

<style>
	.ship-token {
		width: 100%;
		height: 100%;
		position: relative;
	}

	.token-body {
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
	}

	.token-active .token-body {
		filter: drop-shadow(0 0 5px var(--livery-glow)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
	}

	.token-captured .token-body {
		animation: xs-captured-bob 2.6s ease-in-out infinite;
	}

	@media (prefers-reduced-motion: reduce) {
		.token-captured .token-body {
			animation: none;
		}
	}

	svg {
		width: 100%;
		height: 100%;
		display: block;
	}

	.hull {
		fill: var(--livery);
		stroke: var(--livery-edge);
		stroke-width: 0.9;
		stroke-linejoin: round;
	}

	.hull-detail {
		fill: var(--livery-edge);
		opacity: 0.85;
		stroke: none;
	}

	.engine {
		fill: var(--livery-glow);
	}

	.specular {
		fill: rgba(233, 238, 251, 0.5);
	}
</style>
