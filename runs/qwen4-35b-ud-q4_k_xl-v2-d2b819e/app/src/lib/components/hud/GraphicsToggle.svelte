<script lang="ts">
	import { Feather, Sparkles } from '@lucide/svelte';
	import { graphics } from '$lib/stores/graphics.svelte';

	/**
	 * Persistent Graphics Mode toggle (Milestone 5): `Classic HUD` vs.
	 * `Enhanced Visuals`. The preference lives in localStorage via the
	 * graphics store and switches layers mid-game without touching the match.
	 *
	 * `prefers-reduced-motion` forces Classic and disables the control — the
	 * label explains why, so the enforcement is never a mystery.
	 */
	const enhanced = $derived(graphics.effective === 'enhanced');
	const locked = $derived(graphics.reducedMotion);

	function toggle(): void {
		if (!locked) graphics.toggle();
	}
</script>

<button
	type="button"
	class="gfx-toggle"
	class:gfx-toggle--on={enhanced}
	aria-pressed={enhanced}
	aria-label={locked
		? 'Classic HUD enforced — reduced motion is on'
		: enhanced
			? 'Enhanced visuals on — switch to Classic HUD'
			: 'Classic HUD on — switch to Enhanced visuals'}
	title={locked
		? 'Reduced motion is on — Classic HUD is enforced'
		: enhanced
			? 'Enhanced visuals: animated starfield, flight trails & event effects — click for Classic HUD'
			: 'Classic HUD: crisp CSS board, baseline motion — click for Enhanced visuals'}
	data-action="graphics"
	disabled={locked}
	onclick={toggle}
>
	{#if enhanced}
		<Sparkles size={14} aria-hidden="true" />
	{:else}
		<Feather size={14} aria-hidden="true" />
	{/if}
	<span class="gfx-toggle__label">{enhanced ? 'Enhanced' : 'Classic'}</span>
</button>

<style>
	.gfx-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.35rem 0.7rem;
		border: 1px solid oklch(0.38 0.05 262);
		border-radius: 999px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: oklch(0.82 0.06 220);
		background: oklch(0.17 0.03 262 / 0.7);
		cursor: pointer;
		transition:
			color 0.15s ease,
			border-color 0.15s ease,
			box-shadow 0.15s ease;
	}

	.gfx-toggle:hover:not(:disabled) {
		color: oklch(0.93 0.01 240);
		border-color: oklch(0.55 0.1 240);
		box-shadow: 0 0 14px -5px oklch(0.6 0.15 220 / 0.7);
	}

	.gfx-toggle--on {
		color: oklch(0.88 0.1 300);
		border-color: oklch(0.55 0.14 300 / 0.75);
		box-shadow: 0 0 14px -5px oklch(0.65 0.18 300 / 0.8);
	}

	.gfx-toggle--on:hover:not(:disabled) {
		border-color: oklch(0.68 0.16 300);
		box-shadow: 0 0 18px -5px oklch(0.7 0.2 300 / 0.9);
	}

	.gfx-toggle:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.gfx-toggle__label {
		display: none;
	}

	@media (min-width: 640px) {
		.gfx-toggle__label {
			display: inline;
		}
	}
</style>