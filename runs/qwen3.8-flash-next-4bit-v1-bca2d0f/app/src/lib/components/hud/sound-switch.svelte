<script lang="ts">
	import { Switch } from '$lib/components/ui/switch';
	import type { AudioHub } from '$lib/audio/sfx';
	import { cn } from '$lib/utils';

	/**
	 * The HUD's Mute / Unmute switch, extracted as its own panel so the label
	 * and the track are one control: clicking either flips the sound.
	 *
	 * `soundOn` starts from the hub's *persisted* preference — a muted tab
	 * stays muted across reloads — and every flip is handed back to the hub,
	 * which writes it to `localStorage`.
	 */
	let {
		audio,
		class: className,
	}: { audio: AudioHub; class?: string } = $props();

	let soundOn = $state<boolean>(audio.muted() === false);

	function setSound(checked: boolean): void {
		audio.setMuted(!checked);
	}
</script>

<label
	class={cn(
		'flex cursor-pointer items-center gap-1.5 text-[0.5rem] uppercase tracking-[0.14em] text-muted-foreground',
		className,
	)}
	data-testid="mute-toggle"
>
	<span>Audio</span>
	<Switch
		bind:checked={soundOn}
		onCheckedChange={setSound}
		aria-label="Sound effects"
		title={soundOn
			? 'Sound effects are on — click to mute'
			: 'Sound effects are muted — click to unmute'}
		data-action="mute"
	/>
</label>
