<script lang="ts">
	import { game } from '$lib/stores/game.svelte';
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/hud/SetupScreen.svelte';
</script>

<svelte:head>
	<title>Space Monopoly — Orbital Flight Deck</title>
</svelte:head>

{#if game.screen === 'setup'}
	<SetupScreen />
{:else}
	<main class="game-layout" data-screen="board">
		<h1 class="sr-only">Tactical Star Chart</h1>
		<div class="board-area">
			<Board />
		</div>
		<div class="deck-area">
			<CommandDeck />
		</div>
	</main>
{/if}

<style>
	/* Mobile-first: board square on top, Command Deck docked below. */
	.game-layout {
		position: fixed;
		inset: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.board-area {
		position: relative;
		width: 100%;
		aspect-ratio: 1.1;
		flex: 0 0 auto;
	}

	.deck-area {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		padding: 10px;
		overflow: hidden;
	}

	/* Tablet & desktop: full-bleed adaptive board, deck reserved in the center void. */
	@media (min-width: 768px) {
		.game-layout {
			display: block;
		}

		.board-area {
			position: absolute;
			inset: 0;
			width: auto;
			aspect-ratio: auto;
		}

		.deck-area {
			position: absolute;
			left: 12.5%;
			top: 12.5%;
			width: 75%;
			height: 75%;
			display: flex;
			align-items: center;
			justify-content: center;
			padding: 16px;
			pointer-events: none;
		}
	}
</style>