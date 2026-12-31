<script lang="ts">
	import { MediaQuery } from "svelte/reactivity";
	import { BOARD } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import BoardTile from "./BoardTile.svelte";
	import type { ChoreographyFrame } from "./choreography";
	import { boardCoordinate, mobileBoardCoordinate, warpGeometryFor } from "./geometry";

	let {
		state,
		frame,
		choreographing = false,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		state: GameState;
		frame: ChoreographyFrame;
		choreographing?: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const mobileViewport = new MediaQuery("(max-width: 640px)");
	const activePlayerId = $derived(state.players[state.currentPlayerIndex]?.id ?? null);
	const warp = $derived(state.receipt?.warp ?? null);
	const warpGeometry = $derived.by(() =>
		warp ? warpGeometryFor(warp, mobileViewport.current) : null,
	);
</script>

<section
	class="game-screen"
	data-screen="board"
	data-choreography={choreographing ? "active" : "idle"}
	data-phase={state.phase}
>
	<header class="board-topline">
		<div class="brand-lockup compact">
			<span class="brand-mark" aria-hidden="true"></span>
			<div><strong>SPACE MONOPOLY</strong><span>ORBITAL FLIGHT DECK</span></div>
		</div>
		<div class="ring-status">
			<span class="status-dot"></span>
			{#if frame.earthAmount !== null}
				<strong class="earth-flyby">+{frame.earthAmount} CR · EARTH FLYBY</strong>
			{:else}
				<span>CLOCKWISE FLIGHT PATH · 28 SECTORS</span>
			{/if}
		</div>
	</header>

	<div class="board-grid">
		{#each BOARD as space (space.index)}
			<div
				class="board-cell"
				style={`--grid-column: ${boardCoordinate(space.index).column}; --grid-row: ${boardCoordinate(space.index).row}; --mobile-grid-column: ${mobileBoardCoordinate(space.index).column}; --mobile-grid-row: ${mobileBoardCoordinate(space.index).row}`}
			>
				<BoardTile {space} players={state.players} {frame} {activePlayerId} />
			</div>
		{/each}

		<CommandDeck
			{state}
			{frame}
			dice={frame.dice}
			tumbling={frame.tumbling}
			{choreographing}
			{onRoll}
			{onEndTurn}
			{onPayEscape}
			{onNewGame}
		/>

		{#if frame.effect === "warp" && warpGeometry && warp}
			<svg
				class="warp-overlay"
				viewBox={warpGeometry.viewBox}
				preserveAspectRatio="none"
				aria-hidden="true"
				data-warp-from={warp.from}
				data-warp-to={warp.to}
			>
				<line
					class="warp-streak warp-streak-glow"
					x1={warpGeometry.from.x}
					y1={warpGeometry.from.y}
					x2={warpGeometry.to.x}
					y2={warpGeometry.to.y}
					pathLength="1"
				/>
				<line
					class="warp-streak warp-streak-core"
					x1={warpGeometry.from.x}
					y1={warpGeometry.from.y}
					x2={warpGeometry.to.x}
					y2={warpGeometry.to.y}
					pathLength="1"
				/>
				<circle
					class="warp-ring warp-ring-one"
					cx={warpGeometry.from.x}
					cy={warpGeometry.from.y}
					r="34"
				/>
				<circle
					class="warp-ring warp-ring-two"
					cx={warpGeometry.to.x}
					cy={warpGeometry.to.y}
					r="34"
				/>
			</svg>
		{/if}
	</div>
</section>
