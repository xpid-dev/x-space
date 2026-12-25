<script lang="ts">
	import BoardScreen from "$lib/components/board/BoardScreen.svelte";
	import HelpScreen from "$lib/components/hud/HelpScreen.svelte";
	import ResumePrompt from "$lib/components/hud/ResumePrompt.svelte";
	import SetupScreen from "$lib/components/hud/SetupScreen.svelte";
	import { shutdownAudio, unlockAudio } from "$lib/audio/sfx";
	import { audioStore } from "$lib/stores/audio.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";
	import { installTestHook } from "$lib/test-hook";

	$effect(() => installTestHook());

	$effect(() => {
		gameStore.hydrate();
		audioStore.sync();
	});

	$effect(() => graphicsStore.attach());

	$effect(() => {
		const unlock = () => unlockAudio();
		window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
		window.addEventListener("keydown", unlock, { capture: true });
		return () => {
			window.removeEventListener("pointerdown", unlock, { capture: true });
			window.removeEventListener("keydown", unlock, { capture: true });
			shutdownAudio();
		};
	});
</script>

{#if gameStore.screen === "setup"}
	<SetupScreen />
{:else}
	<BoardScreen />
{/if}

<HelpScreen />
<ResumePrompt />
