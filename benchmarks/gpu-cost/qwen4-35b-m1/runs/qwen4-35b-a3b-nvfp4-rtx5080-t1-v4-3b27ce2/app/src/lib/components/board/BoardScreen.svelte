<script lang="ts">
	/**
	 * Board screen orchestrator (view layer): owns the settled engine state,
	 * drives the choreography director toward it, adapts board geometry to the
	 * viewport, and installs the typed `?xspace-test` E2E seam. The engine
	 * stays pure and synchronous — every beat here animates toward state that
	 * has already settled.
	 */
	import { playTurn, type ChoreographyHooks } from '$lib/choreography/director';
	import { PACE, planFromMove, type TurnPlan } from '$lib/choreography/timing';
	import { SPACE_COUNT } from '$lib/engine/board';
	import { endTurn, payFuelEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { DieValue, GameState } from '$lib/engine/types';
	import { dispatchLines } from '$lib/view/dispatch';
	import { clearDiceQueue, gameRng, queueDiceFaces } from '$lib/view/random';
	import {
	installTestHook,
	removeTestHook,
	testHookEnabled,
	type XSpaceSnapshot,
} from '$lib/view/test-hook';

	import CommandDeck from '../hud/CommandDeck.svelte';
	import Board from './Board.svelte';
	import { chooseGrid, ringCells, type GridCell } from './geometry';

	let { initial, onNewGame }: { initial: GameState; onNewGame: () => void } = $props();

	// BoardScreen remounts for every match (the route swaps back to Setup on
	// reset), so seeding state from the mount-time prop is the intended
	// semantics here. `$state.raw` keeps the object unproxied: the engine is
	// immutable (structuredClone-based) and the view always reassigns wholesale.
	// svelte-ignore state_referenced_locally
	let game = $state.raw<GameState>(initial);
	// Single source of truth for where tokens render: the engine positions in
	// `players` are already settled by the time the director plays, so no view
	// layer may fall back to them mid-choreography (that leaked the destination
	// into the first dice tumble — QA-1). Kept total over players: seeded from
	// the mount-time initial state, updated per beat, re-synced by syncVisuals.
	// TokenMarker still skips its first placement (prev === null → no hop on
	// mount) independently of this seeding. Mount-time prop read is intended
	// (BoardScreen remounts per match), same semantics as `game` above.
	// svelte-ignore state_referenced_locally
	let visualTiles = $state<Record<number, number>>(
		Object.fromEntries(initial.players.map((player) => [player.id, player.position])),
	);
	let hopModes = $state<Record<number, 'hop' | 'snap'>>({});
	let warpStates = $state<Record<number, 'idle' | 'enter' | 'exit'>>({});
	let trappedVisual = $state<Record<number, boolean>>({});
	let diceFaces = $state<readonly [DieValue, DieValue] | null>(null);
	let dicePhase = $state<'idle' | 'tumbling' | 'settled'>('idle');
	let diceKey = $state(0);
	let busy = $state(false);
	let fx = $state({ earth: 0, capture: 0, portal: 0, portalTile: null as number | null });
	let warpStreak = $state<{ from: number; to: number; key: number } | null>(null);
	let shockwave = $state<{ tile: number; key: number } | null>(null);
	let reduced = $state(false);

	// Initial guess from the window aspect so the first paint picks the right
	// grid; the ResizeObserver refines it immediately after mount.
	function guessScreenSize(): { w: number; h: number } {
		return { w: window.innerWidth, h: window.innerHeight };
	}
	let boardSize = $state<{ w: number; h: number }>(guessScreenSize());

	let boardEl = $state<HTMLDivElement | null>(null);
	let abortController: AbortController | null = null;
	let fxTimers: ReturnType<typeof setTimeout>[] = [];

	const spec = $derived(
		chooseGrid(boardSize.w > 0 && boardSize.h > 0 ? boardSize.w / boardSize.h : 1),
	);
	const cells: readonly GridCell[] = $derived(ringCells(spec.cols, spec.rows));
	// The center void is too narrow for the deck on phones → dock it below.
	const docked = $derived(
		boardSize.w > 0 && boardSize.w * ((spec.cols - 2) / spec.cols) < 340,
	);
	const dispatch = $derived(dispatchLines(game.log, game.players));

	$effect(() => {
		const node = boardEl;
		if (!node) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (entry) {
				boardSize = { w: entry.contentRect.width, h: entry.contentRect.height };
			}
		});
		observer.observe(node);
		return () => observer.disconnect();
	});

	$effect(() => {
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		reduced = query.matches;
		const onChange = (event: MediaQueryListEvent): void => {
			reduced = event.matches;
		};
		query.addEventListener('change', onChange);
		return () => query.removeEventListener('change', onChange);
	});

	// Interrupt safety: cancel queued beats and FX timers on unmount/reset.
	$effect(() => {
		return () => {
			abortController?.abort();
			abortController = null;
			for (const timer of fxTimers) {
				clearTimeout(timer);
			}
			fxTimers = [];
		};
	});

	function buildSnapshot(): XSpaceSnapshot {
		return {
			players: game.players.map((player) => ({
				name: player.name,
				position: player.position,
				credits: player.credits,
				inBlackHole: player.inBlackHole,
				blackHoleTurns: player.blackHoleTurns,
			})),
			currentPlayerIndex: game.currentPlayerIndex,
			phase: game.phase,
			round: game.round,
			lastRoll: game.lastRoll
				? { faces: game.lastRoll.faces, total: game.lastRoll.total }
				: null,
		};
	}

	$effect(() => {
		if (!testHookEnabled()) return;
		installTestHook({
			seedDice: (faces) => {
				queueDiceFaces(faces);
			},
			placePlayer: (playerIndex, space) => {
				if (busy) return;
				if (!Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= game.players.length) {
					return;
				}
				if (!Number.isInteger(space) || space < 0 || space >= SPACE_COUNT) {
					return;
				}
				game = {
					...game,
					players: game.players.map((player, index) =>
						index === playerIndex
							? {
									...player,
									position: space,
									inBlackHole: space === 14,
									blackHoleTurns: space === 14 ? 0 : player.blackHoleTurns,
								}
							: player,
					),
				};
				trappedVisual = { ...trappedVisual, [playerIndex]: space === 14 };
				visualTiles = { ...visualTiles, [playerIndex]: space };
				hopModes = { ...hopModes, [playerIndex]: 'snap' };
			},
			snapshot: buildSnapshot,
		});
		return () => {
			removeTestHook();
			clearDiceQueue();
		};
	});

	function syncVisuals(state: GameState): void {
		visualTiles = Object.fromEntries(state.players.map((player) => [player.id, player.position]));
		hopModes = Object.fromEntries(state.players.map((player) => [player.id, 'snap' as const]));
		warpStates = Object.fromEntries(state.players.map((player) => [player.id, 'idle' as const]));
	}

	function scheduleFxClear(): void {
		const timer = setTimeout(() => {
			fx = { ...fx, earth: 0 };
			fxTimers = fxTimers.filter((entry) => entry !== timer);
		}, 900);
		fxTimers.push(timer);
	}

	function clearSpecialFx(): void {
		fx = { ...fx, capture: 0, portal: 0, portalTile: null };
		warpStreak = null;
	}

	const hooks: ChoreographyHooks = {
		onDiceTumble: () => {
			dicePhase = 'tumbling';
		},
		onDiceSettled: () => {
			dicePhase = 'settled';
		},
		onStep: (playerId, tile) => {
			visualTiles = { ...visualTiles, [playerId]: tile };
			hopModes = { ...hopModes, [playerId]: 'hop' };
		},
		onSpecialFlareOpen: (plan) => {
			if (plan.warp) {
				const key = fx.portal + 1;
				fx = { ...fx, portal: key, portalTile: plan.warp.from };
				warpStreak = { from: plan.warp.from, to: plan.warp.to, key };
			} else if (plan.capture) {
				fx = { ...fx, capture: fx.capture + 1 };
			}
		},
		onWarpEnter: (playerId) => {
			warpStates = { ...warpStates, [playerId]: 'enter' };
		},
		onWarpExit: (playerId, to) => {
			warpStates = { ...warpStates, [playerId]: 'exit' };
			visualTiles = { ...visualTiles, [playerId]: to };
			hopModes = { ...hopModes, [playerId]: 'snap' };
			shockwave = { tile: to, key: (shockwave?.key ?? 0) + 1 };
			const timer = setTimeout(() => {
				shockwave = null;
				fxTimers = fxTimers.filter((entry) => entry !== timer);
			}, 600);
			fxTimers.push(timer);
		},
		onCaptureSpiral: (playerId) => {
			trappedVisual = { ...trappedVisual, [playerId]: true };
		},
		onEarthGrant: () => {
			fx = { ...fx, earth: fx.earth + 1 };
			scheduleFxClear();
		},
		onArrival: () => {},
		onFinished: () => {
			busy = false;
			syncVisuals(game);
			clearSpecialFx();
		},
	};

	async function handleRoll(): Promise<void> {
		if (busy || game.phase !== 'awaiting-roll') return;
		const playerIndex = game.currentPlayerIndex;
		const wasTrapped = game.players[playerIndex]?.inBlackHole ?? false;
		const next = rollDiceAndMove(game, gameRng());
		const roll = next.lastRoll;
		if (!roll) return;
		game = next;
		diceFaces = roll.faces;
		diceKey += 1;

		// Released during this roll (doubles or the turn-3 auto fuel burn).
		if (wasTrapped && !(next.players[playerIndex]?.inBlackHole ?? false)) {
			trappedVisual = { ...trappedVisual, [playerIndex]: false };
		}

		if (reduced) {
			// prefers-reduced-motion: collapse every beat to an instant update.
			dicePhase = 'settled';
			syncVisuals(next);
			return;
		}

		busy = true;
		dicePhase = 'tumbling';
		abortController?.abort();
		const controller = new AbortController();
		abortController = controller;

		const move = next.lastMove;
		const plan: TurnPlan = move
			? planFromMove(move)
			: {
					playerId: playerIndex,
					roll,
					path: [],
					hopMs: PACE.hopMs,
					warp: null,
					capture: false,
					earthGrant: false,
					destination: next.players[playerIndex]?.position ?? 0,
				};
		try {
			await playTurn(plan, hooks, { signal: controller.signal });
		} finally {
			if (!controller.signal.aborted) {
				busy = false;
			}
		}
	}

	function handleEndTurn(): void {
		if (busy) return;
		game = endTurn(game);
		syncVisuals(game);
	}

	function handleFuel(): void {
		if (busy || game.phase !== 'awaiting-fuel') return;
		const playerIndex = game.currentPlayerIndex;
		game = payFuelEscape(game);
		trappedVisual = { ...trappedVisual, [playerIndex]: false };
		syncVisuals(game);
	}

	function handleHold(): void {
		if (busy || game.phase !== 'awaiting-fuel') return;
		game = endTurn(game);
	}
