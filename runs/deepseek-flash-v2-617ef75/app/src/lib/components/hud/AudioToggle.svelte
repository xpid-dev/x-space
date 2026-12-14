<script lang="ts">
	import { Volume2, VolumeX } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { audioStore } from "$lib/stores/audioStore.svelte";
</script>

<Button
	type="button"
	variant="outline"
	size="sm"
	class={`audio-toggle${audioStore.muted ? " audio-toggle--muted" : ""}`}
	data-testid="mute-toggle"
	data-muted={audioStore.muted ? "true" : "false"}
	aria-pressed={audioStore.muted}
	aria-label={audioStore.muted ? "Unmute sound effects" : "Mute sound effects"}
	title={audioStore.muted ? "Sound effects muted — click to unmute" : "Sound effects on — click to mute"}
	onclick={() => audioStore.toggle()}
>
	{#if audioStore.muted}
		<VolumeX size={13} />
	{:else}
		<Volume2 size={13} />
	{/if}
	<span class="audio-toggle__label">{audioStore.muted ? "UNMUTE" : "MUTE"}</span>
</Button>

<style>
	:global(.audio-toggle) {
		height: 1.65rem;
		gap: 0.28rem;
		padding-inline: 0.5rem;
		border-color: rgba(148, 163, 184, 0.22);
		background: rgba(8, 15, 30, 0.55);
		font-family: var(--font-mono);
		font-size: 0.54rem;
		font-weight: 800;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
		transition:
			border-color 160ms ease,
			background 160ms ease,
			color 160ms ease,
			box-shadow 160ms ease;
	}

	:global(.audio-toggle:hover) {
		border-color: rgba(34, 211, 238, 0.45);
		background: rgba(34, 211, 238, 0.1);
		color: var(--foreground);
	}

	:global(.audio-toggle:focus-visible) {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	:global(.audio-toggle--muted) {
		border-color: rgba(251, 113, 133, 0.36);
		background: rgba(251, 113, 133, 0.08);
		color: #fda4af;
	}

	:global(.audio-toggle--muted:hover) {
		border-color: rgba(251, 113, 133, 0.55);
		background: rgba(251, 113, 133, 0.14);
		color: #ffe4e6;
	}

	.audio-toggle__label {
		line-height: 1;
	}

	@media (max-width: 560px) {
		.audio-toggle__label {
			display: none;
		}
		:global(.audio-toggle) {
			padding-inline: 0.45rem;
		}
	}
</style>
