<script lang="ts">
	/**
	 * AI Pilot pacing toggle (M6, docs/7-milestone-ai-opponents.md §3) — Normal keeps
	 * 450–750ms readable beats between autonomous commands; Fast compresses them to
	 * ~0.4×. The preference persists (x-space.ai-speed.v1) and takes effect from the
	 * next beat of any executing AI turn. Mirrors the MuteToggle/GraphicsToggle
	 * contract: one button, one testid, aria-pressed reflects the live mode.
	 * Bespoke speedometer iconography — no emoji (DESIGN-BRIEF §4).
	 */
	import { game } from '$lib/stores/game.svelte';

	const fast = $derived(game.ai.speed === 'fast');
	const label = $derived(
		fast
			? 'AI Pilot speed: Fast — switch to Normal pacing'
			: 'AI Pilot speed: Normal — switch to Fast pacing',
	);
</script>

<button
	type="button"
	class="ai-speed-btn"
	class:fast
	aria-pressed={fast}
	aria-label={label}
	title={label}
	data-testid="ai-speed-toggle"
	data-speed={game.ai.speed}
	onclick={() => game.ai.toggleSpeed()}
>
	<svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
		<!-- Speedometer arc + needle; the needle swings fast-mode right. -->
		<path
			d="M3.5 13.5a6.5 6.5 0 1 1 13 0"
			stroke="currentColor"
			stroke-width="1.4"
			stroke-linecap="round"
		/>
		<path
			d="M10 13.5L{fast ? '13.4 10.2' : '7.2 9.2'}"
			stroke="currentColor"
			stroke-width="1.4"
			stroke-linecap="round"
		/>
		<circle cx="10" cy="13.5" r="1.1" fill="currentColor" />
		<path
			d="M4.8 16.8h10.4"
			stroke="currentColor"
			stroke-width="1.2"
			stroke-linecap="round"
			opacity="0.55"
		/>
	</svg>
	<!-- QA-6: the live mode reads at a glance on roomy decks (fine pointers);
	     the phone void keeps the compact icon to preserve the 3-control header. -->
	<span class="speed-mode" aria-hidden="true">{fast ? 'FAST' : 'NORMAL'}</span>
</button>

<style>
	.ai-speed-btn {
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

	.ai-speed-btn:hover {
		border-color: var(--border-strong);
	}

	.ai-speed-btn.fast {
		color: var(--signal-amber, #ffb84d);
	}

	.speed-mode {
		display: none;
	}

	/* Roomy decks: widen the control so the mode label sits beside the gauge. */
	@media (pointer: fine) and (min-width: 481px) {
		.ai-speed-btn {
			width: auto;
			gap: 5px;
			padding-inline: 7px;
		}

		.speed-mode {
			display: inline;
			font-family: var(--font-mono);
			font-size: 8px;
			letter-spacing: 0.12em;
			color: var(--micro-foreground);
		}

		.ai-speed-btn.fast .speed-mode {
			color: var(--signal-amber, #ffb84d);
		}
	}

	.ai-speed-btn :global(svg) {
		width: 17px;
		height: 17px;
	}

	/* Touch/small-screen gate: the toggle clears the 44x44px minimum like every
	   other Command Deck control (DESIGN-BRIEF §8). */
	@media (pointer: coarse), (max-width: 480px) {
		.ai-speed-btn {
			width: 44px;
			height: 44px;
		}

		.ai-speed-btn :global(svg) {
			width: 20px;
			height: 20px;
		}
	}
</style>