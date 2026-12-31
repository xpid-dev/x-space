<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { gameUi, installTestSeam } from '$lib/stores/game.svelte';

	// Client-only boot: install the typed E2E seam and track reduced-motion.
	$effect(() => {
		installTestSeam();
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => gameUi.setReducedMotion(query.matches);
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	});
</script>

{#if gameUi.screen === 'setup'}
	<SetupScreen />
{:else}
	<div class="board-screen">
		<Board />
	</div>
{/if}

<style>
	.board-screen {
		height: 100dvh;
		width: 100%;
		overflow: hidden;
	}
</style>