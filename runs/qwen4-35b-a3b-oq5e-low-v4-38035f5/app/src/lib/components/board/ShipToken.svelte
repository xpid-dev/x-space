<script lang="ts">
	import { cn } from '$lib/utils';
	import type { HullId } from '$lib/engine/types';

	let {
		hull,
		livery,
		class: className = '',
	}: {
		hull: HullId;
		livery: string;
		class?: string;
	} = $props();
</script>

<!-- Bespoke hull-class silhouettes (docs/DESIGN-BRIEF.md §4): tinted livery, specular
     highlight, engine glow. Stroke-consistent across all four classes. -->
<svg
	viewBox="0 0 24 24"
	aria-hidden="true"
	class={cn('token', className)}
	data-hull={hull}
	style:--livery={livery}
>
	<defs>
		<linearGradient id="spec-{hull}" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="rgba(233,238,251,0.55)" />
			<stop offset="0.45" stop-color="rgba(233,238,251,0.08)" />
			<stop offset="1" stop-color="rgba(3,10,20,0.35)" />
		</linearGradient>
	</defs>
	{#if hull === 'vanguard'}
		<!-- Delta-wing interceptor -->
		<path
			d="M12 2.6 20.4 19.8 12 15.6 3.6 19.8 12 2.6Z"
			fill="var(--livery)"
		 stroke="rgba(3,10,20,0.55)"
			stroke-width="0.9"
		/>
		<path d="M12 2.6 20.4 19.8 12 15.6 3.6 19.8 12 2.6Z" fill="url(#spec-{hull})" />
		<path d="M12 5.4 15 14.4 12 13 9 14.4 12 5.4Z" fill="rgba(3,10,20,0.35)" />
		<circle cx="12" cy="17.4" r="1.5" fill="rgba(75,225,255,0.9)" />
	{:else if hull === 'cassini'}
		<!-- Dish-array deep-space probe -->
		<rect x="10.4" y="10.6" width="3.2" height="8.8" rx="1.2" fill="var(--livery)" stroke="rgba(3,10,20,0.55)" stroke-width="0.9" />
		<path d="M10.4 12.2 4.6 8.4M13.6 12.2l5.8-3.8" stroke="var(--livery)" stroke-width="1.3" stroke-linecap="round" />
		<ellipse cx="12" cy="6.6" rx="6.4" ry="4.4" fill="var(--livery)" stroke="rgba(3,10,20,0.55)" stroke-width="0.9" />
		<ellipse cx="12" cy="6.6" rx="6.4" ry="4.4" fill="url(#spec-{hull})" />
		<ellipse cx="12" cy="6.6" rx="3.4" ry="2.2" fill="rgba(3,10,20,0.4)" />
		<circle cx="12" cy="6.6" r="1" fill="rgba(233,238,251,0.85)" />
		<circle cx="12" cy="20.6" r="1.3" fill="rgba(75,225,255,0.9)" />
	{:else if hull === 'helios'}
		<!-- Twin-nacelle solar clipper -->
		<path d="M12 3.4c1.8 2.6 2.6 5.6 2.4 9.2L12 21l-2.4-8.4c-.2-3.6.6-6.6 2.4-9.2Z" fill="var(--livery)" stroke="rgba(3,10,20,0.55)" stroke-width="0.9" />
		<path d="M12 3.4c1.8 2.6 2.6 5.6 2.4 9.2L12 21l-2.4-8.4c-.2-3.6.6-6.6 2.4-9.2Z" fill="url(#spec-{hull})" />
		<rect x="3.4" y="9.4" width="3.4" height="8.6" rx="1.7" fill="var(--livery)" stroke="rgba(3,10,20,0.55)" stroke-width="0.9" />
		<rect x="17.2" y="9.4" width="3.4" height="8.6" rx="1.7" fill="var(--livery)" stroke="rgba(3,10,20,0.55)" stroke-width="0.9" />
		<path d="M6.8 12h2.9M14.3 12h2.9" stroke="rgba(3,10,20,0.5)" stroke-width="1.1" />
		<circle cx="5.1" cy="19.6" r="1.1" fill="rgba(255,184,77,0.95)" />
		<circle cx="18.9" cy="19.6" r="1.1" fill="rgba(255,184,77,0.95)" />
	{:else}
		<!-- Armored hexagonal cruiser -->
		<path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z" fill="var(--livery)" stroke="rgba(3,10,20,0.55)" stroke-width="0.9" />
		<path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z" fill="url(#spec-{hull})" />
		<path d="M12 7 16.4 9.6v5.2L12 17.4 7.6 14.8V9.6L12 7Z" fill="rgba(3,10,20,0.42)" />
		<circle cx="12" cy="12.2" r="1.7" fill="rgba(75,225,255,0.95)" />
		<path d="M12 2.8v4.2M4 7.4l3.6 2.2M20 7.4l-3.6 2.2" stroke="rgba(233,238,251,0.4)" stroke-width="0.8" />
	{/if}
</svg>
<style>
	/* The component owns its root styling: parent scoped CSS cannot reach a Svelte
	   component's root element, so sizing lives on wrapper elements and state
	   classes are defined here (where they match). */
	svg.token {
		display: block;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.6));
	}

	svg.glow {
		filter: drop-shadow(0 0 8px color-mix(in srgb, var(--livery) 55%, transparent));
	}

	svg.flight {
		animation: hop-in 180ms ease-out;
		filter:
			drop-shadow(0 6px 6px rgba(0, 0, 0, 0.65))
			drop-shadow(0 0 8px color-mix(in srgb, var(--livery) 60%, transparent));
	}

	svg.trapped {
		opacity: 0.75;
		transform: rotate(-14deg) scale(0.88);
		filter: saturate(0.6) drop-shadow(0 0 6px rgba(255, 92, 119, 0.45));
	}

	@keyframes hop-in {
		0% {
			transform: translateY(-26%) scale(1.22);
			opacity: 0.6;
		}
		60% {
			transform: translateY(4%) scale(0.96);
			opacity: 1;
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		svg.flight {
			animation: none;
		}
	}
</style>
