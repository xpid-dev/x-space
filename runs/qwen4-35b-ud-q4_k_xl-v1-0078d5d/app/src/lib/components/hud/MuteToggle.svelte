<script lang="ts">
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import { isMuted, primeAudioFromGesture, toggleMuted } from '$lib/audio/mute.svelte';
	import { cn } from '$lib/utils';

	const muted = $derived(isMuted());
</script>

<button
	type="button"
	class={cn(
		'flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors',
		'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
		muted
			? 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
			: 'border-ring/50 bg-primary/10 text-foreground hover:bg-primary/20'
	)}
	onclick={() => {
		primeAudioFromGesture();
		toggleMuted();
	}}
	aria-pressed={!muted}
	aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
	data-testid="mute-toggle"
	data-muted={muted ? 'true' : 'false'}
	title={muted ? 'Sound effects muted' : 'Sound effects on'}
>
	{#if muted}
		<VolumeX class="size-3.5" />
	{:else}
		<Volume2 class="size-3.5" />
	{/if}
	<span class="hidden sm:inline">{muted ? 'Muted' : 'Sound'}</span>
</button>