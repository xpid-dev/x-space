<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { choreography } from "$lib/stores/choreography.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import Tile from "./Tile.svelte";
	import { RING_SIZE, ringToGrid, type BoardGeometry } from "./geometry";
	import ShipToken from "./ShipToken.svelte";

	let { geometry }: { geometry: BoardGeometry } = $props();

	/** Subtle banking angle for the hop that just landed (heading sign × 6°). */
	function bankFor(tile: number): number {
		const cell = ringToGrid(tile);
		const prev = ringToGrid((tile + RING_SIZE - 1) % RING_SIZE);
		const dx = cell.col - prev.col;
		const dy = cell.row - prev.row;
		if (choreography.phase !== "flight") return 0;
		return (dx !== 0 ? dx : dy) * 6;
	}
</script>

<div
	class="board-root"
	data-board
	data-settled={choreography.settled ? "true" : "false"}
	style="--cell-w: {geometry.cellW}px; --cell-h: {geometry.cellH}px; --token-size: {geometry.tokenSize}px; --hop-ms: {choreography.hopMs}ms;"
>
	<div class="tile-grid">
		<div class="void-atmosphere" aria-hidden="true"></div>
		{#each BOARD as space (space.index)}
			{@const cell = ringToGrid(space.index)}
			<div class="tile-cell" style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1};">
				<Tile space={space} compact={geometry.compact} />
			</div>
		{/each}
	</div>

	{#if choreography.phase === "flight"}
		{@const mover = gameStore.activePlayer}
		{#if mover}
			{@const tile = choreography.viewPos[mover.id] ?? mover.pos}
			{@const center = geometry.cellCenter(tile)}
			{#key choreography.hopNonce}
				<div class="tile-pulse" style="left: {center.x}px; top: {center.y}px" aria-hidden="true"></div>
			{/key}
		{/if}
	{/if}

	{#if choreography.warp}
		{@const from = geometry.cellCenter(choreography.warp.from)}
		{@const to = geometry.cellCenter(choreography.warp.to)}
		{@const dx = to.x - from.x}
		{@const dy = to.y - from.y}
		{@const dist = Math.hypot(dx, dy)}
		{@const angle = (Math.atan2(dy, dx) * 180) / Math.PI}
		<div class="warp-fx" aria-hidden="true">
			<div class="warp-portal" style="left: {from.x}px; top: {from.y}px"></div>
			<div class="warp-portal warp-portal-exit" style="left: {to.x}px; top: {to.y}px"></div>
			<div
				class="warp-streak"
				style="left: {from.x}px; top: {from.y}px; width: {dist}px; transform: rotate({angle}deg);"
			></div>
		</div>
	{/if}

	{#if choreography.grant}
		{@const earth = geometry.cellCenter(0)}
		{#key choreography.grant.nonce}
			<div class="grant-badge" style="left: {earth.x}px; top: {earth.y}px">
				+{choreography.grant.amount} CR
			</div>
		{/key}
	{/if}

	<div class="token-layer">
		{#each gameStore.players as player (player.id)}
			{@const visualPos = choreography.viewPos[player.id] ?? player.pos}
			{@const warping = choreography.warpingPlayerId === player.id}
			{@const anchor = warping && choreography.warp ? choreography.warp.from : visualPos}
			{@const center = geometry.dockCenter(anchor, player.id % 4)}
			{@const arrival =
				choreography.warpArrival && choreography.warpArrival.playerId === player.id
					? choreography.warpArrival.nonce
					: null}
			<ShipToken
				player={player}
				x={center.x}
				y={center.y}
				size={geometry.tokenSize}
				pos={visualPos}
				active={gameStore.activePlayer?.id === player.id}
				trapped={player.inBlackHole}
				capturing={choreography.capturedPlayerId === player.id}
				warping={warping}
				warpArrivalNonce={arrival}
				bank={bankFor(anchor)}
				flying={choreography.phase === "flight"}
				hopMs={choreography.hopMs}
			/>
		{/each}
	</div>
</div>

<style>
	.board-root {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: 6px;
		background:
			radial-gradient(120% 90% at 50% 42%, rgba(75, 225, 255, 0.05) 0%, rgba(6, 10, 19, 0) 55%),
			var(--background);
	}

	.tile-grid {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: 1px;
		padding: 1px;
	}

	/* Reserved center void: faint orbital rings + crosshair so the empty
	   command region reads as instrumented space, not dead black. */
	.void-atmosphere {
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		position: relative;
		z-index: 0;
		pointer-events: none;
		background:
			radial-gradient(circle at 50% 50%, rgba(75, 225, 255, 0.1) 0%, transparent 42%),
			radial-gradient(
				circle at 50% 50%,
				transparent 56%,
				rgba(75, 225, 255, 0.13) 57.5%,
				transparent 59%
			),
			radial-gradient(
				circle at 50% 50%,
				transparent 72%,
				rgba(139, 92, 246, 0.13) 73.5%,
				transparent 75%
			);
	}

	.void-atmosphere::before,
	.void-atmosphere::after {
		content: "";
		position: absolute;
		background: linear-gradient(180deg, transparent, rgba(75, 225, 255, 0.22), transparent);
	}

	.void-atmosphere::before {
		left: 50%;
		top: 14%;
		bottom: 14%;
		width: 1px;
	}

	.void-atmosphere::after {
		top: 50%;
		left: 14%;
		right: 14%;
		height: 1px;
		background: linear-gradient(90deg, transparent, rgba(75, 225, 255, 0.22), transparent);
	}

	.tile-cell {
		min-width: 0;
		min-height: 0;
	}

	/* Desktop hover/selection lift — flattened on narrow screens via media query. */
	@media (hover: hover) and (min-width: 768px) {
		.tile-cell {
			perspective: 700px;
		}
		.tile-cell :global(.tile) {
			transition:
				transform 180ms ease-out,
				box-shadow 180ms ease-out;
		}
		.tile-cell:hover :global(.tile) {
			transform: translateY(-2px) scale(1.015);
			box-shadow:
				inset 0 1px 0 rgba(233, 238, 251, 0.1),
				0 6px 14px rgba(0, 0, 0, 0.55),
				0 0 0 1px color-mix(in srgb, var(--signal-ion) 25%, transparent);
		}
	}

	.token-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.tile-pulse {
		position: absolute;
		width: calc(var(--cell-w) * 0.9);
		height: calc(var(--cell-h) * 0.9);
		transform: translate(-50%, -50%);
		border-radius: 4px;
		border: 1px solid color-mix(in srgb, var(--signal-ion) 65%, transparent);
		background: radial-gradient(
			60% 60% at 50% 50%,
			color-mix(in srgb, var(--signal-ion) 16%, transparent),
			transparent 75%
		);
		animation: tile-pulse-fade calc(var(--hop-ms) * 1.15) ease-out forwards;
		pointer-events: none;
		z-index: 20;
	}

	@keyframes tile-pulse-fade {
		0% {
			opacity: 0.95;
			scale: 0.86;
		}
		100% {
			opacity: 0;
			scale: 1.06;
		}
	}

	.warp-fx {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 25;
	}

	.warp-portal {
		position: absolute;
		width: calc(var(--cell-w) * 0.7);
		height: calc(var(--cell-w) * 0.7);
		transform: translate(-50%, -50%);
		border-radius: 50%;
		border: 2px solid var(--signal-violet);
		box-shadow:
			0 0 14px color-mix(in srgb, var(--signal-violet) 60%, transparent),
			inset 0 0 10px color-mix(in srgb, var(--signal-ion) 35%, transparent);
		animation: portal-spin 700ms linear infinite;
	}

	.warp-portal-exit {
		border-color: var(--signal-ion);
		animation-delay: 120ms;
	}

	@keyframes portal-spin {
		0% {
			transform: translate(-50%, -50%) rotateX(58deg) rotateZ(0deg) scale(0.8);
			opacity: 0.4;
		}
		45% {
			opacity: 1;
		}
		100% {
			transform: translate(-50%, -50%) rotateX(58deg) rotateZ(360deg) scale(1.05);
			opacity: 0.55;
		}
	}

	.warp-streak {
		position: absolute;
		height: 3px;
		margin-top: -1.5px;
		transform-origin: 0 50%;
		border-radius: 2px;
		background: linear-gradient(90deg, var(--signal-violet), var(--signal-ion));
		box-shadow: 0 0 12px color-mix(in srgb, var(--signal-violet) 70%, transparent);
		animation: warp-streak-sweep 480ms cubic-bezier(0.5, 0, 0.6, 1) 140ms both;
	}

	@keyframes warp-streak-sweep {
		0% {
			scale: 0 1;
			opacity: 0;
		}
		30% {
			opacity: 1;
		}
		80% {
			scale: 1 1;
			opacity: 1;
		}
		100% {
			scale: 1 1;
			opacity: 0;
		}
	}

	.grant-badge {
		position: absolute;
		transform: translate(-50%, -50%);
		padding: 3px 8px;
		border-radius: 4px;
		border: 1px solid color-mix(in srgb, var(--signal-mint) 55%, transparent);
		background: color-mix(in srgb, var(--signal-mint) 14%, var(--card));
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 12px;
		letter-spacing: 0.1em;
		white-space: nowrap;
		pointer-events: none;
		z-index: 40;
		animation: grant-drift 650ms ease-out forwards;
	}

	@keyframes grant-drift {
		0% {
			opacity: 0;
			translate: 0 -30%;
		}
		18% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			translate: 0 -190%;
		}
	}
</style>