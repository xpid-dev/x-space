<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { EffectKind, FlightFrame, MotionPhase } from '$lib/choreography/types';
	import { BOARD } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import FlightLayer from './FlightLayer.svelte';
	import SpaceTile from './SpaceTile.svelte';

	let {
		gameState,
		activePlayerId,
		motion = 'idle',
		flight = null,
		effect = 'none',
		effectIndex = null,
		effectTargetIndex = null,
		effectTargetActive = false,
		earthPulse = false,
		children,
	}: {
		gameState: GameState;
		activePlayerId?: string;
		motion?: MotionPhase;
		flight?: FlightFrame | null;
		effect?: EffectKind;
		effectIndex?: number | null;
		effectTargetIndex?: number | null;
		effectTargetActive?: boolean;
		earthPulse?: boolean;
		children?: Snippet;
	} = $props();

	let boardElement = $state<HTMLDivElement | undefined>(undefined);

	// View-layer coordinates preserve the rules ring while allowing rectangular cells.
	const RING_COORDINATES = [
		{ row: 8, column: 8 }, { row: 8, column: 7 }, { row: 8, column: 6 }, { row: 8, column: 5 },
		{ row: 8, column: 4 }, { row: 8, column: 3 }, { row: 8, column: 2 }, { row: 8, column: 1 },
		{ row: 7, column: 1 }, { row: 6, column: 1 }, { row: 5, column: 1 }, { row: 4, column: 1 },
		{ row: 3, column: 1 }, { row: 2, column: 1 }, { row: 1, column: 1 }, { row: 1, column: 2 },
		{ row: 1, column: 3 }, { row: 1, column: 4 }, { row: 1, column: 5 }, { row: 1, column: 6 },
		{ row: 1, column: 7 }, { row: 1, column: 8 }, { row: 2, column: 8 }, { row: 3, column: 8 },
		{ row: 4, column: 8 }, { row: 5, column: 8 }, { row: 6, column: 8 }, { row: 7, column: 8 },
	] as const;

	function mobileCoordinate(index: number): { row: number; column: number } {
		const row = Math.floor(index / 4) + 1;
		const offset = index % 4;
		return { row, column: row % 2 === 0 ? 4 - offset : offset + 1 };
	}

	function cellStyle(index: number): string {
		const coordinate = RING_COORDINATES[index];
		if (!coordinate) throw new RangeError(`Missing board coordinate for sector ${index}`);
		const mobile = mobileCoordinate(index);
		return `--row: ${coordinate.row}; --column: ${coordinate.column}; --mobile-row: ${mobile.row}; --mobile-column: ${mobile.column}`;
	}

	function warpPoint(index: number, mobile: boolean): { x: number; y: number } {
		const coordinate = mobile ? mobileCoordinate(index) : RING_COORDINATES[index];
		if (!coordinate) throw new RangeError(`Missing warp coordinate for sector ${index}`);
		return { x: coordinate.column - 0.5, y: coordinate.row - 0.5 };
	}

	function warpLine(mobile: boolean): { x1: number; y1: number; x2: number; y2: number } | null {
		if (effect !== 'warp' || effectIndex === null || effectTargetIndex === null) return null;
		const from = warpPoint(effectIndex, mobile);
		const to = warpPoint(effectTargetIndex, mobile);
		return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
	}

	const desktopWarp = $derived(warpLine(false));
	const mobileWarp = $derived(warpLine(true));
</script>

