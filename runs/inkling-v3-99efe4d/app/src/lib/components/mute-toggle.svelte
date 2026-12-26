<script lang="ts">
	import { Volume2, VolumeX } from "@lucide/svelte";
	import { audioStore } from "$lib/stores/audio.svelte";

	let { compact = false }: { compact?: boolean } = $props();
</script>

<button
	type="button"
	class="mute-toggle"
	class:mute-toggle--compact={compact}
	data-testid="mute-toggle"
	aria-pressed={audioStore.muted}
	aria-label={audioStore.muted ? "Unmute sound" : "Mute sound"}
	title={audioStore.muted ? "Unmute sound" : "Mute sound"}
	onclick={() => audioStore.toggleMuted()}
>
	{#if audioStore.muted}
		<VolumeX size={compact ? 14 : 13} strokeWidth={2.4} aria-hidden="true" />
	{:else}
		<Volume2 size={compact ? 14 : 13} strokeWidth={2.4} aria-hidden="true" />
	{/if}
	<span class="mute-toggle-label">{audioStore.muted ? "Muted" : "Sound"}</span>
</button>
