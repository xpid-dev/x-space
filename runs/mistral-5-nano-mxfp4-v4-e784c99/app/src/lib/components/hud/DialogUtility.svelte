<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import type { AiSpeed } from '$lib/stores/ai';
	import AiSpeedControl from './AiSpeedControl.svelte';

	let {
		actionsLocked,
		aiSpeed,
		onAiSpeedChange,
		onHelp,
		onReset,
	}: {
		actionsLocked: boolean;
		aiSpeed: AiSpeed;
		onAiSpeedChange: (speed: AiSpeed) => void;
		onHelp: () => void;
		onReset: () => void;
	} = $props();
</script>

<div class="dialog-utility">
	<Button variant="ghost" onclick={onHelp}>FLIGHT MANUAL</Button>
	{#if actionsLocked}
		<AiSpeedControl mode={aiSpeed} onChange={onAiSpeedChange} />
		<Button variant="ghost" onclick={onReset}>NEW MISSION</Button>
	{/if}
</div>

<style>
	.dialog-utility { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-top: 12px; }
	.dialog-utility :global(button) { min-height: 44px; padding: 0 12px; font-size: 10px; }
</style>
