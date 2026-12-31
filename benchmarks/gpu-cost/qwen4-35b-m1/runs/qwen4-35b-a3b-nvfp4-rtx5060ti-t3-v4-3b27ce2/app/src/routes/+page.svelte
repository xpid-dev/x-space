<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import VoidReadout from "$lib/components/board/VoidReadout.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { installTestSeam } from "$lib/stores/test-seam";

	// Narrow viewports dock the Command Deck below the board; wider viewports
	// overlay it inside the board's reserved center void (inset 12.5% = the
	// 6×6 interior of the 8×8 perimeter grid).
	let docked = $state(false);

	$effect(() => {
		installTestSeam(gameStore);
		const mql = window.matchMedia("(max-width: 767px)");
		const update = () => {
			docked = mql.matches;
		};
		update();
		mql.addEventListener("change", update);
		return () => mql.removeEventListener("change", update);
	});
</script>

{#if gameStore.phase === "setup"}
	<SetupScreen />
{:else}
	<main
		class="stage"
		class:stage-docked={docked}
		data-phase={gameStore.busy ? "busy" : "idle"}
	>
		<div class="board-frame">
			<Board />
			{#if docked}
				<VoidReadout />
			{/if}
		</div>
		<CommandDeck
			class={docked
				? "relative z-20 flex-1 min-h-0"
				: "absolute inset-[calc(12.5%+8px)] z-20 h-fit max-h-full m-auto"}
		/>
	</main>
{/if}

<style>
	.stage {
		position: relative;
		width: 100%;
		height: 100dvh;
		overflow: hidden;
	}

	/* The enter animation lives on the inner frame, never on .stage itself:
	   a perspective-projected transform on the scroll container's child would
	   briefly widen the document's scrollable overflow. */
	.board-frame {
		position: absolute;
		inset: 0;
		animation: screen-enter 320ms cubic-bezier(0.3, 0.6, 0.3, 1);
	}

	/* Reduced motion: same scoped selector wins on order (see app.css note). */
	@media (prefers-reduced-motion: reduce) {
		.board-frame {
			animation: none;
		}
	}

	.stage-docked {
		display: flex;
		flex-direction: column;
	}

	.stage-docked .board-frame {
		position: relative;
		inset: auto;
		flex: none;
		/* Taller-than-wide ring on phones: 61px-tall cells keep the tile
		   name/dock bands legible; VoidReadout claims the center void. */
		width: 100%;
		height: 58dvh;
		container-type: size;
	}
</style>