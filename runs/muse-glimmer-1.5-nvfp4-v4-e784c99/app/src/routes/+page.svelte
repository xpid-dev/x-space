<script lang="ts">
	import { GameStore } from "$lib/stores/game.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import Board from "$lib/components/board/Board.svelte";
	import HelpScreen from "$lib/components/help/HelpScreen.svelte";

	const store = new GameStore();

	$effect(() => () => store.destroy());
</script>

{#if store.screen === "setup"}
	<SetupScreen
		onLaunch={(launch) => store.start(launch)}
		onHelp={() => store.showHelp()}
		savedGame={store.savedGame}
		onResume={() => store.resume()}
	/>
{:else if store.screen === "help"}
	<HelpScreen onBack={() => store.closeHelp()} />
{:else}
	<Board {store} />
{/if}
