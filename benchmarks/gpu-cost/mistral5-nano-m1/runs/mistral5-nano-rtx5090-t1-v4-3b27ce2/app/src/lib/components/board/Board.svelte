<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { DiceResult, GameState } from "$lib/engine/types";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import {
		boardLayoutForWidth,
		tileStyle,
		type BoardLayout,
	} from "./geometry";
	import { dockTokens } from "./dock";
	import { earthPulseForTile, MOTION, type MotionKind, type SpecialBeat } from "./motion";
	import SpaceTile from "./SpaceTile.svelte";

	interface Props {
		gameState: GameState;
		diceRoll: DiceResult | null;
		visualPositions: Record<string, number>;
		movingPlayerId: string | null;
		motionFrom: number | null;
		warpFrom: number | null;
		warpTo: number | null;
		motionDuration: number;
		effectKind: SpecialBeat;
		effectIndex: number | null;
		arrivalIndex: number | null;
		trappedPlayerId: string | null;
		motionKind: MotionKind;
		earthPulse: boolean;
		diceSettling: boolean;
		busy: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onEscape: () => void;
		onNewGame: () => void;
	}

	let {
		gameState,
		diceRoll,
		visualPositions,
		movingPlayerId,
		motionFrom,
		warpFrom,
		warpTo,
		motionDuration,
		effectKind,
		effectIndex,
		arrivalIndex,
		trappedPlayerId,
		motionKind,
		earthPulse,
		diceSettling,
		busy,
		onRoll,
		onEndTurn,
		onEscape,
		onNewGame,
	}: Props = $props();

	let layout = $state<BoardLayout>("perimeter");
	$effect(() => {
		const updateLayout = () => {
			layout = boardLayoutForWidth(window.innerWidth);
		};
		updateLayout();
		window.addEventListener("resize", updateLayout);
		return () => window.removeEventListener("resize", updateLayout);
	});

	const activePlayer = $derived(gameState.players[gameState.currentPlayerIndex]);
	const tokensByPosition = $derived.by(() =>
		BOARD.map((space) => dockTokens(gameState.players, space.index, visualPositions)),
	);
	const warpTargetSlot = $derived.by(() => {
		if (warpTo === null || movingPlayerId === null) return null;
		const finalPositions = { ...visualPositions, [movingPlayerId]: warpTo };
		return (
			dockTokens(gameState.players, warpTo, finalPositions).find(
				(token) => token.player.id === movingPlayerId,
			)?.slot ?? null
		);
	});
	interface WarpGeometry {
		x1: number;
		y1: number;
		x2: number;
		y2: number;
		dx: number;
		dy: number;
		width: number;
		height: number;
	}

	let boardElement = $state<HTMLDivElement | undefined>(undefined);
	let warpGeometry = $state<WarpGeometry | null>(null);
	$effect(() => {
		const from = warpFrom;
		const to = warpTo;
		const playerId = movingPlayerId;
		const targetSlot = warpTargetSlot;
		const positions = visualPositions;
		const effect = effectKind;
		if (from === null || to === null) {
			warpGeometry = null;
			return;
		}
		const measure = () => {
			const origin = boardElement?.querySelector<HTMLElement>(`[data-space-index="${from}"]`);
			const destination = boardElement?.querySelector<HTMLElement>(`[data-space-index="${to}"]`);
			if (!boardElement || !origin || !destination) return;
			const originToken =
				playerId !== null && positions[playerId] === from && effect !== "capture"
					? origin.querySelector<HTMLElement>(`[data-player-id="${playerId}"]`)
					: null;
			const destinationSlot =
				targetSlot === null
					? null
					: destination.querySelector<HTMLElement>(`[data-slot="${targetSlot}"]`);
			const boardRect = boardElement.getBoundingClientRect();
			const originRect = (originToken ?? origin.querySelector<HTMLElement>(".token-dock") ?? origin).getBoundingClientRect();
			const destinationRect = (destinationSlot ?? destination.querySelector<HTMLElement>(".token-dock") ?? destination).getBoundingClientRect();
			const x1 = originRect.left + originRect.width / 2 - boardRect.left;
			const y1 = originRect.top + originRect.height / 2 - boardRect.top;
			const x2 = destinationRect.left + destinationRect.width / 2 - boardRect.left;
			const y2 = destinationRect.top + destinationRect.height / 2 - boardRect.top;
			warpGeometry = {
				x1,
				y1,
				x2,
				y2,
				dx: x2 - x1,
				dy: y2 - y1,
				width: boardRect.width,
				height: boardRect.height,
			};
		};
		measure();
		const frame = requestAnimationFrame(measure);
		window.addEventListener("resize", measure);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("resize", measure);
		};
	});
	const motionStyle = `--motion-dice:${MOTION.dice}ms;--motion-settle:${MOTION.settle}ms;--motion-hop:${MOTION.hop}ms;--motion-arrival:${MOTION.arrival}ms;--motion-warp:${MOTION.warp}ms;--motion-capture:${MOTION.capture}ms;--motion-earth:${MOTION.earth}ms;`;
