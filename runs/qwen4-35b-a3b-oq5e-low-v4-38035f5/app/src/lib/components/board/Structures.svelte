<script lang="ts">
	/**
	 * Outpost beacons (1–3) and the Starbase citadel (tier 4) painted directly on an owned
	 * sector plate (docs/3-milestone-economy.md §3). Bespoke stroke-consistent SVG — no
	 * emoji (DESIGN-BRIEF §4). Newly built tiers drop in with a 3D Z-elevation lock-in and
	 * a holographic ring pulse (DESIGN-BRIEF §5 beat 7, 450–600ms); the animation is
	 * mount-triggered, so each construction beat replays exactly once.
	 */
	let {
		outposts,
		livery,
	}: {
		/** 0–3 Outposts; 4 = Starbase citadel. */
		outposts: number;
		livery: string;
	} = $props();
</script>

{#if outposts > 0}
	<div
		class="structures"
		style:--livery={livery}
		data-structures={outposts}
		aria-hidden="true"
		title={outposts === 4 ? 'Starbase online' : `${String(outposts)} Outpost${outposts === 1 ? '' : 's'} garrisoned`}
	>
		{#if outposts === 4}
			<svg class="citadel" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
				<path d="M12 2.4 20.2 7.1v9.8L12 21.6 3.8 16.9V7.1L12 2.4Z" />
				<circle cx="12" cy="12" r="4.6" />
				<path d="M12 7.4v-5M12 21.6v-5M7.9 9.7 3.8 7.1M16.1 14.3l4.1 2.6" opacity="0.7" />
				<circle class="core" cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
			</svg>
		{:else}
			{#each Array.from({ length: outposts }, (_, i) => i) as i (i)}
				<svg class="beacon" style:--i={i} viewBox="0 0 12 17" fill="none" stroke="currentColor" stroke-width="1.4">
					<path d="M6 9.6V5.2" />
					<circle class="lamp" cx="6" cy="3.1" r="1.8" fill="currentColor" stroke="none" />
					<path d="M2.1 15.2 4.1 9.6h3.8l2 5.6H2.1Z" />
					<path d="M0.8 16.2h10.4" opacity="0.75" />
				</svg>
			{/each}
		{/if}
	</div>
{/if}

<style>
	.structures {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		gap: 2px;
		flex: none;
		min-height: 0;
		color: var(--livery);
		filter: drop-shadow(0 0 3px color-mix(in srgb, var(--livery) 65%, transparent));
	}

	.beacon {
		width: clamp(7px, 9cqw, 12px);
		height: clamp(10px, 13cqw, 17px);
		flex: none;
		animation: lock-in 480ms cubic-bezier(0.2, 1.4, 0.4, 1) both;
		animation-delay: calc(var(--i, 0) * 90ms);
	}

	.citadel {
		width: clamp(12px, 16cqw, 20px);
		height: clamp(12px, 16cqw, 20px);
		flex: none;
		animation: lock-in 560ms cubic-bezier(0.2, 1.4, 0.4, 1) both;
	}

	.citadel .core {
		animation: core-pulse 2.4s ease-in-out infinite;
	}

	/* Z-elevation drop + holographic ring pulse on lock-in (DESIGN-BRIEF §5 beat 7). */
	@keyframes lock-in {
		0% {
			opacity: 0;
			transform: translateY(-9px) scale(1.6);
			filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.5));
		}
		55% {
			opacity: 1;
			transform: translateY(1px) scale(0.92);
		}
		75% {
			filter: drop-shadow(0 0 7px currentColor);
		}
		100% {
			opacity: 1;
			transform: translateY(0) scale(1);
			filter: none;
		}
	}

	@keyframes core-pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.45;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.beacon,
		.citadel,
		.citadel .core {
			animation: none;
		}
	}
</style>