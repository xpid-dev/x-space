<script lang="ts">
	import { Volume2, VolumeX } from '@lucide/svelte';
	import { isMuted, toggleMuted } from '$lib/audio/sfx';

	let muted = $state(isMuted());

	function toggle() {
		muted = toggleMuted();
	}
</script>

<button
	type="button"
	class="mute-toggle"
	class:mute-toggle-off={muted}
	onclick={toggle}
	aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
	aria-pressed={muted}
	title={muted ? 'Unmute sounds' : 'Mute sounds'}
	data-testid="mute-toggle"
>
	{#if muted}
		<VolumeX class="size-4" aria-hidden="true" />
	{:else}
		<Volume2 class="size-4" aria-hidden="true" />
	{/if}
	<span class="mute-text">{muted ? 'Muted' : 'Sound'}</span>
</button>

<style>
	.mute-toggle {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 38px;
		padding: 0 12px;
		border-radius: 10px;
		border: 1px solid rgba(125, 211, 252, 0.28);
		background: rgba(13, 20, 36, 0.6);
		color: #c9d7ec;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		cursor: pointer;
		transition: background 180ms ease, border-color 180ms ease, color 180ms ease, transform 180ms ease;
	}
	.mute-toggle:hover {
		background: rgba(34, 211, 238, 0.12);
		border-color: rgba(125, 211, 252, 0.55);
		transform: translateY(-1px);
	}
	.mute-toggle:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.mute-toggle-off {
		color: #8f9cb5;
		border-color: oklch(0.3 0.04 258);
		background: rgba(13, 20, 36, 0.45);
	}
	.mute-text {
		@media (max-width: 560px) {
			display: none;
		}
	}
</style>
