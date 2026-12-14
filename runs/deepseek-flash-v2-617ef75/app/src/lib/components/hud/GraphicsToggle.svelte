<script lang="ts">
	import { Monitor, Sparkles } from "@lucide/svelte";
	import { graphicsStore } from "$lib/stores/graphicsStore.svelte";

	const mode = $derived(graphicsStore.effectiveMode);
	const locked = $derived(graphicsStore.reducedMotion);
</script>

<div
	class="graphics-toggle"
	class:graphics-toggle--locked={locked}
	role="group"
	aria-label="Graphics mode"
	data-testid="graphics-toggle"
	data-mode={mode}
	data-reduced-motion={locked ? "true" : "false"}
	data-recommended={graphicsStore.recommended}
>
	<button
		type="button"
		class="graphics-option"
		class:graphics-option--active={mode === "classic"}
		aria-pressed={mode === "classic"}
		aria-label="Classic HUD graphics mode"
		title="Classic HUD — crisp CSS board with baseline movement"
		data-testid="graphics-mode-classic"
		onclick={() => graphicsStore.setMode("classic")}
	>
		<Monitor size={12} />
		<span class="graphics-option__label">CLASSIC</span>
	</button>
	<button
		type="button"
		class="graphics-option"
		class:graphics-option--active={mode === "enhanced"}
		aria-pressed={mode === "enhanced"}
		aria-label="Enhanced Visuals graphics mode"
		title={locked
			? "Reduced motion is enabled — Classic HUD stays active"
			: "Enhanced Visuals — animated starfield, motion trails and special effects"}
		disabled={locked}
		data-testid="graphics-mode-enhanced"
		onclick={() => graphicsStore.setMode("enhanced")}
	>
		<Sparkles size={12} />
		<span class="graphics-option__label">ENHANCED</span>
	</button>
</div>

<style>
	.graphics-toggle {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px;
		height: 1.65rem;
		border-radius: 0.55rem;
		border: 1px solid rgba(148, 163, 184, 0.22);
		background: rgba(8, 15, 30, 0.55);
		transition:
			border-color 160ms ease,
			background 160ms ease;
	}

	.graphics-option {
		display: inline-flex;
		align-items: center;
		gap: 0.24rem;
		height: 100%;
		padding-inline: 0.42rem;
		border: 1px solid transparent;
		border-radius: 0.38rem;
		background: transparent;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		line-height: 1;
		cursor: pointer;
		transition:
			color 160ms ease,
			background 180ms ease,
			border-color 180ms ease,
			box-shadow 180ms ease;
	}

	.graphics-option:hover:not(:disabled):not(.graphics-option--active) {
		color: var(--foreground);
		background: rgba(148, 163, 184, 0.1);
	}

	.graphics-option:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.graphics-option:disabled {
		cursor: not-allowed;
		opacity: 0.42;
	}

	.graphics-option--active {
		color: #041018;
		background: linear-gradient(120deg, #67e8f9, #a5b4fc);
		border-color: rgba(165, 243, 252, 0.65);
		box-shadow:
			0 0 14px -5px rgba(34, 211, 238, 0.9),
			inset 0 1px 0 rgba(255, 255, 255, 0.45);
	}

	.graphics-option--active:disabled {
		opacity: 0.85;
		color: #041018;
		background: linear-gradient(120deg, #94a3b8, #cbd5e1);
		border-color: rgba(203, 213, 225, 0.4);
		box-shadow: none;
	}

	.graphics-toggle--locked {
		border-color: rgba(251, 191, 36, 0.28);
	}

	.graphics-option__label {
		line-height: 1;
	}

	@media (max-width: 640px) {
		.graphics-option__label {
			display: none;
		}
		.graphics-option {
			padding-inline: 0.46rem;
		}
	}
</style>
