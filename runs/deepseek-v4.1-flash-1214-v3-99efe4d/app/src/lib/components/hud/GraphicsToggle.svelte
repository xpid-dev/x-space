<script lang="ts">
	import { Monitor, Sparkles } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { graphicsStore } from "$lib/stores/graphics.svelte";

	let { showLabel = "responsive" }: { showLabel?: "responsive" | "always" } = $props();

	const enhanced = $derived(graphicsStore.enhanced);
	const label = $derived(enhanced ? "Enhanced Visuals" : "Classic HUD");
	const otherMode = $derived(enhanced ? "Classic HUD" : "Enhanced Visuals");
	const ariaLabel = $derived(`Graphics mode: ${label}. Switch to ${otherMode}`);
	const title = $derived(
		graphicsStore.canEnhance
			? `Graphics mode: ${label} — switch to ${otherMode}`
			: graphicsStore.reducedMotion
				? "Enhanced visuals disabled by reduced motion"
				: "Enhanced visuals unavailable on this device",
	);
</script>

<Button
	variant="outline"
	size="sm"
	class="min-h-12 min-w-11 border-white/15 bg-slate-950/60 px-2.5 text-xs text-slate-200 hover:bg-white/10 hover:text-white sm:px-3 {enhanced
		? 'border-sky-400/50 text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.24)]'
		: ''}"
	onclick={() => graphicsStore.toggle()}
	aria-label={ariaLabel}
	aria-pressed={enhanced}
	disabled={!graphicsStore.canEnhance}
	title={title}
	data-testid="graphics-toggle"
	data-graphics-mode={graphicsStore.effectiveMode}
>
	{#if enhanced}
		<Sparkles class="size-3.5" />
	{:else}
		<Monitor class="size-3.5" />
	{/if}
	<span class="whitespace-nowrap {showLabel === 'always' ? '' : 'hidden md:inline'}">{label}</span>
</Button>
