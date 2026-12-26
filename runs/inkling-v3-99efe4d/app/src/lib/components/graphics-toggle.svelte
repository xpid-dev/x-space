<script lang="ts">
	/**
	 * Graphics Mode toggle — Classic HUD vs Enhanced Visuals.
	 *
	 * A presentation-only switch: it flips the persisted preference and the
	 * kill-switched effective mode. Game state is untouched — the toggle
	 * is safe mid-game, and re-mounting the backdrop is a clean view-layer
	 * event (the canvas loop tears down via $effect cleanup).
	 *
	 * The `pressed` state shows the persisted preference; a `data-active`
	 * attribute mirrors whether Enhanced is actually painting right now
	 * (false under the reduced-motion kill-switch even when enhanced is
	 * the stored preference).
	 */
	import { LayoutGrid, Sparkles } from "@lucide/svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";

	let { compact = false }: { compact?: boolean } = $props();

	const enhanced = $derived(graphicsStore.mode === "enhanced");
	const effectiveEnhanced = $derived(graphicsStore.effectiveMode === "enhanced");
</script>

<button
	type="button"
	class="graphics-toggle"
	class:graphics-toggle--compact={compact}
	data-testid="graphics-toggle"
	data-active={effectiveEnhanced ? "true" : "false"}
	aria-pressed={enhanced}
	aria-label={enhanced ? "Switch to Classic HUD" : "Switch to Enhanced Visuals"}
	title={enhanced ? "Switch to Classic HUD" : "Switch to Enhanced Visuals"}
	onclick={() => graphicsStore.toggle()}
>
	{#if enhanced}
		<Sparkles size={compact ? 14 : 12} strokeWidth={2.2} aria-hidden="true" />
	{:else}
		<LayoutGrid size={compact ? 14 : 12} strokeWidth={2.2} aria-hidden="true" />
	{/if}
	<span class="graphics-toggle-label">{enhanced ? "Enhanced" : "Classic"}</span>
</button>
