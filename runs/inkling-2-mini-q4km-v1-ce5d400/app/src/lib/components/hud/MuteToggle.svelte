<script lang="ts">
	import { isMuted, toggleMute, playClick } from '$lib/audio/sfx';
	import { Volume2, VolumeX } from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let muted = $state(isMuted());

	function toggle(): void {
		const next = toggleMute();
		muted = next;
		// Confirmation click only while unmuting (the mute click itself is silent).
		if (!next) playClick();
	}
</script>

<button
	type="button"
	class={cn(
		'flex size-9 items-center justify-center rounded-lg border transition-colors',
		muted
			? 'border-border/60 bg-secondary/50 text-muted-foreground hover:bg-accent hover:text-foreground'
			: 'border-primary/50 bg-primary/15 text-primary hover:bg-primary/25',
	)}
	onclick={toggle}
	aria-pressed={muted}
	aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
	data-testid="mute-toggle"
	title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
>
	{#if muted}
		<VolumeX class="size-4" aria-hidden="true" />
	{:else}
		<Volume2 class="size-4" aria-hidden="true" />
	{/if}
</button>
