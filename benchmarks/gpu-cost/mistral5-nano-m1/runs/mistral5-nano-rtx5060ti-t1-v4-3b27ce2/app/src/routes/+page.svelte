<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Board from '$lib/components/board/Board.svelte';
	import { Choreography, type FlightState, type SpecialFx } from '$lib/components/board/choreography';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import type { PlayerCount, RollResult } from '$lib/engine/types';
	import { game } from '$lib/stores/game.svelte';

	const choreography = new Choreography();
	let reducedMotion = $state(false);
	let fx = $state<SpecialFx>(null);
	let earthFx = $state(false);
	let flight = $state<FlightState | null>(null);
	let diceLocked = $state(false);
	let activePlayerId = $derived(game.state.players[game.state.currentPlayerIndex]?.id);

	onMount(() => {
		const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		const updateMotion = (): void => {
			reducedMotion = motionQuery.matches;
			if (reducedMotion) {
				choreography.cancel();
				diceLocked = true;
				if (game.busy) game.cancelRoll();
			}
		};
		updateMotion();
		motionQuery.addEventListener('change', updateMotion);

		const e2e = new URLSearchParams(window.location.search).get('e2e') === '1';
		if (e2e) {
			window.__SPACE_MONOPOLY_E2E__ = {
				queueDice: (rolls) => game.queueDice(rolls),
				loadScenario: (scenario) => game.loadScenario(scenario),
			};
		}
		const onKeydown = (event: KeyboardEvent): void => {
			if (event.key === 'Escape' && (game.busy || fx || earthFx || flight)) skipChoreography();
		};
		window.addEventListener('keydown', onKeydown);

		return () => {
			choreography.cancel();
			motionQuery.removeEventListener('change', updateMotion);
			window.removeEventListener('keydown', onKeydown);
			if (e2e) delete window.__SPACE_MONOPOLY_E2E__;
		};
	});

	function revealTile(position: number): void {
		if (window.innerWidth > 600) return;
		const tile = document.querySelector<HTMLElement>(`[data-space-index="${position}"]`);
		const deck = document.querySelector<HTMLElement>('[data-action-deck]');
		if (!tile || !deck) return;
		const tileRect = tile.getBoundingClientRect();
		const deckRect = deck.getBoundingClientRect();
		const visibleTop = 8;
		const visibleBottom = deckRect.top - 8;
		let delta = 0;
		if (tileRect.bottom > visibleBottom) delta = tileRect.bottom - visibleBottom;
		else if (tileRect.top < visibleTop) delta = tileRect.top - visibleTop;
		if (delta !== 0) window.scrollBy({ top: delta, left: 0, behavior: 'auto' });
	}

	function clearFlightEffects(): void {
		fx = null;
		earthFx = false;
		flight = null;
	}

	function startMission(count: PlayerCount): void {
		choreography.cancel();
		clearFlightEffects();
		diceLocked = false;
		game.startMission(count);
		void tick().then(() => {
			window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
			revealTile(game.state.players[0]?.position ?? 0);
		});
	}

	function playResult(result: RollResult): void {
		clearFlightEffects();
		diceLocked = false;
		void choreography.play(
			result,
			{
				onHop: (nextFlight) => {
					flight = nextFlight;
					revealTile(nextFlight.to);
				},
				onFlightEnd: () => {
					flight = null;
				},
				onStep: (playerId, position) => {
					game.setViewPosition(playerId, position);
					if (fx?.kind === 'warp' && position === fx.from) revealTile(fx.to);
					else if (fx?.kind === 'black-hole' && position === fx.index) revealTile(fx.index);
					else revealTile(position);
				},
				onFx: (nextFx) => {
					fx = nextFx;
					if (nextFx?.kind === 'warp') revealTile(nextFx.to);
					if (nextFx?.kind === 'black-hole') revealTile(nextFx.index);
				},
				onEarthFx: (active) => {
					earthFx = active;
					// An active special flight keeps its destination in view;
					// scrolling to Earth would hide the ship and warp exit.
					if (active && !fx) revealTile(0);
				},
				onDiceLocked: () => {
					diceLocked = true;
				},
				onSettled: () => {
					flight = null;
					diceLocked = true;
					game.completeRoll();
					revealTile(result.to);
				},
			},
			reducedMotion,
		);
	}

	function roll(): void {
		const result = game.roll();
		if (result) {
			revealTile(result.from);
			playResult(result);
		}
	}

	function payEscape(): void {
		const result = game.payEscape();
		if (result) {
			revealTile(result.from);
			playResult(result);
		}
	}

	function endTurn(): void {
		choreography.cancel();
		clearFlightEffects();
		diceLocked = false;
		game.endTurn();
	}

	function skipChoreography(): void {
		choreography.cancel();
		clearFlightEffects();
		diceLocked = true;
		game.cancelRoll();
	}

	function reset(): void {
		choreography.cancel();
		clearFlightEffects();
		diceLocked = false;
		game.reset();
		void tick().then(() => window.scrollTo({ top: 0, left: 0, behavior: 'auto' }));
	}
</script>

{#if game.screen === 'setup'}
	<SetupScreen onStart={startMission} />
{:else}
	<main
		class="game-screen"
		data-screen="board"
		data-settled={!game.busy}
		data-dice-locked={diceLocked}
	>
		<Board gameState={game.viewState} {activePlayerId} {fx} {earthFx} {flight}>
			{#snippet hud()}
				<CommandDeck
					gameState={game.viewState}
					busy={game.busy}
					lastResult={game.lastResult}
					{diceLocked}
					dispatch={game.dispatch}
					fxActive={fx !== null || earthFx || flight !== null}
					onRoll={roll}
					onEndTurn={endTurn}
					onPayEscape={payEscape}
					onReset={reset}
					onSkip={skipChoreography}
				/>
			{/snippet}
		</Board>
	</main>
{/if}

<style>
	.game-screen { --dock-h: min(48dvh, 400px); width: 100%; min-height: 100dvh; overflow-x: hidden; }
	@media (max-width: 600px) {
		.game-screen { --dock-h: min(52dvh, 440px); overflow-x: clip; }
	}
</style>
