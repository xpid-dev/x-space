<script lang="ts">
	import { onMount } from 'svelte';
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import MissionSetup from '$lib/components/setup/MissionSetup.svelte';
	import { ChoreographyDirector } from '$lib/choreography/director';
	import type { GameState, RollResult } from '$lib/engine/types';
	import {
		app,
		cancelRoll,
		endGameTurn,
		loadState,
		payFuel,
		pushLog,
		queueDice,
		returnToSetup,
		rollGame,
		settleRoll,
		setMessage,
		startGame,
	} from '$lib/stores/game.svelte';
	import { installTestSeam } from '$lib/stores/test-seam';

	let director: ChoreographyDirector | undefined;
	let activeResult: RollResult | undefined;

	function errorMessage(error: unknown): string {
		return error instanceof Error ? error.message : 'Mission control could not complete that action.';
	}

	function logMovement(result: RollResult): void {
		const player = result.state.players[result.state.currentPlayerIndex];
		const name = player?.name ?? 'Commander';
		pushLog(`${name} rolled ${result.dice[0]} + ${result.dice[1]} · Sector ${String(result.movement.end).padStart(2, '0')}`);
		for (const event of result.movement.events) {
			switch (event.kind) {
				case 'earth':
					pushLog(`Earth Flyby: +${event.amount} CR Mission Grant credited`);
					break;
				case 'wormhole':
					pushLog(`${name} warped via ${event.from === 7 ? 'Wormhole Alpha' : 'Wormhole Beta'} → Sector ${event.to}`);
					break;
				case 'black-hole':
					pushLog('Event Horizon lock — roll doubles or burn 50 CR thruster fuel');
					break;
				case 'release':
					pushLog(`Escape thruster release · ${event.reason}`);
					break;
				case 'fuel':
					pushLog(`Automatic escape fuel burned · ${event.amount} CR`);
					break;
				case 'fuel-insufficient':
					pushLog(`Automatic fuel unavailable · ${event.required} CR required, ${event.available} CR available; turn resolved`);
					break;
				case 'hold':
					pushLog(`Event Horizon hold · escape attempt ${event.turns}/3`);
					break;
			}
		}
	}

	function finishRoll(): void {
		if (activeResult) {
			logMovement(activeResult);
			activeResult = undefined;
		}
		settleRoll();
	}

	function startMission(playerCount: number): void {
		director?.cancel();
		activeResult = undefined;
		startGame(playerCount);
	}

	function loadScenario(state: GameState): void {
		director?.cancel();
		activeResult = undefined;
		loadState(state);
	}

	function fastForward(): void {
		if (director) {
			director.fastForward();
			return;
		}
		activeResult = undefined;
		settleRoll(false);
	}

	function handleRoll(): void {
		if (app.busy || !director) return;
		const before = $state.snapshot(app.state);
		try {
			const result = rollGame();
			if (!result) return;
			activeResult = result;
			director.play(before, result);
		} catch (error) {
			setMessage(errorMessage(error));
		}
	}

	function handleEndTurn(): void {
		if (app.busy) return;
		try {
			endGameTurn();
		} catch (error) {
			setMessage(errorMessage(error));
		}
	}

	function handleFuel(): void {
		if (app.busy) return;
		try {
			payFuel();
			pushLog('Manual escape fuel burned · 50 CR');
		} catch (error) {
			setMessage(errorMessage(error));
		}
	}

	function handleNewGame(): void {
		director?.cancel();
		activeResult = undefined;
		returnToSetup();
	}

	onMount(() => {
		director = new ChoreographyDirector({
			onVisualState: (state) => (app.displayedState = state),
			onFlight: (frame) => (app.flight = frame),
			onDice: (dice) => (app.dice = [dice[0], dice[1]]),
			onMotion: (phase) => (app.motion = phase),
			onEffect: (kind, index, targetIndex = null) => {
				app.effect = kind;
				app.effectIndex = index;
				app.effectTargetIndex = targetIndex;
				app.effectTargetActive = false;
			},
			onEffectTarget: (active) => (app.effectTargetActive = active),
			onEarthPulse: (active) => (app.earthPulse = active),
			onSettled: finishRoll,
			onCancelled: () => {
				activeResult = undefined;
				cancelRoll();
			},
		});
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const updateMotionPreference = () => director?.setReducedMotion(media.matches);
		updateMotionPreference();
		media.addEventListener('change', updateMotionPreference);
		const removeTestSeam = installTestSeam({
			start: startMission,
			loadState: loadScenario,
			queueDice,
			getState: () => $state.snapshot(app.state),
			getDisplayedState: () => $state.snapshot(app.displayedState),
			fastForward,
		});
		return () => {
			media.removeEventListener('change', updateMotionPreference);
			removeTestSeam();
			director?.destroy();
			director = undefined;
		};
	});
