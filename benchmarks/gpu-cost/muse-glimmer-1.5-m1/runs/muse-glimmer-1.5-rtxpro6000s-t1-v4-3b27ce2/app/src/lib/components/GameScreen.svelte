<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import type { FlightFx } from "$lib/choreography";
	import type { GameState } from "$lib/engine/types";

	interface Props {
		state: GameState;
		visualPositions: Record<number, number>;
		animating: boolean;
		rolling: boolean;
		flightFx: FlightFx | null;
		reducedMotion: boolean;
		diceFaces: readonly [number, number];
		rollId: number;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	}
	let { state, visualPositions, animating, rolling, flightFx, reducedMotion, diceFaces, rollId, onRoll, onEndTurn, onPayFuel, onNewGame }: Props =
		$props();
</script>

<div class="h-dvh w-full min-w-0 overflow-hidden bg-[var(--background)]">
	<Board gameState={state} {visualPositions} {animating} {flightFx}>
		{#snippet hud()}
			<CommandDeck
				{state}
				{animating}
				{rolling}
				{reducedMotion}
				{diceFaces}
				{rollId}
				{onRoll}
				{onEndTurn}
				{onPayFuel}
				{onNewGame}
			/>
		{/snippet}
	</Board>
</div>
