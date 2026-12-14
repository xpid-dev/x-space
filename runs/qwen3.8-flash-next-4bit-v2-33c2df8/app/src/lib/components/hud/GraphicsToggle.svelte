<script lang="ts">
	import { Gauge, Sparkles } from '@lucide/svelte';
	import { graphics } from '$lib/stores/graphics.svelte';

	/**
	 * The persistent Graphics Mode toggle (docs/6-milestone-graphics.md §1).
	 * Mounted on the Setup (Display fieldset) and Board headers; every
	 * instance reads the shared graphics store, so flipping either instance
	 * re-tiers BOTH — mid-game, with the match state untouched. `aria-pressed`
	 * (pressed = Enhanced Visuals rendering) keeps assistive tech honest. The
	 * label mirrors the RAW choice; while `prefers-reduced-motion` is on the
	 * hint names the reason Enhanced cannot switch the heavy layer on.
	 */
	let { compact = false }: { compact?: boolean } = $props();

	function toggle(): void {
		graphics.setMode(graphics.mode === 'classic' ? 'enhanced' : 'classic');
	}
</script>

<button
	type="button"
	class="gfx-toggle"
	class:compact
	class:is-enhanced={graphics.enhanced}
	data-testid="graphics-toggle"
	data-gfx-choice={graphics.mode}
	aria-pressed={graphics.enhanced}
	title={graphics.reducedMotion
		? 'Graphics mode: reduced motion is ON in your system settings, so animation stays off'
		: graphics.enhanced
			? 'Graphics: Enhanced Visuals — click for the flat Classic HUD'
			: 'Graphics: Classic HUD — click for Enhanced Visuals'}
	onclick={toggle}
>
	{#if graphics.enhanced}
		<Sparkles class="size-3.5" aria-hidden="true" />
	{:else}
		<Gauge class="size-3.5" aria-hidden="true" />
	{/if}
	<span data-testid={graphics.enhanced ? 'graphics-enhanced' : 'graphics-classic'}>
		{#if graphics.enhanced}
			Enhanced Visuals
		{:else}
			Classic HUD
		{/if}
		{#if graphics.reducedMotion}
			<em>· motion off</em>
		{/if}
	</span>
</button>

<style>
	.gfx-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.24rem 0.55rem;
		border-radius: 0.45rem;
		border: 1px solid color-mix(in oklab, var(--ring) 45%, transparent);
		background: color-mix(in oklab, var(--secondary) 45%, transparent);
		color: var(--muted-foreground);
		font-family: var(--font-data);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			border-color 140ms linear,
			color 140ms linear,
			box-shadow 140ms linear;
	}
	.gfx-toggle:hover {
		border-color: color-mix(in oklab, var(--primary) 55%, transparent);
		color: white;
	}
	/* Enhanced Visuals glows in the teal accent (the accent family keeps
	   its meaning across the board: primary = "the enhanced layer is live"). */
	.gfx-toggle.is-enhanced {
		border-color: color-mix(in oklab, var(--primary) 60%, transparent);
		color: color-mix(in oklab, var(--primary) 70%, white);
		box-shadow:
			inset 0 0 8px color-mix(in oklab, var(--primary) 18%, transparent),
			0 0 10px color-mix(in oklab, var(--primary) 22%, transparent);
	}
	.gfx-toggle em {
		font-style: normal;
		opacity: 0.65;
		text-transform: none;
		letter-spacing: 0.06em;
	}
	.gfx-toggle.compact {
		padding: 0.18rem 0.42rem;
		font-size: 0.58rem;
	}
</style>
