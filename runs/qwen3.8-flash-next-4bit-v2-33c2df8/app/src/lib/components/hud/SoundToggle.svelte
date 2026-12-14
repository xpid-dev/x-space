<script lang="ts">
	import { Volume2, VolumeX } from '@lucide/svelte';
	import { sfx } from '$lib/audio/sfx';

	/**
	 * The persistent Mute / Unmute toggle (docs/5-milestone-polish.md §3).
	 * Mounted on the Setup, Help and Board headers; every instance reads the
	 * shared synth module on mount, and `aria-pressed` (pressed = MUTED)
	 * keeps assistive tech honest. The preference survives page reloads
	 * because `sfx` persists it in localStorage.
	 */
	let { compact = false }: { compact?: boolean } = $props();

	let muted = $state(sfx.muted());

	function toggle(): void {
		muted = !muted;
		sfx.setMuted(muted);
	}
</script>

<button
	type="button"
	class="sound-toggle"
	class:compact
	class:is-muted={muted}
	data-testid="mute-toggle"
	aria-pressed={muted}
	title={muted ? 'Sound: muted — click to unmute' : 'Sound: on — click to mute'}
	onclick={toggle}
>
	{#if muted}
		<VolumeX class="size-3.5" aria-hidden="true" />
		<span>Muted</span>
	{:else}
		<Volume2 class="size-3.5" aria-hidden="true" />
		<span>Sound</span>
	{/if}
</button>

<style>
	.sound-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.24rem 0.55rem;
		border-radius: 0.45rem;
		border: 1px solid color-mix(in oklab, var(--ring) 45%, transparent);
		background: color-mix(in oklab, var(--secondary) 45%, transparent);
		color: var(--muted-foreground);
		font-family: var(--font-data);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			border-color 140ms linear,
			color 140ms linear,
			box-shadow 140ms linear;
	}
	.sound-toggle:hover {
		border-color: color-mix(in oklab, var(--primary) 55%, transparent);
		color: white;
	}
	.sound-toggle.is-muted {
		border-color: color-mix(in oklab, #fb7185 45%, transparent);
		color: #fda4af;
	}
	.sound-toggle.compact {
		padding: 0.18rem 0.42rem;
		font-size: 0.58rem;
	}
</style>
