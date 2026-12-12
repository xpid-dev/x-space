<script lang="ts">
	import { Sparkles, Grid3x3 } from '@lucide/svelte';
	import { graphicsStore } from '$lib/stores/graphics.svelte';
	import { cn } from '$lib/utils';

	/**
	 * Classic HUD ↔ Enhanced Visuals toggle.
	 *
	 * Persisted in localStorage and applied instantly — toggling never touches
	 * game state, so the player can switch modes mid-game without resetting.
	 */
	const enhanced = $derived(graphicsStore.mode === 'enhanced');
</script>

<div
	class="flex overflow-hidden rounded-lg border border-border"
	role="group"
	aria-label="Graphics mode"
	data-testid="graphics-mode-toggle"
	title="Toggle Graphics Mode — Classic HUD or Enhanced Visuals"
>
	<button
		type="button"
		class={cn(
			'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold transition-colors',
			!enhanced
				? 'bg-primary text-primary-foreground'
				: 'bg-secondary text-secondary-foreground hover:bg-accent',
		)}
		onclick={() => graphicsStore.set('classic')}
		aria-pressed={!enhanced}
		data-testid="graphics-classic-button"
		title="Classic HUD — crisp CSS grid, no heavy animations"
	>
		<Grid3x3 class="size-3.5" aria-hidden="true" />
		<span class="hidden md:inline">Classic</span>
	</button>
	<button
		type="button"
		class={cn(
			'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold transition-colors',
			enhanced
				? 'bg-primary text-primary-foreground'
				: 'bg-secondary text-secondary-foreground hover:bg-accent',
		)}
		onclick={() => graphicsStore.set('enhanced')}
		aria-pressed={enhanced}
		data-testid="graphics-enhanced-button"
		title="Enhanced Visuals — animated backdrop and ship effects"
	>
		<Sparkles class="size-3.5" aria-hidden="true" />
		<span class="hidden md:inline">Enhanced</span>
	</button>
</div>
