<script lang="ts">
	import Board from '../board/Board.svelte';
</script>

<main class="board-screen starfield-void" aria-label="Tactical star chart">
	<Board />
</main>

<style>
	.board-screen {
		position: relative;
		width: 100%;
		height: 100dvh;
		overflow: hidden;
	}
</style>