<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { BOARD } from '$lib/engine/board';
	import type { DiceRoll, MoveResult, SpaceIndex } from '$lib/engine/types';
	import type { GameController } from '$lib/stores/game.svelte';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import BoardTile from './BoardTile.svelte';
	import ShipToken from './ShipToken.svelte';
	import { fleetColor } from './fleet';
	import {
		ARRIVAL_MS,
		HOP_MS,
		TurnChoreographer,
		type DicePhase,
		type HopKind,
	} from './choreography';
	import {
		gridPosition,
		initialPositions,
		type EffectView,
		type SpecialEffect,
		type TokenView,
	} from './layout';

	let { controller }: { controller: GameController } = $props();
	let boardElement: HTMLDivElement | undefined;
	let game = $derived(controller.viewGame);
	let displayPositions = $state<Record<number, SpaceIndex>>({});
	let anchorPositions = $state<Record<number, SpaceIndex>>({});
	let movingPlayer = $state<number | null>(null);
	let diceRoll = $state<DiceRoll | null>(null);
	let dicePhase = $state<DicePhase>('idle');
	let reducedMotion = $state(false);
	let effects = $state<EffectView[]>([]);
	let effectId = 0;
	let flightAnchor = $state({ left: 0, top: 0 });
	let animations = new SvelteSet<Animation>();

	let flightToken = $derived.by((): TokenView | null => {
		const playerId = movingPlayer;
		if (playerId === null || !game) return null;
		const player = game.players.find((candidate) => candidate.id === playerId);
		const position = displayPositions[playerId] ?? player?.position;
		if (!player || position === undefined) return null;
		return { player, position, moving: true };
	});

	function tokenElement(playerId: number): HTMLElement | null {
		return boardElement?.querySelector<HTMLElement>(`[data-player-token="${playerId}"]`) ?? null;
	}

	function updateFlightAnchor(position: SpaceIndex, playerId: number): void {
		anchorPositions[playerId] = position;
		const boardRect = boardElement?.getBoundingClientRect();
		const slot = boardElement?.querySelector<HTMLElement>(
			`.board-tile[data-space="${position}"] [data-dock-player="${playerId}"]`,
		);
		if (!boardRect || !slot) return;
		const slotRect = slot.getBoundingClientRect();
		flightAnchor = {
			left: slotRect.left - boardRect.left + slotRect.width / 2,
			top: slotRect.top - boardRect.top + slotRect.height / 2,
		};
	}

	function clearEffects(): void {
		effects = [];
	}

	function showEffect(kind: SpecialEffect, position: SpaceIndex): void {
		effects = [
			...effects.filter((view) => view.kind !== kind || view.position !== position),
			{ id: ++effectId, kind, position },
		];
	}

	interface FlightPoint {
		x: number;
		y: number;
	}

	function center(rect: DOMRect): FlightPoint {
		return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
	}

	function midpoint(first: FlightPoint, second: FlightPoint): FlightPoint {
		return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
	}

	function transformAt(point: FlightPoint, target: DOMRect, z: number, rotation: number): string {
		const origin = center(target);
		return `translate3d(${point.x - origin.x}px, ${point.y - origin.y}px, ${z}px) rotate(${rotation}deg)`;
	}

	const choreographer = new TurnChoreographer({
		reducedMotion: () => reducedMotion,
		dice: (roll, phase) => {
			diceRoll = roll;
			dicePhase = phase;
		},
		captureToken: (playerId) => tokenElement(playerId)?.getBoundingClientRect() ?? null,
		moveToken: async (playerId, position) => {
			displayPositions[playerId] = position;
			updateFlightAnchor(position, playerId);
			await tick();
		},
		anchorToken: async (playerId, position) => {
			updateFlightAnchor(position, playerId);
			await tick();
		},
		revealToken: async (playerId, position) => {
			displayPositions[playerId] = position;
			await tick();
		},
		hopToken: (playerId, from, duration, kind: HopKind, waypoints = []) => {
			const element = tokenElement(playerId);
			if (!element || duration <= 0) return;
			const to = element.getBoundingClientRect();
			const start = from ?? to;
			const target = center(to);
			const at = (point: FlightPoint, z: number, rotation: number) =>
				transformAt(point, to, z, rotation);
			let keyframes: Keyframe[];

			if (waypoints.length === 0) {
				keyframes = kind === 'capture'
					? [
						{ transform: at(center(start), 44, 0) },
						{ transform: at(target, 18, 180), offset: .55 },
						{ transform: at(target, 0, 360) },
					]
					: [
						{ transform: at(center(start), kind === 'warp' ? 80 : 34, kind === 'warp' ? 180 : 8) },
						{ transform: at(target, 0, 0) },
					];
			} else {
				const points = [
					center(start),
					...waypoints.map((position) => {
						const slot = boardElement?.querySelector<HTMLElement>(
							`.board-tile[data-space="${position}"] [data-dock-player="${playerId}"]`,
						);
						return slot ? center(slot.getBoundingClientRect()) : target;
					}),
				];
				const approachMs = waypoints.length * HOP_MS;
				const arrivalMs = ARRIVAL_MS;
				const specialMs = Math.max(0, duration - approachMs - arrivalMs);
				keyframes = [{ transform: at(points[0] ?? target, 0, 0), offset: 0 }];
				for (let index = 0; index < waypoints.length; index += 1) {
					const fromPoint = points[index] ?? target;
					const toPoint = points[index + 1] ?? target;
					const startMs = index * HOP_MS;
					keyframes.push({
						transform: at(midpoint(fromPoint, toPoint), kind === 'warp' ? 80 : 34, kind === 'warp' ? 180 : 8),
						offset: (startMs + HOP_MS / 2) / duration,
					});
					keyframes.push({ transform: at(toPoint, 0, 0), offset: (startMs + HOP_MS) / duration });
				}
				const lastPoint = points.at(-1) ?? target;
				if (specialMs > 0) {
					keyframes.push({
						transform: at(
							midpoint(lastPoint, target),
							kind === 'warp' ? 80 : 44,
							kind === 'warp' ? 180 : 180,
						),
						offset: (approachMs + specialMs / 2) / duration,
					});
					keyframes.push({
						transform: at(target, 0, kind === 'warp' ? 0 : 360),
						offset: (approachMs + specialMs) / duration,
					});
				}
				keyframes.push({ transform: at(target, 0, kind === 'warp' ? 0 : 360), offset: 1 });
			}

			const animation = element.animate(keyframes, {
				duration,
				easing: kind === 'warp' ? 'cubic-bezier(.2,.7,.3,1)' : 'ease-in-out',
			});
			animations.add(animation);
			const remove = () => animations.delete(animation);
			animation.addEventListener('finish', remove, { once: true });
			animation.addEventListener('cancel', remove, { once: true });
		},
		effect: showEffect,
		cancelMotion: () => {
			for (const animation of animations) animation.cancel();
			animations.clear();
			clearEffects();
			dicePhase = 'idle';
		},
		finish: (playerId, position) => {
			displayPositions[playerId] = position;
			anchorPositions[playerId] = position;
			controller.finishAction();
			movingPlayer = null;
			dicePhase = 'idle';
			clearEffects();
		},
	});

	function tokensFor(index: SpaceIndex): TokenView[] {
		const movingId = movingPlayer;
		return (game?.players ?? []).flatMap((player) => {
			const position = displayPositions[player.id] ?? player.position;
			return position === index
				? [{ player, position, moving: player.id === movingId }]
				: [];
		});
	}

	function isActive(index: SpaceIndex): boolean {
		const active = game ? game.players[game.currentPlayerIndex] : null;
		return active !== null && active !== undefined &&
			(displayPositions[active.id] ?? active.position) === index;
	}

	function isTrapped(index: SpaceIndex): boolean {
		return (game?.players ?? []).some((player) =>
			player.inBlackHole && (displayPositions[player.id] ?? player.position) === index
		);
	}

	function effectViewsFor(index: SpaceIndex): EffectView[] {
		return effects.filter((view) => view.position === index);
	}

	async function runTurn(result: MoveResult, playerId: number): Promise<void> {
		const player = controller.activePlayer;
		if (!player) return;
		const position = displayPositions[playerId] ?? player.position;
		updateFlightAnchor(position, playerId);
		movingPlayer = playerId;
		await tick();
		updateFlightAnchor(position, playerId);
		await choreographer.play(result, playerId);
	}

	function handleRoll(): void {
		const playerId = controller.activePlayer?.id;
		if (playerId === undefined) return;
		const result = controller.roll();
		if (result) void runTurn(result, playerId);
	}

	function handlePay(): void {
		const playerId = controller.activePlayer?.id;
		if (playerId === undefined) return;
		const result = controller.payFuel();
		if (result) void runTurn(result, playerId);
	}

	function handleEnd(): void {
		controller.endTurn();
		movingPlayer = null;
		dicePhase = 'idle';
		clearEffects();
	}

	function handleReset(): void {
		choreographer.cancel();
		movingPlayer = null;
		controller.reset();
	}

	onMount(() => {
		window.scrollTo(0, 0);
		displayPositions = initialPositions(controller.game?.players ?? []);
		anchorPositions = { ...displayPositions };
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => { reducedMotion = media.matches; };
		const updateFlight = () => {
			if (movingPlayer === null) return;
			const position = anchorPositions[movingPlayer] ?? displayPositions[movingPlayer];
			if (position !== undefined) updateFlightAnchor(position, movingPlayer);
		};
		update();
		media.addEventListener('change', update);
		window.addEventListener('resize', updateFlight);
		return () => {
			media.removeEventListener('change', update);
			window.removeEventListener('resize', updateFlight);
		};
	});
	onDestroy(() => choreographer.cancel());
