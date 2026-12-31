<script lang="ts">
	import type { Snippet } from 'svelte';
	import { getSpace } from '$lib/engine/board';
	import { EARTH_INDEX } from '$lib/engine/rules';
	import type { GameState, Player } from '$lib/engine/types';
	import type { EarthPulse, FlightEffect, Phase } from '$lib/stores/game.svelte';
	import { boardEffectFor, type BoardEffect } from './effects';
	import FlightLayer from './FlightLayer.svelte';
	import { BOARD_LAYOUT, isFlightPhase } from './layout';
	import SpaceTile from './SpaceTile.svelte';

	let {
		game,
		players,
		positions,
		phase,
		fx,
		earthPulse,
		flightStep,
		hud,
	}: {
		game: GameState;
		players: readonly Player[];
		positions: Record<number, number>;
		phase: Phase;
		fx: FlightEffect | null;
		earthPulse: EarthPulse | null;
		flightStep: number;
		hud: Snippet;
	} = $props();

	const activePlayerId = $derived(game.players[game.currentPlayerIndex]?.id ?? null);
	const flightPlayerId = $derived(isFlightPhase(phase) ? activePlayerId : null);
	const flightPlayer = $derived(
		flightPlayerId === null ? null : (players.find((player) => player.id === flightPlayerId) ?? null),
	);
	const flightPosition = $derived(
		flightPlayer ? (positions[flightPlayer.id] ?? flightPlayer.position) : 0,
	);

	function effectFor(index: number): BoardEffect {
		return boardEffectFor(index, game.lastMove, fx, earthPulse);
	}
</script>

<div class="board-grid" data-phase={phase}>
	<div class="board-cells">
		{#each BOARD_LAYOUT as [index, column, row] (index)}
			<div class="board-cell" style={`--column:${column};--row:${row}`}>
				<SpaceTile
					space={getSpace(index)}
					{players}
					{positions}
					{activePlayerId}
					{phase}
					{fx}
					flightPlayerId={flightPlayerId}
					effect={effectFor(index)}
					effectDuration={effectFor(index) === 'earth' ? earthPulse?.durationMs : fx?.durationMs}
				/>
				{#if index === EARTH_INDEX && earthPulse}
					{#key earthPulse.id}
						<div
							class="earth-grant-badge"
							style={`--earth-duration:${earthPulse.durationMs}ms`}
						>
							+{earthPulse.amount} CR
						</div>
					{/key}
				{/if}
			</div>
		{/each}
		<FlightLayer player={flightPlayer} position={flightPosition} {phase} {fx} step={flightStep} />
	</div>
	<div class="command-deck-slot">
		{@render hud()}
	</div>
</div>

<style>
	.board-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		width: 100%;
		height: 100%;
		min-height: 0;
		perspective: 1200px;
	}

	.board-cells {
		position: relative;
		display: grid;
		grid-column: 1 / -1;
		grid-row: 1 / -1;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
	}

	.board-cell {
		position: relative;
		grid-column: var(--column);
		grid-row: var(--row);
		min-width: 0;
		min-height: 0;
		transform-style: preserve-3d;
	}

	.earth-grant-badge {
		position: absolute;
		z-index: 8;
		top: 20%;
		left: 50%;
		padding: 4px 7px;
		border: 1px solid var(--signal-mint);
		background: rgb(6 10 19 / 90%);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 700;
		pointer-events: none;
		transform-style: preserve-3d;
		animation: earth-grant var(--earth-duration, 600ms) ease-out both;
	}

	@keyframes earth-grant {
		0% { opacity: 0; transform: translate(-50%, 12px) translateZ(0) rotateX(25deg); }
		25% { opacity: 1; }
		100% { opacity: 0; transform: translate(-50%, -28px) translateZ(30px) rotateX(25deg); }
	}

	.command-deck-slot {
		z-index: 6;
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		display: flex;
		min-width: 0;
		min-height: 0;
		padding: 8px;
	}

	@media (max-width: 760px) {
		.board-grid {
			display: flex;
			flex-direction: column;
			height: 100%;
			perspective: none;
		}

		.board-cells {
			flex: 1;
			width: 100%;
			height: auto;
		}

		.command-deck-slot {
			order: -1;
			flex: 0 0 auto;
			width: 100%;
			padding: 6px 8px;
		}
	}
</style>