</script>

{#snippet deck()}
	<CommandDeck
		{game}
		{busy}
		{dispatch}
		{diceFaces}
		{dicePhase}
		{diceKey}
		diceTumbleMs={PACE.diceTumbleMs}
		onRoll={handleRoll}
		onEndTurn={handleEndTurn}
		onFuel={handleFuel}
		onHold={handleHold}
		onNewGame={onNewGame}
	/>
{/snippet}

<div class="board-screen" bind:this={boardEl}>
	<div class="board-area">
		<Board
			{spec}
			{cells}
			players={game.players}
			{visualTiles}
			{hopModes}
			{warpStates}
			{trappedVisual}
			hopMs={PACE.hopMs}
			{warpStreak}
			{shockwave}
			{fx}
			docked={docked}
		>
			{#if !docked}
				{@render deck()}
			{/if}
		</Board>
	</div>
	{#if docked}
		<div class="docked-deck" data-testid="docked-deck">
			{@render deck()}
		</div>
	{/if}
</div>

<style>
	.board-screen {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: 100%;
		height: 100dvh;
		padding: 10px;
		overflow: hidden;
	}

	.board-area {
		flex: 1 1 auto;
		min-height: 0;
	}

	.docked-deck {
		flex: 0 0 auto;
		height: min(46dvh, 420px);
		display: flex;
		justify-content: center;
		min-height: 0;
	}

	.docked-deck :global(.command-deck) {
		height: 100%;
		max-width: none;
	}

	.board-area :global(.command-deck) {
		height: 100%;
	}
</style>