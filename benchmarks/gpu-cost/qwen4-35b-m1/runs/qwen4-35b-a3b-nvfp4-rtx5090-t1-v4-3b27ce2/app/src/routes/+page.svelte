<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/hud/SetupScreen.svelte";
	import { gameStore, registerTestHook } from "$lib/stores/game.svelte";

	// The typed E2E seam (window.__xspace) is registered for the app's lifetime.
	$effect(() => {
		registerTestHook();
	});
</script>

{#if gameStore.game}
	<div
		class="board-screen screen-enter relative flex h-dvh flex-col overflow-hidden md:block"
		data-settled={gameStore.settling ? "false" : "true"}
		data-settled-rev={gameStore.settledRevision}
		data-testid="board-screen"
	>
		<div class="relative min-h-0 flex-1 md:absolute md:inset-0">
			<Board />
		</div>
		<div
			class="deck-dock border-t border-border bg-card/60 p-2 md:absolute md:left-[12.5%] md:top-[12.5%] md:z-20
				md:h-[75%] md:w-[75%] md:border-t-0 md:bg-transparent md:p-3"
		>
			<CommandDeck />
		</div>
	</div>
{:else}
	<div class="screen-enter">
		<SetupScreen />
	</div>
{/if}