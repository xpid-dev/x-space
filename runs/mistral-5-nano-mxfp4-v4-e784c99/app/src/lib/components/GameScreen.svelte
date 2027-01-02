<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { sfx } from '$lib/audio/sfx';
	import { playDiceAudio, playEconomyAudio, playMovementAudio, playStepAudio } from '$lib/components/hud/audio-cues';
	import { resolveDisplayPlayers } from '$lib/components/motion/display-players';
	import { arrivalMessage, playerNameFor } from '$lib/components/motion/game-screen-utils';
	import Board from '$lib/components/board/Board.svelte';
	import ActionDialog from '$lib/components/hud/ActionDialog.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import TradeBuilderDialog from '$lib/components/hud/TradeBuilderDialog.svelte';
	import TurnHandoff from '$lib/components/hud/TurnHandoff.svelte';
	import { executeAction } from '$lib/engine/actions';
	import { applyAiAction, chooseAiAction } from '$lib/engine/ai';
	import { canAcknowledgeDecision, canDispatchDecisionAction, type ActionRequest } from '$lib/components/hud/action-types';
	import { economyMessage, movementMessage } from '$lib/components/hud/dispatch';
	import { ChoreographyRunner, MOTION, type ActiveEffect, type ChoreographyPhase, type EffectPayload } from '$lib/components/motion/choreography';
	import { AiTurnController } from '$lib/components/motion/ai-controller';
	import { EffectRuntime } from '$lib/components/motion/flight-runtime';
	import { aiPauseMs, turnMotionScale, type AiSpeed } from '$lib/stores/ai';
	import type { ActionExecutionResult, AiAction, DiceRoll, EconomyEvent, FlightResult, GameState, MovementEvent, Resolution, SpaceIndex } from '$lib/engine/types';
	import { canAnimateGraphics, type GraphicsCapabilities, type GraphicsMode } from '$lib/stores/graphics';
	import { decisionPlayer } from '$lib/engine/turn';

	let {
		game,
		dispatch,
		onDispatchChange,
		takeDice,
		onGameChange,
		onReset,
		onHelp,
		helpOpen,
		muted,
		onToggleMute,
		graphicsMode,
		graphicsCapabilities,
		onGraphicsModeChange,
		aiSpeed,
		onAiSpeedChange,
	}: {
		game: GameState;
		dispatch: readonly string[];
		onDispatchChange: (entry: string) => void;
		takeDice: () => DiceRoll | undefined;
		onGameChange: (state: GameState) => void;
		onReset: () => boolean;
		onHelp: () => void;
		helpOpen: boolean;
		muted: boolean;
		onToggleMute: () => void;
		graphicsMode: GraphicsMode;
		graphicsCapabilities: GraphicsCapabilities;
		onGraphicsModeChange: (mode: GraphicsMode) => void;
		aiSpeed: AiSpeed;
		onAiSpeedChange: (speed: AiSpeed) => void;
	} = $props();
	let displayPositions = $state<SpaceIndex[]>(untrack(() => game.players.map((player) => player.position)));
	let choreography = $state<ChoreographyPhase>('settled');
	let activeResult = $state<FlightResult | null>(null);
	let emittedEventCount = $state(0);
	let resolutionVisible = $state(untrack(() => game.resolution !== null));
	let tradeBuilderOpen = $state(false);
	let dialogReadiness = $state<{ resolution: Resolution } | null>(null);
	let pendingResolution = $state(false);
	let displayPlayers = $derived(resolveDisplayPlayers(game, displayPositions, activeResult, choreography, emittedEventCount));
	let displayGame = $derived({ ...game, players: displayPlayers });
	let dice = $state<DiceRoll | null>(null);
	let movingPlayerId = $state<number | null>(null);
	let capturingPlayerId = $state<number | null>(null);
	let movingDuration = $state<number>(MOTION.hop);
	let hopKey = $state(0);
	let effects = $state<ActiveEffect[]>([]);
	let effectsActive = $derived(effects.length > 0);
	let constructionActive = $derived(effects.some((effect) => effect.kind === 'construction'));
	const effectRuntime = new EffectRuntime((next) => { effects = [...next]; if (!next.some((effect) => effect.kind === 'capture')) capturingPlayerId = null; }, () => releasePendingResolution());
	let arrivalSpace = $state<SpaceIndex | null>(null);
	let arrivalKey = $state(0);
	let acknowledgedDecision = $state<{ resolution: Resolution; playerId: number } | null>(null);
	let activePlayerId = $derived(game.players[game.currentPlayerIndex]?.id ?? null);
	let decision = $derived(decisionPlayer(game));
	let decisionHandoffRequired = $derived(
		(game.resolution?.kind === 'auction' || game.resolution?.kind === 'trade') && decision.controller.type === 'human' &&
			(acknowledgedDecision?.resolution !== game.resolution || acknowledgedDecision.playerId !== decision.id),
	);
	let aiTurnActive = $derived(decision.controller.type === 'ai' && game.phase !== 'victory');
	let handoffPlayerId = $state<number | null>(null);
	let handoffKey = $state(0);
	let previousPlayerId = $state<number | null>(null);
	let handoffTimer: ReturnType<typeof setTimeout> | null = null;
	let handoffPlayer = $derived(displayPlayers.find((player) => player.id === handoffPlayerId));
	let animationsEnabled = $derived(canAnimateGraphics(graphicsCapabilities));
	let motionScale = $derived(turnMotionScale(aiSpeed, animationsEnabled, aiTurnActive));
	let enhanced = $derived(graphicsMode === 'enhanced' && animationsEnabled);
	let suppressEffects = false;
	let previousGraphicsMode = $state(untrack(() => graphicsMode));
	let previousAnimationsEnabled = $state(untrack(() => animationsEnabled));
	let previousMotionScale = $state(untrack(() => motionScale));

	let playerName = $derived((id: number) => playerNameFor(game, id));
	function appendDispatch(entry: string): void {
		onDispatchChange(entry);
	}

	function acknowledgeDecision(resolution: Resolution, playerId: number): void {
		if (!canAcknowledgeDecision(game, resolution, playerId)) return;
		acknowledgedDecision = { resolution, playerId };
	}

	function clearEffects(): void { effectRuntime.clear(); capturingPlayerId = null; }

	function settleForGraphicsChange(): void {
		suppressEffects = true;
		try {
			if (activeResult && choreography !== 'settled') {
				settleImmediately(activeResult);
				return;
			}
			runner.cancel();
			clearEffects();
			releasePendingResolution();
		} finally {
			suppressEffects = false;
		}
	}

	function releasePendingResolution(): void { if (!pendingResolution || choreography !== 'settled') return; resolutionVisible = true; pendingResolution = false; }

	function clearHandoff(): void { if (handoffTimer) clearTimeout(handoffTimer); handoffTimer = null; handoffPlayerId = null; }

	function showHandoff(playerId: number): void {
		if (handoffTimer) clearTimeout(handoffTimer);
		const key = ++handoffKey;
		handoffPlayerId = playerId;
		handoffTimer = setTimeout(() => {
			if (handoffKey === key) handoffPlayerId = null;
		}, 1600);
	}

	function dismissHandoff(): void { clearHandoff(); }

	function showEffect(effect: EffectPayload): void {
		effectRuntime.show(effect, motionScale, animationsEnabled && !suppressEffects);
	}

	function handleEvent(event: MovementEvent): void {
		playMovementAudio(event);
		if (event.type !== 'black-hole-capture') appendDispatch(movementMessage(event, playerName));
		if (event.type === 'black-hole-capture') {
			capturingPlayerId = event.playerId;
			movingPlayerId = null;
		}
		if (event.type === 'black-hole-escape' || event.type === 'fuel-paid') capturingPlayerId = null;
	}

	function handleEconomyEvent(event: EconomyEvent): void {
		playEconomyAudio(event);
		appendDispatch(economyMessage(event, playerName));
	}

	function emitEvent(event: MovementEvent): void {
		handleEvent(event);
		emittedEventCount += 1;
	}

	function publishEconomy(result: FlightResult): void {
		for (const event of result.economyEvents) handleEconomyEvent(event);
		pendingResolution = result.state.resolution !== null;
		resolutionVisible = false;
		releasePendingResolution();
	}

	function setDisplayedPosition(playerId: number, position: SpaceIndex, duration: number): void {
		displayPositions = displayPositions.map((current, index) => (index === playerId ? position : current));
		movingDuration = duration;
		hopKey += 1;
	}

	function finishChoreography(): void {
		if (!activeResult) return;
		const result = activeResult;
		displayPositions = result.state.players.map((player) => player.position);
		movingPlayerId = null;
		choreography = 'settled';
		appendDispatch(arrivalMessage(result));
		publishEconomy(result);
		arrivalSpace = null;
		activeResult = null;
	}

	function settleImmediately(result: FlightResult): void {
		runner.cancel();
		clearEffects();
		for (const event of result.events.slice(emittedEventCount)) emitEvent(event);
		emittedEventCount = result.events.length;
		displayPositions = result.state.players.map((player) => player.position);
		movingPlayerId = null;
		choreography = 'settled';
		arrivalSpace = null;
		appendDispatch(arrivalMessage(result));
		publishEconomy(result);
		activeResult = null;
	}

	function startFlight(flight: FlightResult, includeDice = false): void {
		dialogReadiness = null;
		activeResult = flight;
		emittedEventCount = 0;
		resolutionVisible = false;
		pendingResolution = false;
		if (!animationsEnabled) {
			settleImmediately(flight);
			return;
		}
		choreography = includeDice ? 'tumbling' : 'settling';
		runner.play(flight, includeDice, motionScale);
	}

	const runner = new ChoreographyRunner({
		onTumbleComplete: () => {
			choreography = 'settling';
		},
		onFlightStart: () => {
			if (!activeResult) return;
			movingPlayerId = activeResult.segments.length > 0 ? activeResult.playerId : null;
			choreography = activeResult.segments.length > 0 ? 'flying' : 'settling';
		},
		onSegment: (segment, index, durationMs) => {
			if (!activeResult) return;
			if (segment.kind === 'step') playStepAudio(index);
			movingPlayerId = activeResult.playerId;
			setDisplayedPosition(activeResult.playerId, segment.to, durationMs);
		},
		onEffect: (effect) => showEffect(effect),
		onEvent: emitEvent,
		onArrival: () => {
			if (!activeResult) return;
			const player = activeResult.state.players.find(
				(candidate) => candidate.id === activeResult?.playerId,
			);
			arrivalSpace = player?.position ?? null;
			arrivalKey += 1;
			// Keep the ship identity through the arrival hold so its final warp
			// segment keeps the actual duration; stationary ships stay at 160 ms.
		},
		onSettled: finishChoreography,
	});

	function canExecute(): boolean {
		return choreography === 'settled' && !constructionActive && !pendingResolution && !tradeBuilderOpen && !decisionHandoffRequired;
	}

	function consumeResult(result: ActionExecutionResult): void {
		clearEffects();
		dialogReadiness = null;
		onGameChange(result.state);
		for (const event of result.events) handleEconomyEvent(event);
		for (const event of result.movementEvents) handleEvent(event);
		const built = result.events.find((event) => event.type === 'upgrade-built');
		if (built?.type === 'upgrade-built') {
			showEffect({ kind: 'construction', playerId: built.playerId, space: built.space });
		}
		if (result.flight) {
			resolutionVisible = false;
			pendingResolution = false;
			startFlight(result.flight, result.dice !== null);
			return;
		}
		resolutionVisible = result.state.resolution !== null;
		pendingResolution = false;
	}

	function execute(action: AiAction, ai = false, sourceResolution: Resolution | null = null): void {
		if (!ai && aiTurnActive) return;
		if (!canExecute()) return;
		if (action.type === 'roll' && (game.phase !== 'roll' || resolutionVisible)) return;
		if (action.type === 'end-turn' && (game.phase !== 'end-turn' || resolutionVisible)) return;
		if (action.type === 'pay-fuel' && game.phase !== 'roll') return;
		const ready = game.resolution === null || dialogReadiness?.resolution === game.resolution;
		const source = ai ? game.resolution : sourceResolution;
		if (!canDispatchDecisionAction(game, action, ready, source)) return;
		if (!ai && source) dialogReadiness = null;
		if (action.type === 'trade-offer' && (game.phase !== 'roll' && game.phase !== 'end-turn' || resolutionVisible)) return;
		if (action.type === 'roll') {
			playDiceAudio();
			arrivalSpace = null;
			emittedEventCount = 0;
		}
		let result: ActionExecutionResult;
		try {
			result = ai
				? applyAiAction(game, action, { dice: action.type === 'roll' ? takeDice() : undefined })
				: executeAction(game, action, { dice: action.type === 'roll' ? takeDice() : undefined });
		} catch {
			// A retained control can race a settled engine transition; the canonical
			// dispatcher rejects it without publishing a duplicate action.
			return;
		}
		if (result.dice && result.flight) {
			dice = result.dice;
			const player = result.state.players[result.flight.playerId];
			appendDispatch(`${player?.name ?? 'PILOT'} rolled ${result.dice[0]} + ${result.dice[1]} · ${result.dice[0] + result.dice[1]}`);
		}
		consumeResult(result);
	}

	function handleRoll(): void { execute({ type: 'roll' }); }
	function handleEndTurn(): void { execute({ type: 'end-turn' }); }
	function handlePayFuel(): void { execute({ type: 'pay-fuel' }); }
	function handleTradeOffer(request: ActionRequest): void { tradeBuilderOpen = false; handleAction(request); }

	function handleAction(request: ActionRequest, sourceResolution?: Resolution): boolean {
		if (request.type === 'reset') return handleReset();
		execute(request, false, sourceResolution ?? null); return true;
	}

	function handleDialogReady(ready: boolean, resolution: Resolution | null): void { dialogReadiness = ready && resolution ? { resolution } : null; }

	const aiController = new AiTurnController(() => executeAiTurn());

	function executeAiTurn(): void {
		if (!aiTurnActive || helpOpen || !canExecute()) return;
		const action = chooseAiAction(game);
		if (!action) return;
		const player = decision;
		if (player.controller.type === 'ai') appendDispatch(`${player.name} · ${player.controller.profile.toUpperCase()} AI · ${action.type.toUpperCase()}`);
		execute(action, true, game.resolution);
	}

	function handleReset(): boolean {
		if (!onReset()) return false;
		aiController.invalidateTimer();
		runner.cancel();
		clearEffects();
		arrivalSpace = null;
		resolutionVisible = false; pendingResolution = false;
		tradeBuilderOpen = false;
		clearHandoff();
		acknowledgedDecision = null;
		sfx.dispose();
		return true;
	}

	$effect(() => {
		if (!helpOpen) return untrack(() => aiController.resume());
		untrack(() => {
			clearHandoff();
			aiController.pause();
			if (choreography !== 'settled' || effectsActive) settleForGraphicsChange();
		});
	});
	$effect(() => {
		const playerId = activePlayerId;
		const previous = untrack(() => previousPlayerId);
		const resolution = game.resolution;
		if (resolution?.kind === 'auction' || resolution?.kind === 'trade') {
			previousPlayerId = playerId;
			return;
		}
		if (playerId === null || playerId === previous || game.phase === 'victory') return;
		previousPlayerId = playerId;
		untrack(() => showHandoff(playerId));
	});
	$effect(() => {
		const scale = motionScale;
		if (scale === untrack(() => previousMotionScale)) return;
		previousMotionScale = scale;
		if (choreography !== 'settled' || effectsActive) untrack(settleForGraphicsChange);
	});
	$effect(() => {
		const active = aiTurnActive;
		const paused = helpOpen;
		const phase = game.phase;
		const settled = choreography === 'settled' && !constructionActive && !pendingResolution;
		const resolutionReady = game.resolution === null || dialogReadiness?.resolution === game.resolution;
		const ready = active && !paused && settled && resolutionReady &&
			((phase === 'roll' || phase === 'end-turn')
				? !resolutionVisible
				: resolutionVisible);
		const delay = aiPauseMs(aiSpeed, !animationsEnabled);
		untrack(() => {
			if (paused) aiController.pause();
			else aiController.resume();
			aiController.update(ready, delay);
		});
	});
	$effect(() => {
		const mode = graphicsMode;
		const enabled = animationsEnabled;
		const previousMode = untrack(() => previousGraphicsMode);
		const previousEnabled = untrack(() => previousAnimationsEnabled);
		if (mode === previousMode && enabled === previousEnabled) return;
		previousGraphicsMode = mode;
		previousAnimationsEnabled = enabled;
		if (mode !== previousMode || !enabled) untrack(settleForGraphicsChange);
	});
	onMount(() => window.scrollTo(0, 0));
	onDestroy(() => {
		runner.cancel();
		clearHandoff();
		aiController.dispose();
		effectRuntime.dispose();
		sfx.dispose();
	});
