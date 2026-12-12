<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import type { MotionPlan } from '$lib/graphics/motion';
	import TravelLayer from '$lib/components/graphics/TravelLayer.svelte';
	import BoardTile from './BoardTile.svelte';

	let {
		state,
		inspectedIndex = null,
		onInspect = () => undefined,
		motionPlan = null,
		onMotionComplete = () => undefined,
		children
	}: {
		state: GameState;
		inspectedIndex?: number | null;
		onInspect?: (index: number) => void;
		motionPlan?: MotionPlan | null;
		onMotionComplete?: () => void;
		children?: Snippet;
	} = $props();

	let activePlayerId = $derived(state.players[state.currentPlayerIndex]?.id ?? -1);
	let movingPlayerIds = $derived(
		new Set((motionPlan?.movements ?? []).map((movement) => movement.playerId))
	);
	let occupancy = $derived(
		BOARD.map((space) =>
			state.players.filter(
				(player) => player.position === space.index && !movingPlayerIds.has(player.id)
			)
		)
	);
	let blackHoleActive = $derived(state.players.some((player) => player.inBlackHole));
	let owners = $derived(
		BOARD.map((space) => {
			const ownership = state.ownership[space.index];
			return ownership
				? (state.players.find((player) => player.id === ownership.ownerId) ?? null)
				: null;
		})
	);
</script>

<section class="board-shell" aria-label="Space Monopoly orbital board">
	<div
		class="board-grid"
		data-testid="board"
		data-space-count={BOARD.length}
		style="--board-size: {BOARD.length}"
	>
		{#each BOARD as space, index (space.index)}
			<BoardTile
				{space}
				players={occupancy[index] ?? []}
				{activePlayerId}
				owner={owners[index] ?? null}
				ownership={state.ownership[space.index]}
				inspected={inspectedIndex === space.index}
				{blackHoleActive}
				onInspect={onInspect}
				style="grid-row: {space.row + 1}; grid-column: {space.col + 1};"
			/>
		{/each}

		<div class="board-center" data-testid="mission-control">
			<div class="orbit-line orbit-line-outer" aria-hidden="true"></div>
			<div class="orbit-line orbit-line-inner" aria-hidden="true"></div>
			<div class="center-content">
				{@render children?.()}
			</div>
		</div>

		{#if motionPlan}
			{#key motionPlan}
				<TravelLayer plan={motionPlan} onComplete={onMotionComplete} />
			{/key}
		{/if}
	</div>
</section>

<style>
	.board-shell {
		container: board / inline-size;
		position: relative;
		flex: none;
		width: min(94vw, calc(100dvh - 8.75rem), 1120px);
		padding: clamp(0.3rem, 0.9vw, 0.75rem);
		border: 1px solid rgb(148 163 184 / 0.18);
		border-radius: clamp(1rem, 2vw, 1.8rem);
		background:
			radial-gradient(ellipse at 18% 8%, rgb(34 211 238 / 0.07), transparent 34%),
			radial-gradient(ellipse at 86% 94%, rgb(244 114 182 / 0.06), transparent 38%),
			linear-gradient(160deg, #0a1122, #050912 68%);
		box-shadow:
			0 34px 90px -30px rgb(0 0 0 / 0.92),
			inset 0 1px 0 rgb(255 255 255 / 0.05);
	}

	.board-shell::before {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background-image:
			radial-gradient(1px 1px at 14% 22%, rgb(255 255 255 / 0.45), transparent 1.5px),
			radial-gradient(1px 1px at 72% 12%, rgb(148 197 255 / 0.35), transparent 1.5px),
			radial-gradient(1px 1px at 43% 78%, rgb(255 255 255 / 0.3), transparent 1.5px),
			radial-gradient(1px 1px at 88% 58%, rgb(255 255 255 / 0.4), transparent 1.5px),
			radial-gradient(1px 1px at 26% 63%, rgb(255 255 255 / 0.28), transparent 1.5px);
		background-size: 310px 260px;
		content: '';
		pointer-events: none;
	}

	.board-grid {
		position: relative;
		display: grid;
		grid-template-rows: repeat(8, minmax(0, 1fr));
		grid-template-columns: repeat(8, minmax(0, 1fr));
		gap: clamp(1px, 0.27vw, 4px);
		aspect-ratio: 1;
	}

	.board-center {
		position: relative;
		display: flex;
		grid-area: 2 / 2 / 8 / 8;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		align-items: stretch;
		justify-content: stretch;
		padding: clamp(0.35rem, 1.1vw, 1.1rem);
		border: 1px solid rgb(148 163 184 / 0.16);
		border-radius: clamp(0.75rem, 1.5vw, 1.35rem);
		background:
			radial-gradient(circle at 50% 50%, rgb(19 35 64 / 0.92), rgb(6 11 23 / 0.98) 72%),
			#060b17;
		box-shadow:
			inset 0 0 70px rgb(8 47 73 / 0.25),
			inset 0 1px 0 rgb(255 255 255 / 0.04);
	}

	.center-content {
		position: relative;
		z-index: 2;
		display: flex;
		min-width: 0;
		min-height: 0;
		flex: 1;
	}

	.orbit-line {
		position: absolute;
		top: 50%;
		left: 50%;
		border: 1px solid rgb(56 189 248 / 0.11);
		border-radius: 50%;
		pointer-events: none;
		transform: translate(-50%, -50%);
	}

	.orbit-line-outer {
		width: 88%;
		aspect-ratio: 1;
		border-style: dashed;
		animation: orbit-drift 80s linear infinite;
	}

	.orbit-line-inner {
		width: 58%;
		aspect-ratio: 1;
		border-color: rgb(192 132 252 / 0.12);
		animation: orbit-drift 52s linear infinite reverse;
	}

	@keyframes orbit-drift {
		to {
			transform: translate(-50%, -50%) rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.orbit-line {
			animation: none;
		}
	}

	@media (max-width: 720px) {
		.board-shell {
			width: 100%;
			padding: 0.25rem;
			border-radius: 0.9rem;
		}

		.board-grid {
			gap: 1px;
		}

		.board-center {
			padding: 0.3rem;
			border-radius: 0.65rem;
		}
	}
</style>
