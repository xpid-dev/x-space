<script lang="ts">
	import type { StructureTier } from '$lib/engine/types';

	let { tier, constructing = false }: { tier: StructureTier; constructing?: boolean } = $props();
</script>

{#if tier > 0}
	<div
		class="structure-icon"
		class:constructing
		data-structure={tier === 4 ? 'starbase' : 'outpost'}
		data-tier={tier}
		role="img"
		aria-label={tier === 4 ? 'Starbase citadel' : `${tier} Outpost beacon${tier === 1 ? '' : 's'}`}
	>
		{#if tier === 4}
			<svg viewBox="0 0 48 48" aria-hidden="true">
				<path d="M24 3 29 12 39 9 37 20 45 24 37 29 39 40 29 36 24 45 19 36 9 40 11 29 3 24 11 20 9 9 19 12Z" />
				<path class="citadel-core" d="M24 13 31 20 29 34 24 39 19 34 17 20Z" />
				<path class="citadel-line" d="M24 13v26M17 20l14 14M31 20 17 34" />
			</svg>
		{:else}
			{#each Array.from({ length: tier }, (_, index) => index) as beacon (beacon)}
				<svg viewBox="0 0 24 32" aria-hidden="true" style={`--beacon: ${beacon};`}>
					<path d="M12 2 18 8 16 25 12 30 8 25 6 8Z" />
					<path class="beacon-core" d="M12 7v16M8 12h8" />
					<circle cx="12" cy="5" r="2" />
				</svg>
			{/each}
		{/if}
	</div>
{/if}

<style>
	.structure-icon { display: flex; align-items: center; justify-content: center; gap: 2px; width: 100%; height: 20px; pointer-events: none; transform-style: preserve-3d; }
	.structure-icon svg { width: 15px; height: 20px; overflow: hidden; fill: var(--signal-amber); filter: drop-shadow(0 0 3px rgb(255 184 77 / 45%)); }
	.structure-icon svg:nth-child(2) { opacity: .85; }
	.structure-icon svg:nth-child(3) { opacity: .7; }
	.structure-icon[data-structure='starbase'] svg { width: 20px; height: 20px; fill: var(--signal-amber); }
	.beacon-core, .citadel-core { fill: var(--card); stroke: var(--signal-ion); stroke-width: 1; }
	.citadel-line { fill: none; stroke: var(--signal-ion); stroke-width: 1; }
	.structure-icon.constructing svg { animation: structure-lock var(--construction-duration, 550ms) cubic-bezier(.2, .8, .2, 1) both; transform-origin: center bottom; }
	@keyframes structure-lock {
		0% { opacity: 0; transform: translateY(-12px) translateZ(28px) rotateX(35deg) scale(1.25); }
		65% { opacity: 1; transform: translateY(2px) translateZ(0) rotateX(0) scale(.94); }
		100% { opacity: 1; transform: translateY(0) translateZ(0) rotateX(0) scale(1); }
	}
	@media (max-width: 639px) {
		.structure-icon { height: 9px; gap: 1px; }
		.structure-icon svg { width: 9px; height: 9px; }
		.structure-icon[data-structure='starbase'] svg { width: 9px; height: 9px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.structure-icon.constructing svg { animation: none; }
	}
</style>