</script>

<div
	bind:this={boardElement}
	class="board-screen"
	data-motion={motionKind}
	data-current-player={activePlayer?.id}
	data-turn-phase={gameState.turnPhase.kind}
	style={`${motionStyle}--warp-x:${warpGeometry?.dx ?? 0}px;--warp-y:${warpGeometry?.dy ?? 0}px`}
>
	<div class="board-grid">
		{#each BOARD as space (space.index)}
			<div class="tile-cell" style={tileStyle(space.index, layout)}>
				<SpaceTile
					{space}
					tokens={tokensByPosition[space.index] ?? []}
					activePlayerId={activePlayer?.id ?? ""}
					{movingPlayerId}
					hopFrom={movingPlayerId === activePlayer?.id ? motionFrom : null}
					{layout}
					{motionDuration}
					{effectKind}
					{effectIndex}
					{arrivalIndex}
					{trappedPlayerId}
					earthPulse={earthPulseForTile(space.index, earthPulse)}
					{motionKind}
				/>
			</div>
		{/each}
		<div class="center-deck">
			{#if activePlayer}
				<CommandDeck
					state={gameState}
					roll={diceRoll}
					{busy}
					{motionKind}
					{diceSettling}
					arriving={arrivalIndex !== null}
					{onRoll}
					{onEndTurn}
					{onEscape}
					{onNewGame}
				/>
			{/if}
		</div>
	</div>
	{#if effectKind === "warp" && warpGeometry}
		<svg
			class="warp-vector"
			width={warpGeometry.width}
			height={warpGeometry.height}
			viewBox={`0 0 ${warpGeometry.width} ${warpGeometry.height}`}
			aria-hidden="true"
		>
			<defs>
				<linearGradient
					id="warp-vector-gradient"
					gradientUnits="userSpaceOnUse"
					x1={warpGeometry.x1}
					y1={warpGeometry.y1}
					x2={warpGeometry.x2}
					y2={warpGeometry.y2}
				>
					<stop offset="0" stop-color="var(--signal-violet)" />
					<stop offset="0.5" stop-color="var(--signal-ion)" />
					<stop offset="1" stop-color="var(--signal-violet)" />
				</linearGradient>
			</defs>
			<line
				class="warp-vector-line"
				x1={warpGeometry.x1}
				y1={warpGeometry.y1}
				x2={warpGeometry.x2}
				y2={warpGeometry.y2}
				stroke="url(#warp-vector-gradient)"
			/>
		</svg>
	{/if}
</div>

<style>
	.board-screen {
		position: relative;
		width: 100%;
		height: 100vh;
		height: 100dvh;
		overflow: hidden;
		padding: 12px;
		background: radial-gradient(ellipse at 50% 45%, #0d1829, var(--background) 72%);
	}
	.board-grid {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 6px;
		width: 100%;
		height: 100%;
	}
	.tile-cell {
		grid-column: var(--col);
		grid-row: var(--row);
		min-width: 0;
		min-height: 0;
	}
	.center-deck {
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		min-width: 0;
		min-height: 0;
		padding: 5px;
	}
	.warp-vector {
		position: absolute;
		inset: 0;
		z-index: 20;
		overflow: visible;
		pointer-events: none;
	}
	.warp-vector-line {
		stroke-width: 3;
		stroke-linecap: round;
		filter: drop-shadow(0 0 8px var(--signal-violet));
		animation: warp-vector var(--motion-warp) ease-in both;
	}
	@keyframes warp-vector {
		0% { opacity: 0; stroke-width: 2; }
		21.333% { opacity: 0.4; stroke-width: 3; }
		30% { opacity: 1; stroke-width: 6; }
		100% { opacity: 0; stroke-width: 2; }
	}
	@media (max-width: 600px) {
		.board-screen {
			height: auto;
			min-height: 100vh;
			overflow: visible;
			padding: 10px;
		}
		.board-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			grid-template-rows: unset;
			grid-auto-rows: auto;
			gap: 8px;
			height: auto;
		}
		.tile-cell {
			grid-column: auto;
			grid-row: auto;
			order: var(--order);
			min-height: 126px;
		}
		.center-deck {
			grid-column: 1 / -1;
			grid-row: auto;
			order: -1;
			padding: 0 0 5px;
		}
	}
	@media (max-width: 390px) {
		.board-screen { padding: 7px; }
		.board-grid { gap: 6px; }
		.tile-cell { min-height: 122px; }
	}
</style>
