<script lang="ts">
	import { sound } from "$lib/audio/sound.svelte";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import Board from "./board/Board.svelte";
	import TileInspector from "./board/TileInspector.svelte";
	import Dialogs from "./hud/dialogs/Dialogs.svelte";
	import Hud from "./hud/Hud.svelte";

	// SFX: every settled transition plays its mapped cues (mute-checked at play time).
	$effect(() => {
		const events = game.events;
		if (events.length > 0) sound.playEvents(events);
	});

	// AI turn driver: sync() engages the controller whenever an AI seat is up;
	// the cleanup (seat change, quit, unmount) stops it leak-free. Mid-turn
	// multi-step chains self-reschedule inside the controller — see
	// stores/ai.svelte.ts for the step-loop contract.
	$effect(() => {
		aiTurn.sync();
		return () => aiTurn.stop();
	});
</script>

<main class="game-root" aria-label="Space Monopoly board">
	<!-- The board screen's page heading (screen readers + axe page-has-heading-one);
	     the board itself is labelled by the landmark above. -->
	<h1 class="sr-only">Space Monopoly — board</h1>
	<Board>
		{#snippet hud()}
			<div class="hud-cell">
				<Hud />
			</div>
		{/snippet}
	</Board>
	<TileInspector />
	<Dialogs />
</main>