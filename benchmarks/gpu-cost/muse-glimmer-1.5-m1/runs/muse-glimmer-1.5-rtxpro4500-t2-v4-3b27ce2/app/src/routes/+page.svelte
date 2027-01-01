<script lang="ts">
	import {
		ARRIVAL_MS,
		DICE_SETTLE_MS,
		DICE_TUMBLE_MS,
		prefersReducedMotion,
		stepDelayFor,
		WARP_MS
	} from '$lib/choreography';
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, Player, RollEvent } from '$lib/engine/types';

	type DicePair = readonly [number, number];

	let game = $state<GameState | null>(null);
	let dice = $state<readonly [number, number]>([1, 1]);
	let rolling = $state(false);
	let busy = $state(false);
	let settled = $state(true);
	let display = $state<Record<number, number>>({});
	let log = $state<string[]>([]);
	let timers: ReturnType<typeof setTimeout>[] = [];
	let generation = 0;

	const diceQueue: DicePair[] = [];
	$effect(() => {
		if (new URLSearchParams(window.location.search).get('e2e') !== '1') return;
		Object.assign(window, {
			__xspaceQueueDice: (pairs: DicePair[]) => {
				diceQueue.push(...pairs);
			}
		});
	});

	function clearTimers() {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}
	function after(ms: number, gen: number, fn: () => void) {
		timers.push(
			setTimeout(() => {
				if (gen === generation) fn();
			}, ms)
		);
	}

	function launch(count: 2 | 3 | 4) {
		generation++;
		clearTimers();
		game = createGame(count);
		display = Object.fromEntries(game.players.map((p) => [p.id, 0]));
		dice = [1, 1];
		busy = false;
		settled = true;
		log = [`${game.players[0]?.name} takes the helm. All ships docked at Earth.`];
	}

	function displayPosition(player: Player): number {
		return display[player.id] ?? player.position;
	}

	function describe(event: RollEvent): string {
		const p = game?.players.find((x) => x.id === event.playerId);
		const who = p?.name ?? `Player ${event.playerId + 1}`;
		if (event.trapped === 'stayed') return `${who} is trapped in the Event Horizon (attempt ${p?.blackHoleTurns}).`;
		if (event.trapped === 'escaped-payment') return `${who} burned 50 CR thruster fuel and escaped the Black Hole.`;
		if (event.trapped === 'escaped-doubles') return `${who} rolled doubles and escaped the Black Hole!`;
		let msg = `${who} rolled ${event.dice.join(' + ')} → Sector ${String(event.to).padStart(2, '0')}`;
		if (event.warp) msg += ` · Warped ${String(event.warp.from).padStart(2, '0')} → ${String(event.warp.to).padStart(2, '0')}`;
		if (event.earthPayout) msg += ' · Earth Flyby: +200 CR Mission Grant';
		if (event.trapped === 'entered') msg += ' · Event Horizon lock!';
		return msg;
	}

	function handleRoll() {
		if (!game || busy) return;
		const gen = ++generation;
		const next = rollDiceAndMove(game, {
			dice: diceQueue.shift(),
			rng: () => Math.random()
		});
		const event = next.lastEvent;
		game = next;
		if (!event) return;
		dice = event.dice;
		log = [...log, describe(event)];
		const actor = next.players.find((p) => p.id === event.playerId);
		if (prefersReducedMotion()) {
			display = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			settled = true;
			busy = false;
			rolling = false;
			return;
		}
		busy = true;
		settled = false;
		rolling = true;
		if (!actor) return;
		const step = stepDelayFor(event.dicePath.length, !!event.warp);
		after(DICE_TUMBLE_MS, gen, () => {
			if (gen !== generation) return;
			rolling = false;
			let elapsed = DICE_SETTLE_MS;
			for (const pos of event.dicePath) {
				after(elapsed, gen, () => {
					if (gen !== generation) return;
					display = { ...display, [actor.id]: pos };
				});
				elapsed += step;
			}
			if (event.warp) {
				after(elapsed, gen, () => {
					if (gen !== generation) return;
					display = { ...display, [actor.id]: event.to };
				});
				elapsed += WARP_MS;
			} else {
				after(elapsed, gen, () => {
					if (gen !== generation) return;
					display = { ...display, [actor.id]: event.to };
				});
			}
			after(elapsed + ARRIVAL_MS, gen, () => {
				display = Object.fromEntries(game?.players.map((p) => [p.id, p.position]) ?? []);
				settled = true;
				busy = false;
			});
		});
	}

	function handleEndTurn() {
		if (!game || busy) return;
		game = endTurn(game);
		const current = game.players[game.currentPlayerIndex];
		if (current) log = [...log, `Turn handoff: ${current.name}.`];
	}

	function handlePayEscape() {
		if (!game || busy) return;
		const next = payBlackHoleEscape(game);
		if (next === game) return;
		game = next;
		if (next.lastEvent) log = [...log, describe(next.lastEvent)];
	}

	$effect(() => {
		return () => {
			generation++;
			clearTimers();
		};
	});
</script>

{#if !game}
	<SetupScreen onLaunch={launch} />
{:else}
	<main class="board-page">
		<Board players={game.players} {displayPosition} {settled} currentPlayerId={game.players[game.currentPlayerIndex]?.id ?? 0}>
			<CommandDeck
				state={game}
				{dice}
				{rolling}
				{busy}
				{log}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayEscape={handlePayEscape}
				onNewGame={() => (game = null)}
			/>
		</Board>
	</main>
{/if}

<style>
	.board-page { height: 100dvh; display: flex; padding: 8px; box-sizing: border-box; }
	.board-page > :global(*) { flex: 1; min-height: 0; }
	@media (max-width: 480px) { .board-page { padding: 4px; } }
</style>
