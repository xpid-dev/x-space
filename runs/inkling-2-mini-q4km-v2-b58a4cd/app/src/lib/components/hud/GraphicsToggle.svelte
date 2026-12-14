<script lang="ts">
	/**
	 * GraphicsToggle — Classic HUD vs Enhanced Visuals.
	 *
	 * Persisted to localStorage (see stores/graphics.svelte.ts) and switchable
	 * mid-game — it only ever toggles canvas/animation layers, never game state.
	 * Disabled when the user has asked for reduced motion: enhanced effects
	 * are heavy by definition, so Classic HUD stays on and the choice is
	 * visibly locked with a tooltip explaining why.
	 */
	import { Monitor, Sparkles } from "@lucide/svelte";
	import { MediaQuery } from "svelte/reactivity";
	import { graphics } from "$lib/stores/graphics.svelte";

	const reduced = new MediaQuery("(prefers-reduced-motion: reduce)");

	/** What the player actually sees: enhanced only when motion is allowed. */
	const effective = $derived(graphics.enhanced && !reduced.current);
	/**
	 * Reduced motion fully locks the toggle: Enhanced Visuals can only be
	 * selected when the OS allows motion, so the user cannot force it on.
	 */
	const disabled = $derived(reduced.current);

	function toggle() {
		if (disabled) return;
		graphics.toggle();
	}
</script>

<button
	type="button"
	class="graphics-toggle"
	class:graphics-toggle-on={effective}
	onclick={toggle}
	disabled={disabled}
	aria-pressed={effective}
	aria-label={effective ? "Switch to Classic HUD" : "Switch to Enhanced Visuals"}
	title={disabled
		? "Reduced motion is on — Enhanced Visuals disabled"
		: effective
			? "Switch to Classic HUD"
			: "Switch to Enhanced Visuals"}
	data-testid="graphics-toggle"
>
	{#if effective}
		<Sparkles class="size-4" aria-hidden="true" />
	{:else}
		<Monitor class="size-4" aria-hidden="true" />
	{/if}
	<span class="graphics-text">{effective ? "Enhanced" : "Classic"}</span>
</button>

<style>
	.graphics-toggle {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 38px;
		padding: 0 12px;
		border-radius: 10px;
		border: 1px solid rgba(125, 211, 252, 0.28);
		background: rgba(13, 20, 36, 0.6);
		color: #c9d7ec;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		cursor: pointer;
		transition: background 180ms ease, border-color 180ms ease, color 180ms ease, transform 180ms ease, box-shadow 180ms ease;
	}
	.graphics-toggle:hover:not(:disabled) {
		background: rgba(34, 211, 238, 0.12);
		border-color: rgba(125, 211, 252, 0.55);
		transform: translateY(-1px);
	}
	.graphics-toggle:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.graphics-toggle-on {
		color: #a5f3fc;
		border-color: rgba(167, 139, 250, 0.55);
		background: rgba(124, 58, 237, 0.14);
		box-shadow: 0 0 14px rgba(167, 139, 250, 0.28), inset 0 0 10px rgba(167, 139, 250, 0.12);
	}
	.graphics-toggle:disabled {
		cursor: not-allowed;
		color: #8f9cb5;
		border-color: oklch(0.3 0.04 258);
		background: rgba(13, 20, 36, 0.45);
		opacity: 0.75;
	}
	.graphics-text {
		@media (max-width: 560px) {
			display: none;
		}
	}
</style>
