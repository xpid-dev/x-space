<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { BOARD } from '$lib/engine/board';
	import { MOTION, type FlightEffect, type FlightMode } from '$lib/choreography';
	import type { Player } from '$lib/engine/types';
	import BoardTile from './BoardTile.svelte';
	import ShipToken from './ShipToken.svelte';

	interface Props {
		players: readonly Player[];
		positions: readonly number[];
		activePlayerId: number;
		animating: boolean;
		reducedMotion: boolean;
		flightPlayerId?: number | null;
		flightMode?: FlightMode;
		flightDuration?: number;
		effect?: FlightEffect | null;
		flyby?: boolean;
		flybyDuration?: number;
		children: Snippet;
	}

	let {
		players,
		positions,
		activePlayerId,
		animating,
		reducedMotion,
		flightPlayerId = null,
		flightMode = null,
		flightDuration = 160,
		effect = null,
		flyby = false,
		flybyDuration = MOTION.flyby,
		children,
	}: Props = $props();

	const mobile = new MediaQuery('(max-width: 700px)');
	let displayPlayers = $derived(
		players.map((player, index) => ({
			...player,
			position: positions[index] ?? player.position,
		})),
	);

	interface Coordinate {
		x: number;
		y: number;
	}

	function desktopCoordinate(index: number): Coordinate {
		if (index === 0) return { x: 7, y: 7 };
		if (index <= 7) return { x: 7 - index, y: 7 };
		if (index <= 14) return { x: 0, y: 14 - index };
		if (index <= 21) return { x: index - 14, y: 0 };
		return { x: 7, y: index - 21 };
	}

	function mobileCoordinate(index: number): Coordinate {
		const column = index < 14 ? 1 : 0;
		const step = index % 14;
		// Clockwise serpent: down the right rail, up the left, then 27 → 00 across the top.
		return { x: column, y: column === 1 ? step : 13 - step };
	}

	function tileLayout(index: number): string {
		const desktop = desktopCoordinate(index);
		const phone = mobileCoordinate(index);
		return `--desktop-x:${desktop.x + 1};--desktop-y:${desktop.y + 1};--mobile-x:${phone.x + 1};--mobile-y:${phone.y + 1}`;
	}

	function tokenStyle(position: number, playerId: number): string {
		const slotColumn = playerId % 2;
		const slotRow = Math.floor(playerId / 2) % 2;
		if (mobile.current) {
			const coordinate = mobileCoordinate(position);
			const right = ((coordinate.x + 1) / 2) * 100;
			const centerY = ((coordinate.y + 0.5) / 14) * 100;
			const dockOffset = slotColumn === 0 ? 40 : 16;
			const yOffset = slotRow === 0 ? -12 : 12;
			return `left:calc(${right}% - ${dockOffset}px);top:calc(${centerY}% + ${yOffset}px)`;
		}
		const coordinate = desktopCoordinate(position);
		const centerX = ((coordinate.x + 0.5) / 8) * 100;
		const bottom = ((coordinate.y + 1) / 8) * 100;
		const xOffset = slotColumn === 0 ? -12 : 12;
		const yOffset = slotRow === 0 ? 42 : 18;
		return `left:calc(${centerX}% + ${xOffset}px);top:calc(${bottom}% - ${yOffset}px)`;
	}
</script>

<div class="board-shell">
	{#if mobile.current}
		<div class="command-deck-slot mobile-deck">{@render children()}</div>
	{/if}
	<!-- Keyboard focus is intentional so arrow keys can scroll the orbital ring. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="board-scroll"
		role="region"
		aria-label="Orbital sector ring"
		tabindex={mobile.current ? 0 : undefined}
	>
	<div
		class={`board-ring${mobile.current ? ' is-mobile' : ''}`}
		data-board-settled={animating ? 'false' : 'true'}
	>
		{#each BOARD as space (space.index)}
			<BoardTile
				{space}
				players={displayPlayers.filter((player) => player.position === space.index)}
				{activePlayerId}
				layoutStyle={tileLayout(space.index)}
				effect={effect?.entry === space.index ? effect.type : null}
				effectPhase={effect?.entry === space.index ? effect.phase : null}
				exitEffect={effect?.exit === space.index && effect.phase === 'post' && effect.type === 'warp'
					? 'warp'
					: null}
				flyby={flyby && space.index === 0}
				flightDuration={flightDuration}
				flybyDuration={flybyDuration}
			/>
		{/each}
		<div class="token-layer" aria-label="Fleet ship positions">
			{#each displayPlayers as player (player.id)}
				<ShipToken
					fleet={player.fleet}
					playerId={player.id}
					label={`${player.name}, sector ${player.position}`}
					position={player.position}
					active={player.id === activePlayerId}
					flight={flightPlayerId === player.id ? flightMode : null}
					duration={flightDuration}
					{reducedMotion}
					trapped={player.blackHole.status === 'trapped' &&
						(!animating || flightPlayerId !== player.id)}
					settled={!animating}
					overlay
					style={tokenStyle(player.position, player.id)}
				/>
			{/each}
		</div>
		{#if !mobile.current}
			<div class="command-deck-slot">{@render children()}</div>
		{/if}
	</div>
	</div>
</div>

<style>
	.board-shell {
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.board-scroll {
		flex: 1;
		height: 100%;
		min-height: 0;
	}
	.board-ring {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		width: 100%;
		height: 100%;
		min-height: 0;
		perspective: 1200px;
	}
	.board-ring :global(.board-tile) {
		grid-column: var(--desktop-x);
		grid-row: var(--desktop-y);
	}
	.board-ring.is-mobile {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(14, 72px);
		height: auto;
		min-height: 0;
		perspective: none;
	}
	.board-ring.is-mobile :global(.board-tile) {
		grid-column: var(--mobile-x);
		grid-row: var(--mobile-y);
	}
	.token-layer {
		position: absolute;
		inset: 0;
		z-index: 7;
		pointer-events: none;
	}
	.command-deck-slot {
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		display: flex;
		align-items: stretch;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		padding: 12px;
	}
	.board-shell {
		display: flex;
		flex-direction: column;
	}
	@media (max-width: 700px) {
		.board-scroll { overflow-y: auto; overscroll-behavior: contain; }
	}
	.mobile-deck {
		display: block;
		flex: none;
		max-height: 54dvh;
		overflow-y: auto;
		margin: 0 0 12px;
		padding: 0;
	}
</style>
