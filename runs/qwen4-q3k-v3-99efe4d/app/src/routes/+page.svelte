<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import AiDirector from "$lib/components/hud/AiDirector.svelte";
	import GameDialogs from "$lib/components/hud/GameDialogs.svelte";
	import HelpScreen from "$lib/components/help/HelpScreen.svelte";
	import Hud from "$lib/components/hud/Hud.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import TurnBanner from "$lib/components/hud/TurnBanner.svelte";
	import { game } from "$lib/stores/game.svelte";

	// Setup is the app's first screen; there is no path straight to the board.
	// Help is a full screen over either, and never disturbs the match state.
	type View = "setup" | "board" | "help";
	let view = $state<View>("setup");

	// Quitting a match returns to setup (Victory modal → New Setup → quit).
	$effect(() => {
		if (game.state === null && view === "board") view = "setup";
	});

	function openHelp(): void {
		view = "help";
	}

	function closeHelp(): void {
		view = game.state !== null ? "board" : "setup";
	}
</script>

{#if view === "help"}
	<HelpScreen onBack={closeHelp} />
{:else if game.state !== null}
	<div class="app" data-screen="board">
		<div class="board-region">
			<Board />
		</div>
		<div class="hud-region">
			<Hud onHelp={openHelp} />
			<TurnBanner />
		</div>
		<GameDialogs />
		<AiDirector />
	</div>
{:else}
	<div class="app" data-screen="setup">
		<SetupScreen onLaunch={() => (view = "board")} onHelp={openHelp} />
	</div>
{/if}