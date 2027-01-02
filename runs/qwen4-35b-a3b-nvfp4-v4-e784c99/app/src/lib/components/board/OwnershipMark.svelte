<script lang="ts">
	import type { Holding } from "$lib/engine/types";

	let {
		holding,
		livery = "#4be1ff",
		locking = null,
		compact = false,
	}: {
		holding: Holding | null;
		/** Owner livery color — beacon fill. */
		livery?: string;
		/** 'outpost' | 'starbase' while the build lock-in beat plays. */
		locking?: "outpost" | "starbase" | null;
		compact?: boolean;
	} = $props();

	const beaconSize = $derived(compact ? 6 : 8);
	const citadelSize = $derived(compact ? 8 : 11);

	function beaconIndices(count: number): number[] {
		const indices: number[] = [];
		for (let i = 0; i < count; i += 1) indices.push(i);
		return indices;
	}
</script>

{#if holding && (holding.outposts > 0 || holding.starbase)}
	<span class="ownership-marks" style="--livery: {livery}" aria-hidden="true">
		{#if holding.starbase}
			<!-- Starbase citadel: crenellated tower, Starbase gold accent. -->
			<svg
				class="citadel"
				class:locking={locking === "starbase"}
				width={citadelSize}
				height={citadelSize}
				viewBox="0 0 12 12"
				focusable="false"
			>
				<path
					d="M1 12V4h2V2h2v2h2V2h2v2h2v8H7.5V8.5h-3V12Z"
					fill="var(--signal-amber)"
					stroke="rgba(6,10,19,0.6)"
					stroke-width="0.5"
				/>
				<rect x="5" y="9.5" width="2" height="2.5" fill="rgba(6,10,19,0.75)" />
			</svg>
		{:else}
			{#each beaconIndices(holding.outposts) as i (i)}
				<!-- Outpost beacon: lit relay pylon, owner livery. -->
				<svg
					class="beacon"
					class:locking={locking === "outpost" && i === holding.outposts - 1}
					width={beaconSize}
					height={beaconSize + 2}
					viewBox="0 0 8 10"
					focusable="false"
				>
					<path d="M4 0 6.4 4.6H5.2L6 10H2l.8-5.4H1.6Z" fill="var(--livery)" />
					<circle cx="4" cy="1.4" r="1.1" fill="var(--signal-mint)" />
				</svg>
			{/each}
		{/if}
	</span>
{/if}

<style>
	.ownership-marks {
		display: inline-flex;
		align-items: center;
		gap: 1.5px;
		flex: 0 0 auto;
		filter: drop-shadow(0 0 2px rgba(6, 10, 19, 0.8));
	}

	.beacon,
	.citadel {
		display: block;
		flex: 0 0 auto;
	}

	/* Build lock-in (docs/DESIGN-BRIEF.md §5 beat 7): 3D Z-drop settle with a
	   holographic pulse, 450–600ms. Reduced motion collapses to instant. */
	.locking {
		animation: lock-in 540ms cubic-bezier(0.22, 1.28, 0.36, 1) both;
	}

	@keyframes lock-in {
		0% {
			opacity: 0;
			transform: translateY(-7px) rotateX(55deg) scale(1.45);
			filter: drop-shadow(0 0 6px rgba(79, 227, 165, 0.9));
		}
		62% {
			opacity: 1;
			transform: translateY(1px) rotateX(-8deg) scale(0.96);
		}
		100% {
			opacity: 1;
			transform: translateY(0) rotateX(0deg) scale(1);
			filter: drop-shadow(0 0 3px rgba(79, 227, 165, 0.55));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.locking {
			animation: none;
		}
	}
</style>