</script>

<div
	class="game-screen"
	data-game-screen
	data-phase={game.phase}
	data-resolution={game.resolution?.kind ?? 'none'}
	data-graphics-mode={graphicsMode}
	data-motion={animationsEnabled ? 'enabled' : 'disabled'}
	data-ai-turn={aiTurnActive ? 'active' : 'inactive'}
	data-decision-player={decision.id}
	data-ai-speed={aiSpeed}
>
	<div class="tactical-layout">
		<Board game={displayGame} {activePlayerId} {movingPlayerId} {capturingPlayerId} {movingDuration} {hopKey} {effects} {arrivalSpace} {arrivalKey} {choreography} {enhanced} {animationsEnabled} {motionScale} backdropActive={!helpOpen} />
		<div class="command-deck-wrap" class:handoff-active={handoffPlayer && !helpOpen && game.phase !== 'victory'}>
			{#if handoffPlayer && !helpOpen && game.phase !== 'victory'}
				{#key handoffKey}<TurnHandoff player={handoffPlayer} onDismiss={dismissHandoff} />{/key}
			{/if}
			<CommandDeck game={displayGame} {dice} {choreography} {dispatch} resolutionOpen={tradeBuilderOpen || (resolutionVisible && game.resolution !== null)} {constructionActive} onRoll={handleRoll} onEndTurn={handleEndTurn} onPayFuel={handlePayFuel} onTrade={() => (tradeBuilderOpen = true)} onThruster={() => handleAction({ type: 'thruster' })} onHelp={onHelp} onReset={handleReset} {muted} onToggleMute={onToggleMute} {graphicsMode} {graphicsCapabilities} {onGraphicsModeChange} {aiSpeed} {onAiSpeedChange} {motionScale} aiTurnActive={aiTurnActive} />
		</div>
	</div>
	{#if tradeBuilderOpen && !helpOpen}
		<TradeBuilderDialog {game} onClose={() => (tradeBuilderOpen = false)} onOffer={handleTradeOffer} {animationsEnabled} {motionScale} />
	{/if}
	<ActionDialog game={game} open={resolutionVisible && choreography === 'settled' && game.resolution !== null} onAction={handleAction} onHelp={onHelp} {animationsEnabled} {motionScale} actionsLocked={aiTurnActive || decisionHandoffRequired} decisionHandoffPlayer={decisionHandoffRequired ? decision : null} onAcknowledge={acknowledgeDecision} onReadyChange={handleDialogReady} suspended={helpOpen} {aiSpeed} {onAiSpeedChange} />
</div>

<style>
	.game-screen { width: 100%; height: 100dvh; min-height: 0; overflow: hidden; background: var(--background); }
	.tactical-layout { position: relative; width: 100%; height: 100%; padding: 10px; }
	.command-deck-wrap { position: absolute; z-index: 10; left: 50%; top: 50%; width: min(620px, 58%); height: min(570px, 66%); transform: translate(-50%, -50%); perspective: 1000px; }
	.command-deck-wrap :global(.command-deck) { transform: rotateX(0deg); transform-style: preserve-3d; }
	.game-screen .command-deck-wrap :global(.turn-handoff) { position: absolute; z-index: 20; top: 10px; right: auto; left: 10px; width: calc(100% - 20px); translate: none; }
	.command-deck-wrap :global(.deck-header) { min-height: 58px; }
	.command-deck-wrap.handoff-active :global(.deck-header) { visibility: hidden; }
	@media (max-width: 639px) {
		.game-screen { height: auto; min-height: 100dvh; overflow: visible; } .tactical-layout { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px; height: auto; padding: 6px; }
		.command-deck-wrap, .command-deck-wrap :global(.command-deck), .command-deck-wrap :global(.deck-inner) { display: contents; }
		.command-deck-wrap :global(.deck-header) { order: 0; flex: 0 0 100%; min-width: 0; min-height: 0; }
		.command-deck-wrap.handoff-active :global(.deck-header) { display: none; }
		.command-deck-wrap :global(.action-row) { order: 1; flex: 0 0 100%; flex-direction: row; flex-wrap: wrap; min-width: 0; }
		.command-deck-wrap :global(.action-row) :global(.fuel-button), .command-deck-wrap :global(.action-row) :global(.action-button) { flex: 1 1 calc(50% - 4px); min-width: 0; padding: 0 6px; font-size: 10px; }
		.command-deck-wrap :global(.escape-hint) { order: 2; flex: 0 0 100%; } .command-deck-wrap :global(.deck-middle) { order: 5; flex: 0 0 100%; } .command-deck-wrap :global(.fleet-strip) { order: 6; flex: 0 0 100%; } .command-deck-wrap :global(.dispatch-block) { order: 7; flex: 0 0 100%; } .command-deck-wrap :global(.utility-row) { order: 8; flex: 0 0 100%; }
		.tactical-layout :global(.board) { order: 4; flex: 0 0 100%; width: 100%; } .command-deck-wrap.handoff-active :global(.action-row) { flex-basis: 100%; } .game-screen .command-deck-wrap :global(.turn-handoff) { position: relative; top: auto; right: auto; left: auto; order: 0; flex: 0 0 100%; width: 100%; min-width: 0; translate: none; }
	}
</style>
