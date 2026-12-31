<script lang="ts">
	import { browser } from '$app/environment';
	import type { Snippet } from 'svelte';
	import type { GameState, Player } from '$lib/engine/types';
	import { choreography } from '$lib/stores/choreography.svelte';
	import ShipToken from './ShipToken.svelte';
	import SpaceTile from './SpaceTile.svelte';
	import { compactCells, desktopCells, getFlightStyle, visualSpaces } from './layout';

	let { gameState, children }: { gameState: GameState; children: Snippet } = $props();
	let boardElement = $state<HTMLDivElement | null>(null);
	let flightFrameElement = $state<HTMLDivElement | null>(null);
	let flightElement = $state<HTMLDivElement | null>(null);
	let flightStyle = $state('');
	let flightScrolling = $state(false);
	let flightAnimation: Animation | null = null;

	function occupantsFor(position: number) {
		return gameState.players
			.filter((player) => (choreography.positions[player.id] ?? player.position) === position)
			.map((player) => ({ player, settled: choreography.settled[player.id] ?? true }));
	}

	function activePlayerId(): number {
		return gameState.players[gameState.currentPlayerIndex]?.id ?? -1;
	}

	function findPlayer(playerId: number): Player | undefined {
		return gameState.players.find((player) => player.id === playerId);
	}

	$effect(() => {
		const playerId = choreography.flightPlayer;
		const position = choreography.flightPosition;
		if (playerId === null || position === null || !boardElement) {
			flightStyle = '';
			return;
		}
		const update = () => {
			const tile = boardElement?.querySelector<HTMLElement>(`[data-space-tile="${position}"]`);
			if (!tile || !boardElement) return;
			const boardRect = boardElement.getBoundingClientRect();
			const frameRect = window.innerWidth < 600 && flightFrameElement
				? flightFrameElement.getBoundingClientRect()
				: boardRect;
			const dock = tile.querySelector<HTMLElement>('.token-dock') ?? tile;
			const rect = dock.getBoundingClientRect();
			flightStyle = getFlightStyle(frameRect, rect);
		};
		let scrollFrame: number | null = null;
		const onScroll = () => {
			flightScrolling = true;
			update();
			if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
			scrollFrame = requestAnimationFrame(() => {
				scrollFrame = requestAnimationFrame(() => {
					flightScrolling = false;
					scrollFrame = null;
				});
			});
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(boardElement);
		if (flightFrameElement) observer.observe(flightFrameElement);
		const tile = boardElement.querySelector<HTMLElement>(`[data-space-tile="${position}"]`);
		if (tile) observer.observe(tile);
		const ring = boardElement.querySelector<HTMLElement>('.orbital-ring');
		ring?.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', update);
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => {
			if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
			flightScrolling = false;
			observer.disconnect();
			ring?.removeEventListener('scroll', onScroll);
			window.removeEventListener('resize', update);
			window.removeEventListener('scroll', onScroll);
		};
	});

	$effect(() => {
		if (!browser || window.innerWidth >= 600) return;
		const playerId = choreography.flightPlayer;
		const position = choreography.flightPosition;
		if (playerId === null || position === null) return;
		const tile = document.querySelector<HTMLElement>(`[data-space-tile="${position}"]`);
		if (!tile) return;
		const rect = tile.getBoundingClientRect();
		const frameRect = flightFrameElement?.getBoundingClientRect();
		const top = frameRect?.top ?? 0;
		const bottom = frameRect?.bottom ?? window.innerHeight;
		if (rect.top < top + 8 || rect.bottom > bottom - 8) {
			tile.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
		}
	});

	$effect(() => {
		if (!browser || window.innerWidth >= 600 || choreography.flightPlayer !== null) return;
		const playerId = activePlayerId();
		const position = choreography.positions[playerId];
		if (position === undefined) return;
		const tile = document.querySelector<HTMLElement>(`[data-space-tile="${position}"]`);
		tile?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
	});

	$effect(() => {
		const element = flightElement;
		const animationId = choreography.flightAnimationId;
		const kind = choreography.flightKind;
		if (!element || animationId === 0) return;
		flightAnimation?.cancel();
		const frames = kind === 'warp'
			? [
				{ transform: 'translateZ(0) rotate(0deg) scale(1)' },
				{ transform: 'translateZ(70px) rotate(180deg) scale(.62)', offset: 0.5 },
				{ transform: 'translateZ(0) rotate(360deg) scale(1)' },
			]
			: kind === 'capture'
				? [
					{ transform: 'translate(18px, -12px) translateZ(34px) rotate(0deg) scale(1.12)' },
					{ transform: 'translate(-14px, 10px) translateZ(20px) rotate(240deg) scale(.82)', offset: 0.35 },
					{ transform: 'translate(10px, 8px) translateZ(8px) rotate(480deg) scale(.58)', offset: 0.7 },
					{ transform: 'translate(0, 0) translateZ(-18px) rotate(720deg) scale(.32)' },
				]
				: [
					{ transform: 'translateZ(0) translateY(0) rotate(0deg) scale(1)' },
					{ transform: 'translateZ(34px) translateY(-8px) rotate(-7deg) scale(1.12)', offset: 0.45 },
					{ transform: 'translateZ(0) translateY(0) rotate(0deg) scale(1)' },
				];
		flightAnimation = element.animate(frames, {
			duration: choreography.flightDuration,
			easing: 'ease-in-out',
		});
		return () => flightAnimation?.cancel();
	});
</script>

<div class="board-viewport" bind:this={boardElement}>
	<div class="board-grid" aria-label="28-sector orbital star chart">
		<div class="ring-frame" bind:this={flightFrameElement}>
			<div class="orbital-ring" role="grid" aria-label="Orbital sectors" tabindex="0">
				{#each visualSpaces as space (space.position)}
					{@const cell = desktopCells[space.position] ?? { row: 0, column: 0 }}
					{@const compactCell = compactCells[space.position] ?? { row: 0, column: 0 }}
					<div
						class="board-cell"
						role="row"
						style={`--cell-row: ${cell.row}; --cell-column: ${cell.column}; --compact-row: ${compactCell.row}; --compact-column: ${compactCell.column};`}
					>
						<SpaceTile
							{space}
							occupants={occupantsFor(space.position)}
							activePlayerId={activePlayerId()}
							flightPlayer={choreography.flightPlayer}
							special={choreography.special}
							warpExit={choreography.warpExit}
							earthPulse={choreography.earthPulse}
							arrivalPulse={choreography.arrivalPulse}
						/>
					</div>
				{/each}
			</div>
			{#if choreography.flightPlayer !== null && choreography.flightPosition !== null}
				{@const flightPlayer = findPlayer(choreography.flightPlayer)}
				{#if flightPlayer}
					<div
						bind:this={flightElement}
						class="flight-token"
						class:capture={choreography.flightKind === 'capture'}
						class:scrolling={flightScrolling}
						style={`${flightStyle} --flight-duration: ${choreography.flightTransitionDuration}ms`}
						data-player-id={flightPlayer.id}
						data-position={choreography.flightPosition}
						data-settled="false"
					>
						<ShipToken
							hull={flightPlayer.hull}
							color={flightPlayer.livery}
							label={`${flightPlayer.name} ${flightPlayer.hull} ship in flight`}
							active
						/>
					</div>
				{/if}
			{/if}
		</div>
		<div class="center-deck-slot">
			{@render children()}
		</div>
	</div>
</div>

<style>
	.board-viewport {
		position: relative;
		width: 100%;
		min-height: 100dvh;
		perspective: 1100px;
	}
	.board-cell > :global(.space-tile) { height: 100%; }
	.board-grid {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 5px;
		width: 100%;
		height: 100dvh;
		padding: 5px;
		background:
			radial-gradient(circle at 50% 45%, rgb(75 225 255 / 5%), transparent 42%),
			linear-gradient(rgb(27 37 55 / 22%) 1px, transparent 1px),
			linear-gradient(90deg, rgb(27 37 55 / 22%) 1px, transparent 1px),
			var(--background);
		background-size: auto, 32px 32px, 32px 32px, auto;
	}
	.ring-frame { display: contents; }
	.orbital-ring { display: contents; }
	.board-cell {
		grid-row: var(--cell-row);
		grid-column: var(--cell-column);
		min-width: 0;
		min-height: 0;
	}
	.center-deck-slot {
		display: grid;
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		align-items: center;
		min-width: 0;
		min-height: 0;
		padding: 8px;
	}
	.flight-token {
		position: absolute;
		z-index: 50;
		pointer-events: none;
		transform-style: preserve-3d;
		transition: left var(--flight-duration) linear, top var(--flight-duration) linear;
		filter: drop-shadow(0 8px 8px rgb(0 0 0 / 65%));
	}
	.flight-token.scrolling { transition: none; }
	.flight-token.capture { filter: drop-shadow(0 0 12px var(--corner-blackhole)); }
	@media (max-width: 599px) {
		.board-viewport { height: 100dvh; min-height: 100dvh; overflow: hidden; perspective: none; }
		.board-grid {
			display: flex;
			flex-direction: column;
			height: 100dvh;
			min-height: 0;
			gap: 0;
			padding: 4px;
			overflow: hidden;
		}
		.ring-frame {
			display: block;
			position: relative;
			flex: 1;
			min-width: 0;
			min-height: 0;
			overflow: hidden;
		}
		.orbital-ring {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			grid-template-rows: repeat(12, minmax(124px, auto));
			align-content: start;
			height: 100%;
			min-height: 0;
			overflow-y: auto;
			gap: 4px;
			width: 100%;
			scrollbar-width: thin;
		}
		.board-cell {
			grid-row: var(--compact-row);
			grid-column: var(--compact-column);
			min-height: 124px;
		}
		.center-deck-slot {
			order: -1;
			display: block;
			flex: none;
			width: 100%;
			padding: 6px 4px 10px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.flight-token { transition: none; }
	}
</style>
