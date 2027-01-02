<script lang="ts">
	import type { ActiveEffect, ChoreographyPhase } from '$lib/components/motion/choreography';
	import { BOARD } from '$lib/engine/board';
	import { rentFor } from '$lib/engine/economy';
	import { isPurchasableIndex } from '$lib/engine/holdings';
	import type { GameState, Holding, Player, SpaceIndex } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';
	import SpaceTile from './SpaceTile.svelte';
	import SpaceBackdrop from './SpaceBackdrop.svelte';
	import EffectLayer from './EffectLayer.svelte';
	import {
		desktopCoordinate,
		MOBILE_COLUMNS,
		MOBILE_ROWS,
		mobileCoordinate,
		type Coordinate,
	} from './geometry';

	let {
		game,
		activePlayerId,
		movingPlayerId = null,
		capturingPlayerId = null,
		movingDuration = 160,
		hopKey = 0,
		effects = [],
		arrivalSpace = null,
		arrivalKey = 0,
		choreography = 'settled',
		enhanced = false,
		animationsEnabled = true,
		motionScale = 1,
		backdropActive = true,
	}: {
		game: GameState;
		activePlayerId: number | null;
		movingPlayerId?: number | null;
		capturingPlayerId?: number | null;
		movingDuration?: number;
		hopKey?: number;
		effects?: ActiveEffect[];
		arrivalSpace?: SpaceIndex | null;
		arrivalKey?: number;
		choreography?: ChoreographyPhase;
		enhanced?: boolean;
		animationsEnabled?: boolean;
		motionScale?: number;
		backdropActive?: boolean;
	} = $props();

	function holdingFor(state: GameState, index: SpaceIndex): Holding | undefined {
		return isPurchasableIndex(index) ? state.holdings[index] : undefined;
	}

	function ownerFor(state: GameState, index: SpaceIndex): Player | undefined {
		const holding = holdingFor(state, index);
		if (holding?.status !== 'owned') return undefined;
		return state.players.find((player) => player.id === holding.ownerId);
	}

	function rentForTile(state: GameState, index: SpaceIndex): number {
		return isPurchasableIndex(index) ? rentFor(state.holdings, index, state.round) : 0;
	}

	const tiles = BOARD.map((space) => ({
		space,
		desktop: desktopCoordinate(space.index),
		mobile: mobileCoordinate(space.index),
	}));

	function layoutStyle(desktop: Coordinate, mobile: Coordinate): string {
		return `--desktop-col: ${desktop.col + 1};--desktop-row: ${desktop.row + 1};--mobile-col: ${mobile.col + 1};--mobile-row: ${mobile.row + 1}`;
	}

	function capturingFor(player: Player): boolean {
		return player.id === capturingPlayerId && effects.some((effect) => effect.kind === 'capture' && effect.playerId === player.id);
	}

	function fleetStyle(player: Player): string {
		const desktop = desktopCoordinate(player.position);
		const mobile = mobileCoordinate(player.position);
		const duration = player.id === movingPlayerId ? movingDuration : 160;
		return [
			`--fleet-x: ${desktop.col * 12.5}%`,
			`--fleet-y: ${desktop.row * 12.5}%`,
			`--fleet-x-gap: ${desktop.col * 0.75}px`,
			`--fleet-y-gap: ${desktop.row * 0.75}px`,
			`--mobile-fleet-x: ${mobile.col * (100 / MOBILE_COLUMNS)}%`,
			`--mobile-fleet-width: calc((100% - ${MOBILE_COLUMNS - 1}px) / ${MOBILE_COLUMNS})`,
			`--mobile-fleet-y: ${mobile.row * (100 / MOBILE_ROWS)}%`,
			`--mobile-fleet-x-gap: ${mobile.col * (1 / MOBILE_COLUMNS)}px`,
			`--mobile-fleet-y-gap: ${mobile.row * (1 / MOBILE_ROWS)}px`,
			`--dock-col: ${player.id % 2 + 1}`,
			`--dock-row: ${Math.floor(player.id / 2) + 1}`,
			`--flight-duration: ${duration}ms`,
		].join(';');
	}
</script>

<section
	class="board"
	class:enhanced
	data-board="tactical"
	data-choreography={choreography}
	data-graphics-mode={enhanced ? 'enhanced' : 'classic'}
	data-motion={animationsEnabled ? 'enabled' : 'disabled'}
	aria-label="Tactical star chart"
