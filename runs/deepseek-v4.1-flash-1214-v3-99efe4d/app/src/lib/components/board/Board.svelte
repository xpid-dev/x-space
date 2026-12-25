<script lang="ts">
	import { activeActorId } from "$lib/engine/actor";
	import { BOARD } from "$lib/engine/board";
	import { aiTurn } from "$lib/stores/aiTurn.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";
	import GameHud from "../hud/GameHud.svelte";
	import EventEffects from "./EventEffects.svelte";
	import { gridCellForSpace } from "./layout";
	import SpaceBackdrop from "./SpaceBackdrop.svelte";
	import SpaceTile from "./SpaceTile.svelte";
	import TokenLayer from "./TokenLayer.svelte";

	const state = $derived(gameStore.state);
	const actorId = $derived(state ? activeActorId(state) : 0);
	const actor = $derived(state?.players[actorId] ?? null);
	const graphicsMode = $derived(graphicsStore.effectiveMode);
	const reducedMotion = $derived(graphicsStore.reducedMotion);
</script>

<div class="board-shell">
	{#if state}
		{#if graphicsMode === "enhanced"}
			<SpaceBackdrop />
		{/if}
		<div
			class="board"
			data-board
			data-phase={state.phase}
			data-active-player={actorId}
			data-active-controller={actor?.controller ?? "human"}
			data-ai-busy={aiTurn.busy ? "true" : "false"}
			data-player-count={state.players.length}
			data-graphics-mode={graphicsMode}
		>
			{#each BOARD as space (space.id)}
				<SpaceTile
					{space}
					cell={gridCellForSpace(space.index)}
					ownership={state.ownership[space.index] ?? null}
					players={state.players}
					inspected={gameStore.inspectedSpace === space.index}
					onInspect={() => gameStore.inspectSpace(space.index)}
				/>
			{/each}

			<TokenLayer
				players={state.players}
				moveId={gameStore.moveId}
				lastMove={state.lastMove}
				activePlayerId={actorId}
				enhanced={graphicsMode === "enhanced"}
			/>

			<EventEffects
				gameState={state}
				moveId={gameStore.moveId}
				mode={graphicsMode}
				{reducedMotion}
			/>

			<div class="hud-anchor">
				<div class="hud-orbit" aria-hidden="true"></div>
				<GameHud />
			</div>
		</div>
	{/if}
</div>

<style>
	.board-shell {
		position: relative;
		display: flex;
		flex: 1 1 auto;
		min-height: 0;
		min-width: 0;
		padding: clamp(3px, 0.45vw, 8px);
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.08), transparent 55%),
			radial-gradient(circle at 12% 88%, rgba(192, 132, 252, 0.08), transparent 42%),
			radial-gradient(circle at 88% 12%, rgba(52, 211, 153, 0.06), transparent 40%),
			#020617;
	}

	.board {
		--token-size: clamp(16px, min(2.1vw, 2.9vh), 29px);
		position: relative;
		z-index: 1;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: clamp(1.5px, 0.34vw, 4px);
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		container-type: inline-size;
	}

	.hud-anchor {
		position: relative;
		display: grid;
		place-items: center;
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		z-index: 6;
		min-width: 0;
		min-height: 0;
		padding: clamp(2px, 1.4vmin, 18px);
		overflow: hidden;
	}

	.hud-orbit {
		position: absolute;
		inset: 50% auto auto 50%;
		width: min(92%, 34rem);
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
		border-radius: 999px;
		border: 1px solid rgba(56, 189, 248, 0.12);
		box-shadow:
			0 0 0 1.4rem rgba(56, 189, 248, 0.025),
			0 0 0 3.2rem rgba(192, 132, 252, 0.018),
			0 0 90px rgba(56, 189, 248, 0.08) inset;
		pointer-events: none;
	}

	.hud-orbit::before,
	.hud-orbit::after {
		content: "";
		position: absolute;
		border-radius: 999px;
		border: 1px dashed rgba(148, 163, 184, 0.12);
	}

	.hud-orbit::before {
		inset: 13%;
	}

	.hud-orbit::after {
		inset: 28%;
		border-color: rgba(192, 132, 252, 0.14);
	}

	@media (max-width: 640px) {
		.board-shell {
			padding: 1px;
		}

		.board {
			gap: 1px;
		}

		.hud-anchor {
			padding: 2px;
		}
	}
</style>
