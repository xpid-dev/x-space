<script lang="ts">
	/**
	 * App entry (docs/1-overview.md §4): the Setup screen is always the first screen;
	 * starting a match transitions to the full-viewport board with the center Command Deck.
	 */
	import Board from '$lib/components/board/Board.svelte';
	import SpaceBackdrop from '$lib/components/board/SpaceBackdrop.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import ActionDialog from '$lib/components/dialogs/ActionDialog.svelte';
	import AuctionDialog from '$lib/components/dialogs/AuctionDialog.svelte';
	import CardDialog from '$lib/components/dialogs/CardDialog.svelte';
	import TradeComposer from '$lib/components/dialogs/TradeComposer.svelte';
	import TradeDialog from '$lib/components/dialogs/TradeDialog.svelte';
	import VictoryDialog from '$lib/components/dialogs/VictoryDialog.svelte';
	import TileInspector from '$lib/components/board/TileInspector.svelte';
	import HelpScreen from '$lib/components/help/HelpScreen.svelte';
	import TurnBanner from '$lib/components/hud/TurnBanner.svelte';
	import { graphics } from '$lib/motion/graphics.svelte';
	import { game } from '$lib/stores/game.svelte';
</script>

<svelte:head>
	<title>Space Monopoly — Orbital Flight Deck</title>
</svelte:head>

{#if game.screen === 'setup'}
	<SetupScreen />
{:else}
	<div
		class="board-screen"
		class:enhanced={graphics.effective === 'enhanced'}
		data-testid="board-screen"
	>
		<h1 class="sr-only">Space Monopoly — tactical star chart</h1>
		{#if graphics.effective === 'enhanced'}
			<SpaceBackdrop />
		{/if}
		<div class="board-layer">
			<Board>
				<CommandDeck />
			</Board>
		</div>
		<TileInspector />
		<ActionDialog />
		<AuctionDialog />
		<TradeComposer />
		<TradeDialog />
		<CardDialog />
		<VictoryDialog />
		<TurnBanner />
	</div>
{/if}

<!-- Flight Manual overlay: mounted outside the screen switch so it never unmounts
     the board mid-match and is reachable from Setup before the first launch. -->
<HelpScreen />

<style>
	.board-screen {
		position: relative;
		height: 100dvh;
		width: 100%;
		overflow: hidden;
		padding: clamp(4px, 1vmin, 14px);
		background:
			radial-gradient(100% 70% at 50% -10%, rgba(75, 225, 255, 0.05), transparent 55%),
			var(--background);
	}

	/* Enhanced Visuals: the canvas backdrop paints the deep-void ground itself,
	   so the screen gradient steps aside and the board layer floats above. */
	.board-screen.enhanced {
		background: transparent;
	}

	.board-layer {
		position: relative;
		z-index: 1;
		height: 100%;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
</style>