<!--
@component | Space Monopoly · M5 — the Graphics Mode switch

`Classic HUD` and `Enhanced Visuals` are the same two options the milestone calls for,
and this is the only place either one is spelled out: the switch flips the *mode* on the
shared `VisualSettings`, `visualProfile` decides what that means on this machine, and the
canvas layer below the board tears itself down or back up around the answer. Nothing
here knows what `matchMedia`, `hardwareConcurrency` or `deviceMemory` are.
-->
<script lang="ts">
	import { Switch } from '$lib/components/ui/switch';
	import type { VisualSettings } from '$lib/stores/graphics.svelte';
	import { cn } from '$lib/utils';

	let {
		/** What this browser may paint, and for how long. */
		visuals,
		class: className,
	}: {
		visuals: VisualSettings;
		class?: string;
	} = $props();

	function setGraphics(checked: boolean): void {
		// Mid-game and mid-animation: the canvas layer, its `ResizeObserver` and its
		// `requestAnimationFrame` chain all tear down and rearm from this, which is the
		// only way to prove nothing leaked (a loop that was *cancelled* cannot leak).
		visuals.setMode(checked ? 'enhanced' : 'classic');
	}
</script>

<label
	class={cn(
		'flex cursor-pointer items-center gap-1.5 text-[0.5rem] uppercase tracking-[0.14em] text-muted-foreground',
		className,
	)}
	data-testid="graphics-toggle"
>
	<span>Graphics</span>
	<span class="font-mono normal-case tracking-normal text-foreground/70">{visuals.label}</span>
	<Switch
		checked={visuals.mode === 'enhanced'}
		onCheckedChange={setGraphics}
		aria-label="Visual effects"
		title={visuals.mode === 'enhanced'
			? 'Enhanced Visuals are on — click for the quiet board'
			: 'The quiet board is on — click for Enhanced Visuals'}
		data-action="graphics-mode"
	/>
</label>
