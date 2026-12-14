<script lang="ts">
	import { Volume2, VolumeX } from "@lucide/svelte";
	import { sfx } from "$lib/audio/sfx";

	/**
	 * Persistent Mute / Unmute toggle (Milestone 4). The preference lives in
	 * localStorage via the sfx module; the button reflects it everywhere it
	 * appears (board header, setup screen) and gives an audible confirmation
	 * when unmuting so players hear the effect of their choice.
	 */
	let muted = $state(sfx.muted);

	function toggle(): void {
		muted = sfx.toggle();
		if (!muted) sfx.play("credits");
	}
</script>

<button
	type="button"
	class="mute-toggle"
	class:mute-toggle--off={muted}
	aria-pressed={muted}
	aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
	title={muted ? "Sound off — click to unmute" : "Sound on — click to mute"}
	data-action="mute"
	onclick={toggle}
>
	{#if muted}
		<VolumeX size={14} aria-hidden="true" />
	{:else}
		<Volume2 size={14} aria-hidden="true" />
	{/if}
	<span class="mute-toggle__label">{muted ? "Muted" : "Sound"}</span>
</button>

<style>
	.mute-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.35rem 0.7rem;
		border: 1px solid oklch(0.38 0.05 262);
		border-radius: 999px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: oklch(0.82 0.06 220);
		background: oklch(0.17 0.03 262 / 0.7);
		cursor: pointer;
		transition:
			color 0.15s ease,
			border-color 0.15s ease,
			box-shadow 0.15s ease;
	}

	.mute-toggle:hover {
		color: oklch(0.93 0.01 240);
		border-color: oklch(0.55 0.1 240);
		box-shadow: 0 0 14px -5px oklch(0.6 0.15 220 / 0.7);
	}

	.mute-toggle--off {
		color: oklch(0.6 0.03 250);
		border-color: oklch(0.32 0.04 262);
	}

	.mute-toggle__label {
		display: none;
	}

	@media (min-width: 640px) {
		.mute-toggle__label {
			display: inline;
		}
	}
</style>