<script lang="ts">
	/**
	 * Graphics Mode toggle (M5, docs/6-milestone-graphics.md §1) — Classic HUD vs.
	 * Enhanced Visuals. Mirrors the MuteToggle contract: aria-pressed reflects the
	 * *effective* mode, the preference persists (x-space.graphics.v1), and swapping
	 * mid-game never touches game state. Under `prefers-reduced-motion: reduce` the
	 * toggle shows forced-Classic (data-forced) and stays usable but inert for
	 * Enhanced. Bespoke orbital iconography — no emoji (DESIGN-BRIEF §4).
	 */
	import { graphics } from '$lib/motion/graphics.svelte';

	const enhanced = $derived(graphics.effective === 'enhanced');
	const label = $derived.by(() => {
		if (graphics.forcedClassic) {
			return 'Graphics: Classic HUD (forced by reduced motion) — switch graphics mode';
		}
		return enhanced ? 'Graphics: Enhanced Visuals — switch to Classic HUD' : 'Graphics: Classic HUD — switch to Enhanced Visuals';
	});
</script>

<button
	type="button"
	class="gfx-btn"
	class:enhanced
	data-testid="graphics-toggle"
	aria-pressed={enhanced}
	aria-label={label}
	title={label}
	data-mode={graphics.mode}
	data-effective={graphics.effective}
	data-forced={graphics.forcedClassic ? 'true' : 'false'}
	onclick={() => graphics.toggle()}
>
	<svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
		{#if enhanced}
			<!-- Enhanced: star spark over an orbital ring -->
			<ellipse
				cx="10"
				cy="10"
				rx="8"
				ry="3.4"
				transform="rotate(-18 10 10)"
				stroke="currentColor"
				stroke-width="1.2"
			/>
			<path
				d="M10 4.6l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1 1-2.6z"
				fill="currentColor"
			/>
			<circle cx="16.4" cy="6.2" r="0.9" fill="currentColor" />
		{:else}
			<!-- Classic: crisp HUD frame with corner ticks -->
			<rect x="3.5" y="3.5" width="13" height="13" rx="1.5" stroke="currentColor" stroke-width="1.2" />
			<path
				d="M3.5 7h2.4M3.5 13h2.4M14.1 7h2.4M14.1 13h2.4M7 3.5v2.4M13 3.5v2.4M7 14.1v2.4M13 14.1v2.4"
				stroke="currentColor"
				stroke-width="1.2"
				stroke-linecap="round"
			/>
		{/if}
	</svg>
</button>

<style>
	.gfx-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		flex: none;
		border-radius: calc(var(--radius) - 2px);
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.55);
		color: var(--micro-foreground);
		transition:
			color 120ms ease-out,
			border-color 120ms ease-out,
			opacity 120ms ease-out;
	}

	.gfx-btn:hover {
		border-color: var(--border-strong);
	}

	.gfx-btn.enhanced {
		color: var(--signal-violet);
		border-color: color-mix(in srgb, var(--signal-violet) 45%, var(--border));
	}

	.gfx-btn :global(svg) {
		width: 17px;
		height: 17px;
	}

	/* Touch/small-screen gate: clears the 44x44px minimum like every other
	   Command Deck control (DESIGN-BRIEF §8). */
	@media (pointer: coarse), (max-width: 480px) {
		.gfx-btn {
			width: 44px;
			height: 44px;
		}

		.gfx-btn :global(svg) {
			width: 20px;
			height: 20px;
		}
	}
</style>