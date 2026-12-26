<script lang="ts">
	/**
	 * AI Speed toggle — the persisted pacing preference for AI Pilot seats.
	 *
	 * Presentation-only: the controller reads `aiSpeedStore.stepDelay` on every
	 * tick (normal vs fast, instant under reduced motion). Safe to flip
	 * mid-match — the next tick picks it up.
	 */
	import { Gauge, FastForward } from "@lucide/svelte";
	import { aiSpeedStore } from "$lib/stores/ai-speed.svelte";

	const fast = $derived(aiSpeedStore.speed === "fast");
</script>

<button
	type="button"
	class="ai-speed-toggle"
	data-testid="ai-speed-toggle"
	data-active={fast ? "true" : "false"}
	aria-pressed={fast}
	aria-label={fast ? "AI speed fast — switch to normal pace" : "AI speed normal — switch to fast pace"}
	title={fast ? "AI speed: fast — switch to normal" : "AI speed: normal — switch to fast"}
	onclick={() => aiSpeedStore.toggle()}
>
	{#if fast}
		<FastForward size={14} strokeWidth={2.2} aria-hidden="true" />
	{:else}
		<Gauge size={14} strokeWidth={2.2} aria-hidden="true" />
	{/if}
	<span class="ai-speed-toggle-label">{fast ? "Fast" : "Normal"}</span>
</button>
