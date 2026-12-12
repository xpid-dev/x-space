<script lang="ts">
	import { Monitor, Sparkles } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { graphicsSession } from "$lib/stores/graphics.svelte";

	let { testIdPrefix = "graphics" }: { testIdPrefix?: string } = $props();

	let mode = $derived(graphicsSession.mode);
	let canEnhance = $derived(graphicsSession.canEnhance);
	let reducedMotion = $derived(graphicsSession.reducedMotion);
</script>

<div
	class="graphics-toggle"
	role="group"
	aria-label="Graphics mode"
	data-testid={`${testIdPrefix}-toggle`}
	data-mode={mode}
	data-reduced-motion={reducedMotion ? "true" : "false"}
	data-capable={canEnhance ? "true" : "false"}
	title={graphicsSession.status}
>
	<Button
		variant={mode === "classic" ? "secondary" : "ghost"}
		size="sm"
		class="graphics-option"
		aria-pressed={mode === "classic"}
		onclick={() => graphicsSession.setMode("classic")}
		data-testid={`${testIdPrefix}-mode-classic`}
	>
		<Monitor size={13} strokeWidth={2} aria-hidden="true" />
		<span>Classic</span>
	</Button>
	<Button
		variant={mode === "enhanced" ? "secondary" : "ghost"}
		size="sm"
		class="graphics-option"
		aria-pressed={mode === "enhanced"}
		disabled={!canEnhance}
		title={canEnhance ? "Enable animated backdrop, ship steps, and event effects." : graphicsSession.status}
		onclick={() => graphicsSession.setMode("enhanced")}
		data-testid={`${testIdPrefix}-mode-enhanced`}
	>
		<Sparkles size={13} strokeWidth={2} aria-hidden="true" />
		<span>Enhanced</span>
	</Button>
	{#if reducedMotion}
		<span class="graphics-note" data-testid={`${testIdPrefix}-reduced-note`}>Reduced motion</span>
	{/if}
</div>

<style>
	.graphics-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.12rem;
		padding: 0.12rem;
		border: 1px solid rgb(148 163 184 / 0.18);
		border-radius: 0.5rem;
		background: rgb(2 6 23 / 0.5);
	}

	:global(.graphics-option) {
		height: 1.5rem;
		gap: 0.24rem;
		padding: 0 0.42rem;
		color: #7c8ba1;
		font-size: clamp(0.46rem, 0.58vw, 0.6rem);
		font-weight: 600;
		letter-spacing: 0.02em;
	}

	:global(.graphics-option[aria-pressed='true']) {
		border: 1px solid rgb(56 189 248 / 0.32);
		background: rgb(8 47 73 / 0.58);
		color: #bae6fd;
	}

	:global(.graphics-option:disabled) {
		opacity: 0.42;
	}

	.graphics-note {
		padding: 0 0.32rem;
		color: #fbbf24;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.46rem;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		white-space: nowrap;
	}

	@media (max-width: 860px) {
		:global(.graphics-option span) {
			display: none;
		}

		.graphics-note {
			display: none;
		}
	}
</style>
