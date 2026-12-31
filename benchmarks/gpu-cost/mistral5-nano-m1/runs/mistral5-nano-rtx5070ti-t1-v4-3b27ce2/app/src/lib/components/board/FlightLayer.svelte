<script lang="ts">
	import { tick } from 'svelte';
	import type { FlightFrame, MotionPhase } from '$lib/choreography/types';
	import type { GameState, Player } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';

	let {
		board,
		gameState,
		activePlayerId,
		motion,
		flight,
	}: {
		board: HTMLDivElement | undefined;
		gameState: GameState;
		activePlayerId?: string;
		motion: MotionPhase;
		flight: FlightFrame | null;
	} = $props();

	let tokenElements = $state<Record<string, HTMLElement>>({});
	let syncVersion = 0;

	interface Point {
		x: number;
		y: number;
	}

	function transform(point: Point): string {
		return `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
	}

	function dockSlotAt(
		boardElement: HTMLDivElement,
		position: number,
		slot: number,
	): HTMLElement | null {
		return boardElement.querySelector<HTMLElement>(
			`[data-space-index="${position}"] [data-player-slot="${slot}"]`,
		);
	}

	function pointAt(
		boardElement: HTMLDivElement,
		boardRect: DOMRect,
		position: number,
		slot: number,
	): Point | null {
		const dockSlot = dockSlotAt(boardElement, position, slot);
		if (!dockSlot) return null;
		const rect = dockSlot.getBoundingClientRect();
		return {
			x: rect.left - boardRect.left + rect.width / 2,
			y: rect.top - boardRect.top + rect.height / 2,
		};
	}

	function syncPositions(
		boardElement: HTMLDivElement,
		players: readonly Player[],
		currentFlight: FlightFrame | null,
	): void {
		if (!boardElement.isConnected) return;
		const layer = boardElement.querySelector<HTMLElement>('[data-testid="flight-layer"]');
		players.forEach((player, slot) => {
			const element = tokenElements[player.id];
			const dockSlot = dockSlotAt(boardElement, player.position, slot);
			if (!element || !dockSlot) return;
			if (currentFlight?.playerId === player.id) {
				if (layer && element.parentElement !== layer) layer.appendChild(element);
				element.classList.remove('docked');
				return;
			}
			if (element.parentElement !== dockSlot) dockSlot.appendChild(element);
			element.classList.add('docked');
			element.style.transform = '';
		});
	}

	$effect(() => {
		const boardElement = board;
		if (!boardElement) return;
		const players = gameState.players.map((player) => ({ ...player }));
		const currentFlight = flight;
		const version = ++syncVersion;
		void tick().then(() => {
			if (version === syncVersion) syncPositions(boardElement, players, currentFlight);
		});
	});

	$effect(() => {
		const id = flight?.id;
		const boardElement = board;
		if (id === undefined || !boardElement || !flight) return;
		const frame = flight;
		let cancelled = false;
		let animation: Animation | undefined;
		void tick().then(() => {
			if (cancelled) return;
			const element = tokenElements[frame.playerId];
			if (!element) return;
			const layer = boardElement.querySelector<HTMLElement>('[data-testid="flight-layer"]');
			if (layer && element.parentElement !== layer) layer.appendChild(element);
			element.classList.remove('docked');
			const boardRect = boardElement.getBoundingClientRect();
			const slot = gameState.players.findIndex((player) => player.id === frame.playerId);
			const points = frame.points.map((point) =>
				pointAt(boardElement, boardRect, point.position, slot),
			);
			if (slot < 0 || points.some((point) => point === null)) return;
			const validPoints = points as Point[];
			const keyframes = validPoints.map((point, index) => ({
				transform: transform(point),
				offset: pointAtOffset(frame, index),
			}));
			element.style.transform = keyframes[0]?.transform ?? element.style.transform;
			animation = element.animate(keyframes, {
				duration: frame.duration,
				easing: 'linear',
				fill: 'forwards',
			});
		});
		return () => {
			cancelled = true;
			animation?.cancel();
		};
	});

	function pointAtOffset(frame: FlightFrame, index: number): number {
		return Math.min(1, Math.max(0, frame.points[index]?.at ?? 0) / frame.duration);
	}

	$effect(() => {
		const boardElement = board;
		if (!boardElement) return;
		const observer = new ResizeObserver(() => {
			syncVersion += 1;
			const version = syncVersion;
			void tick().then(() => {
				if (version === syncVersion) syncPositions(boardElement, gameState.players, flight);
			});
		});
		observer.observe(boardElement);
		return () => observer.disconnect();
	});
</script>

<div class="flight-layer" data-testid="flight-layer">
	{#each gameState.players as player (player.id)}
		<div
			class="flight-token docked"
			class:active={player.id === activePlayerId}
			data-flight-token={player.id}
			bind:this={tokenElements[player.id]}
		>
			<ShipToken
				{player}
				active={player.id === activePlayerId}
				moving={flight?.playerId === player.id}
				arriving={motion === 'arrival' && player.id === activePlayerId}
				flight={flight?.playerId === player.id ? flight : null}
				trackPosition
			/>
		</div>
	{/each}
</div>

<style>
	.flight-layer { position: absolute; inset: 0; z-index: 6; overflow: visible; pointer-events: none; }
	.flight-token { position: absolute; left: 0; top: 0; width: 30px; height: 25px; transform-style: preserve-3d; will-change: transform; }
	.flight-token.active { z-index: 2; }
	.flight-token.docked { position: relative; left: auto; top: auto; transform: none; will-change: auto; }
</style>
