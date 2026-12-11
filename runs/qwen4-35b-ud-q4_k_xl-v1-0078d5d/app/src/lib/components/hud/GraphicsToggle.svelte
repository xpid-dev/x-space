<script lang="ts">
	import MonitorPlay from '@lucide/svelte/icons/monitor-play';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { graphicsMode, reducedMotionPreference, toggleGraphicsMode } from '$lib/stores/graphics.svelte';
	import { cn } from '$lib/utils';

	const mode = $derived(graphicsMode());
	const enhanced = $derived(mode === 'enhanced');
	const reduced = $derived(reducedMotionPreference());
</script>

<button
	type="button"
	class={cn(
		'flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors',
		'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
		enhanced
			? 'border-ring/50 bg-primary/10 text-foreground hover:bg-primary/20'
			: 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
	)}
	onclick={toggleGraphicsMode}
	aria-pressed={enhanced}
	aria-label={enhanced
		? 'Graphics mode: Enhanced Visuals. Switch to Classic HUD'
		: 'Graphics mode: Classic HUD. Switch to Enhanced Visuals'}
	data-testid="graphics-toggle"
	data-mode={mode}
	title={reduced && enhanced
		? 'Enhanced Visuals selected — animations stay off while your system prefers reduced motion'
		: enhanced
			? 'Enhanced Visuals: animated starfield, ship stepping & warp effects'
			: 'Classic HUD: crisp static board, no animated backdrop'}
>
	{#if enhanced}
		<Sparkles class="size-3.5" />
	{:else}
		<MonitorPlay class="size-3.5" />
	{/if}
	<span class="hidden sm:inline">{enhanced ? 'Enhanced' : 'Classic'}</span>
</button>