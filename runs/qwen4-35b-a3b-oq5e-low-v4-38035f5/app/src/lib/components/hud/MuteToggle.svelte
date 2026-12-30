<script lang="ts">
	/**
	 * Mute / Unmute toggle (M4, docs/5-milestone-polish.md §3). Persistent preference
	 * (x-space.muted.v1) pushed into the Web Audio synth; while muted no cue fires and
	 * no AudioContext is ever constructed. Bespoke stroke-consistent speaker icon —
	 * sound waves when audible, slash when muted (no emoji, DESIGN-BRIEF §4).
	 */
	import { game } from '$lib/stores/game.svelte';
</script>

<button
	type="button"
	class="mute-btn"
	class:muted={game.muted}
	aria-pressed={game.muted}
	aria-label={game.muted ? 'Unmute audio' : 'Mute audio'}
	data-testid="mute-toggle"
	data-muted={game.muted ? 'true' : 'false'}
	onclick={() => game.toggleMuted()}
>
	<svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
		<path
			d="M3 8v4h3l4 3.5V4.5L6 8H3z"
			stroke="currentColor"
			stroke-width="1.4"
			stroke-linejoin="round"
		/>
		{#if game.muted}
			<path d="M13 8l4 4M17 8l-4 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
		{:else}
			<path
				d="M12.5 7.5a3.5 3.5 0 010 5M14.8 5.5a6.5 6.5 0 010 9"
				stroke="currentColor"
				stroke-width="1.4"
				stroke-linecap="round"
			/>
		{/if}
	</svg>
</button>

<style>
	.mute-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		flex: none;
		border-radius: calc(var(--radius) - 2px);
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.55);
		color: var(--signal-ion);
		transition:
			color 120ms ease-out,
			border-color 120ms ease-out,
			opacity 120ms ease-out;
	}

	.mute-btn:hover {
		border-color: var(--border-strong);
	}

	.mute-btn.muted {
		color: var(--micro-foreground);
		opacity: 0.75;
	}

	.mute-btn :global(svg) {
		width: 17px;
		height: 17px;
	}

	/* Touch/small-screen gate: the toggle clears the 44x44px minimum like every
	   other Command Deck control (DESIGN-BRIEF §8). */
	@media (pointer: coarse), (max-width: 480px) {
		.mute-btn {
			width: 44px;
			height: 44px;
		}

		.mute-btn :global(svg) {
			width: 20px;
			height: 20px;
		}
	}
</style>