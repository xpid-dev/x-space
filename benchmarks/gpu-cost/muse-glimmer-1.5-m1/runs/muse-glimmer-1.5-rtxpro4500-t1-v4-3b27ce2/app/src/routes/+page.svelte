<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { store } from "$lib/stores/game.svelte";
</script>

{#if store.screen === "setup"}
	<SetupScreen />
{:else}
	<Board />
{/if}
