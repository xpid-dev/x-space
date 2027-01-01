<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import { gameStore } from '$lib/stores/game.svelte';
</script>

{#if gameStore.game}
	<Board />
{:else}
	<SetupScreen />
{/if}