</script>

{#if app.screen === 'setup'}
	<MissionSetup onStart={startMission} />
{:else}
	<main
		class="game-screen"
		data-motion={app.motion}
		data-busy={app.busy}
		data-effect={app.effect}
		data-effect-index={app.effectIndex}
		data-effect-target={app.effectTargetIndex}
		data-effect-target-active={app.effectTargetActive}
		data-earth-pulse={app.earthPulse}
		data-testid="game-screen"
	>
		<header class="game-header">
			<div class="game-brand"><span class="brand-mark" aria-hidden="true"></span><strong>SPACE MONOPOLY</strong><span>ORBITAL FLIGHT DECK</span></div>
			<div class="game-status"><span>SECTOR RING / 28</span><b>{app.busy ? 'FLIGHT IN PROGRESS' : 'TACTICAL TABLE ONLINE'}</b></div>
		</header>
		<div class="board-wrap">
			<Board
				gameState={app.displayedState}
				flight={app.flight}
				activePlayerId={app.displayedState.players[app.displayedState.currentPlayerIndex]?.id}
				motion={app.motion}
				effect={app.effect}
				effectIndex={app.effectIndex}
				effectTargetIndex={app.effectTargetIndex}
				effectTargetActive={app.effectTargetActive}
				earthPulse={app.earthPulse}
			>
				<CommandDeck
					state={app.displayedState}
					busy={app.busy}
					motion={app.motion}
					dice={app.dice}
					log={app.log}
					message={app.message}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onFuel={handleFuel}
					onNewGame={handleNewGame}
				/>
			</Board>
		</div>
	</main>
{/if}

<style>
	.game-screen { display: flex; flex-direction: column; gap: 8px; height: 100dvh; min-height: 0; padding: 10px; overflow: hidden; }
	.game-header { display: flex; flex: none; align-items: center; justify-content: space-between; min-height: 38px; padding: 0 4px; }
	.game-brand, .game-status { display: flex; align-items: center; gap: 10px; }
	.game-brand strong { font-size: 15px; letter-spacing: .08em; }
	.game-brand > span:last-child, .game-status span { font-family: var(--font-mono); font-size: 8px; letter-spacing: .12em; color: var(--micro-foreground); }
	.brand-mark { width: 17px; height: 17px; border: 1px solid var(--primary); border-radius: 50%; box-shadow: inset 0 0 0 4px var(--background), inset 0 0 0 5px var(--signal-violet); }
	.game-status { flex-direction: column; align-items: flex-end; gap: 2px; }
	.game-status b { font-family: var(--font-mono); font-size: 8px; font-weight: 400; letter-spacing: .1em; color: var(--signal-mint); }
	.board-wrap { flex: 1; min-height: 0; }
	@media (max-width: 700px) {
		.game-screen { height: auto; min-height: 100dvh; padding: 8px; overflow: visible; }
		.game-header { min-height: 32px; }
		.game-brand { gap: 6px; }
		.game-brand strong { font-size: 12px; }
		.game-brand > span:last-child, .game-status span { display: none; }
		.game-status b { font-size: 7px; }
		.board-wrap { flex: none; }
	}
</style>