</script>

<div
	class="game-screen"
	bind:this={boardElement}
	data-board-settled={!controller.actionLocked}
	data-active-player={controller.activePlayer?.id}
>
	<div class="board-grid" role="group" aria-label="Tactical star chart">
		{#each BOARD as space (space.index)}
			<BoardTile
				{space}
				tokens={tokensFor(space.index)}
				row={gridPosition(space.index).row}
				column={gridPosition(space.index).column}
				active={isActive(space.index)}
				effects={effectViewsFor(space.index)}
				trapped={isTrapped(space.index)}
			/>
		{/each}
		<CommandDeck
			{controller}
			roll={diceRoll}
			{dicePhase}
			onroll={handleRoll}
			onend={handleEnd}
			onpay={handlePay}
			onreset={handleReset}
		/>
	</div>
	{#if flightToken}
		{@const token = flightToken}
		<div class="flight-layer" data-flight-layer>
			<div
				class="flight-token"
				style={`left: ${flightAnchor.left}px; top: ${flightAnchor.top}px;`}
			>
				<ShipToken
					hull={token.player.hull}
					color={fleetColor(token.player.id)}
					label={token.player.name}
					playerId={token.player.id}
					position={token.position}
					settled={false}
				/>
			</div>
		</div>
	{/if}
</div>

<style>
	.game-screen {
		position: relative;
		width: 100%;
		height: 100dvh;
		min-height: 0;
		padding: 10px;
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 45%, rgb(27 37 55 / 35%), transparent 55%),
			var(--background);
	}
	.board-grid {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 6px;
		width: 100%;
		height: 100%;
		min-height: 0;
		perspective: 1400px;
		transform-style: preserve-3d;
	}
	:global(.command-deck) {
		z-index: 4;
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		min-height: 0;
	}
	.flight-layer {
		position: absolute;
		inset: 0;
		z-index: 20;
		pointer-events: none;
		perspective: 1400px;
		transform-style: preserve-3d;
	}
	.flight-token {
		position: absolute;
		width: 16px;
		height: 16px;
		margin-left: -8px;
		margin-top: -8px;
		transform-style: preserve-3d;
	}
	.flight-token :global(.ship-token) {
		width: 100%;
		height: 100%;
	}
	@media (max-width: 599px) {
		.game-screen {
			height: auto;
			min-height: 100dvh;
			padding: 8px;
			overflow: visible;
		}
		.board-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			grid-template-rows: none;
			grid-auto-rows: auto;
			gap: 5px;
			height: auto;
			perspective: none;
		}
		:global(.command-deck) {
			order: -1;
			grid-row: 1;
			grid-column: 1 / -1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.board-grid, .flight-layer { perspective: none; transform: none; }
	}
</style>