>
	{#if enhanced && animationsEnabled && backdropActive}<SpaceBackdrop />{/if}
	<div class="board-grid">
		{#each tiles as tile (tile.space.index)}
			<SpaceTile
				space={tile.space}
				layoutStyle={layoutStyle(tile.desktop, tile.mobile)}
				{effects}
				{arrivalSpace}
				{arrivalKey}
				holding={holdingFor(game, tile.space.index)}
				holdings={game.holdings}
				owner={ownerFor(game, tile.space.index)}
				rent={rentForTile(game, tile.space.index)}
				round={game.round}
				{enhanced}
				{motionScale}
			/>
		{/each}
	</div>
	{#if enhanced && animationsEnabled}<EffectLayer {effects} {motionScale} />{/if}
	<div class="fleet-layer" aria-label="Fleet positions">
		{#each game.players as player (player.id)}
			<div class="fleet-slot" data-player={player.id} data-space={player.position} style={fleetStyle(player)}>
				<div class="fleet-dock">
					<ShipToken
						{player}
						space={player.position}
						active={player.id === activePlayerId}
						moving={player.id === movingPlayerId}
						{hopKey}
						{enhanced}
						trapped={player.inBlackHole}
						capturing={capturingFor(player)}
						duration={player.id === movingPlayerId ? movingDuration : 160}
						{motionScale}
					/>
				</div>
			</div>
		{/each}
	</div>
	<div class="board-reticle" aria-hidden="true"><span></span><span></span></div>
</section>

<style>
	.board {
		position: relative;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		isolation: isolate;
		background:
			radial-gradient(circle at 50% 45%, rgb(75 225 255 / 5%), transparent 34%),
			radial-gradient(circle at 15% 20%, rgb(143 123 255 / 7%), transparent 25%),
			var(--background);
		box-shadow: inset 0 0 70px rgb(0 0 0 / 45%), 0 12px 35px rgb(0 0 0 / 35%);
	}
	.board.enhanced .board-grid, .board.enhanced .fleet-layer, .board.enhanced :global(.effect-layer), .board.enhanced .board-reticle {
		transform: perspective(1200px) rotateX(.7deg);
		transform-style: preserve-3d;
	}
	.board.enhanced :global(.space-tile) { transition: transform 180ms ease; }
	.board.enhanced :global(.space-tile:hover) { transform: translateZ(8px); }
	.board-grid {
		position: absolute;
		inset: 9px;
		z-index: 1;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 6px;
	}
	.fleet-layer {
		position: absolute;
		inset: 9px;
		z-index: 4;
		pointer-events: none;
		transform-style: preserve-3d;
	}
	.fleet-slot {
		position: absolute;
		left: calc(var(--fleet-x) + var(--fleet-x-gap));
		top: calc(var(--fleet-y) + var(--fleet-y-gap));
		width: calc(12.5% - 5.25px);
		height: calc(12.5% - 5.25px);
		transform-style: preserve-3d;
		transition: none;
	}
	.board:not([data-choreography='settled']) .fleet-slot {
		transition: left var(--flight-duration) cubic-bezier(.2, .75, .25, 1), top var(--flight-duration) cubic-bezier(.2, .75, .25, 1);
	}
	.fleet-dock {
		position: absolute;
		right: 7px;
		bottom: 5px;
		left: 7px;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 1px;
		height: 40px;
		padding: 2px;
		border: 1px solid transparent;
	}
	.fleet-dock :global(.ship-token) { grid-column: var(--dock-col); grid-row: var(--dock-row); }
	.board-reticle {
		position: absolute;
		inset: 25%;
		z-index: 2;
		pointer-events: none;
		opacity: .22;
	}
	.board-reticle span {
		position: absolute;
		inset: 0;
		border: 1px solid var(--signal-ion);
		border-radius: 50%;
	}
	.board-reticle span:last-child { inset: 15%; border-style: dashed; }
	@media (max-width: 639px) {
		.board { order: 4; height: clamp(616px, calc(100dvh - 190px), 672px); min-height: 0; max-height: none; overflow: hidden; }
		.board-grid {
			position: relative;
			inset: auto;
			height: 100%;
			padding: 0;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			grid-template-rows: repeat(14, minmax(44px, 1fr));
			gap: 0;
		}
		.fleet-layer { inset: 0; }
		.fleet-slot {
			left: var(--mobile-fleet-x);
			top: var(--mobile-fleet-y);
			width: calc(100% / 2);
			height: calc(100% / 14);
		}
		.fleet-dock { top: 12px; right: 3px; bottom: auto; left: auto; width: 32px; height: 32px; padding: 0; border-color: transparent; border-radius: 3px; background: transparent; transform: none; transform-style: preserve-3d; }
		.board-reticle { display: none; }
		.board.enhanced .board-grid, .board.enhanced .fleet-layer, .board.enhanced :global(.effect-layer), .board.enhanced .board-reticle { transform: none; }
		.board.enhanced :global(.space-tile:hover) { transform: none; }
	}
	@media (prefers-reduced-motion: reduce) {
		.fleet-slot { transition: none; }
	}
</style>
