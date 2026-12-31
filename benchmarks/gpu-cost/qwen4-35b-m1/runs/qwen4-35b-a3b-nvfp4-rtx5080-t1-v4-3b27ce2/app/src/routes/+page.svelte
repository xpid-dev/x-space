<script lang="ts">
	import BoardScreen from '$lib/components/board/BoardScreen.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { createGame } from '$lib/engine/game';
	import type { GameState, PlayerCount } from '$lib/engine/types';

	// The app always opens on Setup; there is no path straight to the board.
	// Raw state: match state is replaced wholesale (never mutated in place),
	// and the pure engine's structuredClone cannot traverse Svelte proxies.
	let game = $state.raw<GameState | null>(null);

	function launch(count: PlayerCount): void {
		game = createGame(count);
	}

	function reset(): void {
		game = null;
	}
</script>

{#if game}
	<BoardScreen initial={game} onNewGame={reset} />
{:else}
	<SetupScreen onLaunch={launch} />
{/if}