<section class="board-frame" aria-label="Tactical star chart">
	<div class="board-grid" data-testid="board" bind:this={boardElement}>
		<div class="tiles-layer">
		<div class="board-tiles">
			{#each BOARD as space (space.index)}
				<div class="grid-cell" style={cellStyle(space.index)}>
					<SpaceTile
						{space}
						players={gameState.players}
						{activePlayerId}
						{effect}
						{effectIndex}
						{effectTargetIndex}
						{effectTargetActive}
						{earthPulse}
					/>
				</div>
			{/each}
		</div>
		{#if desktopWarp}
			<svg class="warp-overlay warp-desktop" viewBox="0 0 8 8" preserveAspectRatio="none" aria-hidden="true">
				<line class="warp-line" pathLength="1" x1={desktopWarp.x1} y1={desktopWarp.y1} x2={desktopWarp.x2} y2={desktopWarp.y2} />
				<line class="warp-line-core" pathLength="1" x1={desktopWarp.x1} y1={desktopWarp.y1} x2={desktopWarp.x2} y2={desktopWarp.y2} />
				<circle class="warp-port" cx={desktopWarp.x1} cy={desktopWarp.y1} r=".18" />
			</svg>
		{/if}
		{#if mobileWarp}
			<svg class="warp-overlay warp-mobile" viewBox="0 0 4 7" preserveAspectRatio="none" aria-hidden="true">
				<line class="warp-line" pathLength="1" x1={mobileWarp.x1} y1={mobileWarp.y1} x2={mobileWarp.x2} y2={mobileWarp.y2} />
				<line class="warp-line-core" pathLength="1" x1={mobileWarp.x1} y1={mobileWarp.y1} x2={mobileWarp.x2} y2={mobileWarp.y2} />
				<circle class="warp-port" cx={mobileWarp.x1} cy={mobileWarp.y1} r=".18" />
			</svg>
		{/if}
		</div>
		<FlightLayer board={boardElement} gameState={gameState} {activePlayerId} {motion} {flight} />
		<div class="command-deck-slot">
			{@render children?.()}
		</div>
	</div>
</section>

<style>
	.board-frame {
		position: relative;
		height: 100%;
		min-height: 0;
		padding: 8px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background:
			radial-gradient(circle at 50% 45%, rgb(75 225 255 / 5%), transparent 42%),
			linear-gradient(135deg, rgb(17 27 47 / 70%), rgb(6 10 19 / 95%));
		box-shadow: inset 0 1px rgb(233 238 251 / 6%), 0 12px 35px rgb(0 0 0 / 35%);
	}
	.board-frame::before, .board-frame::after { content: ''; position: absolute; width: 22px; height: 22px; pointer-events: none; }
	.board-frame::before { top: 4px; left: 4px; border-top: 1px solid var(--primary); border-left: 1px solid var(--primary); }
	.board-frame::after { right: 4px; bottom: 4px; border-right: 1px solid var(--primary); border-bottom: 1px solid var(--primary); }
	.board-grid { position: relative; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(8, minmax(0, 1fr)); gap: 5px; height: 100%; min-height: 0; perspective: 1200px; transform-style: preserve-3d; }
	.tiles-layer { display: contents; }
	.board-tiles { display: contents; }
	.warp-overlay { position: absolute; inset: 0; z-index: 4; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
	.warp-mobile { display: none; }
	.warp-line, .warp-line-core { stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: warp-line 750ms ease-in both; }
	.warp-line { stroke: var(--signal-violet); stroke-width: .09; filter: drop-shadow(0 0 5px var(--signal-violet)); }
	.warp-line-core { stroke: var(--primary); stroke-width: .025; }
	.warp-port { fill: none; stroke: var(--signal-violet); stroke-width: .045; animation: warp-port 750ms ease-out both; }
	@keyframes warp-line { 0% { opacity: 0; stroke-dashoffset: 1; } 35% { opacity: 1; stroke-dashoffset: 0; } 75% { opacity: 1; stroke-dashoffset: 0; } 100% { opacity: 0; stroke-dashoffset: 0; } }
	@keyframes warp-port { from { opacity: 0; } 35% { opacity: 1; } to { opacity: 0; } }
	.grid-cell { grid-row: var(--row); grid-column: var(--column); min-width: 0; min-height: 0; }
	.command-deck-slot { grid-row: 2 / 8; grid-column: 2 / 8; z-index: 2; min-width: 0; min-height: 0; }
	@media (max-width: 700px) {
		.board-frame { height: auto; padding: 6px; }
		.board-grid { display: flex; flex-direction: column; gap: 8px; height: auto; perspective: none; }
		.tiles-layer { position: relative; display: block; }
		.warp-desktop { display: none; }
		.warp-mobile { display: block; }
		.board-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
		.grid-cell { grid-row: var(--mobile-row); grid-column: var(--mobile-column); min-height: 112px; }
		.command-deck-slot { order: -1; width: 100%; }
	}
	@media (prefers-reduced-motion: reduce) {
		.board-grid { perspective: none; }
		.warp-overlay { display: none; }
	}
</style>
