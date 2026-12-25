<script lang="ts">
	import { Gauge, Rabbit, Zap } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { AI_SPEED_LABELS, effectiveAiSpeed } from "$lib/stores/aiPrefs";
	import { aiPrefs } from "$lib/stores/aiTurn.svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";

	const reduced = $derived(graphicsStore.reducedMotion);
	const effective = $derived(effectiveAiSpeed(aiPrefs.speed, reduced));
	const effectiveLabel = $derived(AI_SPEED_LABELS[effective]);
	const storedLabel = $derived(AI_SPEED_LABELS[aiPrefs.speed]);
	const nextStored = $derived(aiPrefs.speed === "normal" ? "Fast" : "Normal");
	const visibleLabel = $derived(reduced ? `Instant · ${storedLabel}` : `Speed: ${storedLabel}`);
	const ariaLabel = $derived(
		reduced
			? `AI speed: Instant (reduced motion). Stored ${storedLabel}. Switch to ${nextStored}`
			: `AI speed: ${effectiveLabel}. Switch to ${nextStored}`,
	);
	const title = $derived(
		reduced
			? `Reduced motion active — AI steps instant. Stored speed: ${storedLabel}. Click for ${nextStored}.`
			: `AI Speed: ${effectiveLabel}. Click for ${nextStored}.`,
	);
</script>

<Button
	variant="outline"
	size="sm"
	class="min-h-11 min-w-11 shrink-0 border-white/15 bg-slate-950/60 px-2 text-[0.68rem] text-slate-200 hover:bg-white/10 hover:text-white sm:text-[0.72rem]"
	onclick={() => aiPrefs.toggle()}
	aria-label={ariaLabel}
	aria-pressed={aiPrefs.speed === "fast"}
	title={title}
	data-testid="ai-speed-toggle"
	data-ai-speed={aiPrefs.speed}
	data-effective-ai-speed={effective}
	data-reduced-motion={reduced ? "true" : "false"}
>
	{#if effective === "instant"}
		<Zap class="size-3.5" aria-hidden="true" />
	{:else if aiPrefs.speed === "fast"}
		<Rabbit class="size-3.5" aria-hidden="true" />
	{:else}
		<Gauge class="size-3.5" aria-hidden="true" />
	{/if}
	<span class="whitespace-nowrap">{visibleLabel}</span>
</Button>
