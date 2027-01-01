<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import {
		TIMING,
		captureRemainder,
		earthDuration,
		makeSeededRoller,
		parseDiceQueue,
		seedFromSearch,
		warpRemainder,
		type BoardFx,
	} from "$lib/choreography";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { DiceRoll, GameState } from "$lib/engine/types";
	import { onMount } from "svelte";

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState | null>(null);
	let visualPositions = $state<number[]>([]);
	let animating = $state(false);
	let tumbling = $state(false);
	let fx = $state<BoardFx>(null);
	let fxToken = 0;
	let displayDice = $state<DiceRoll>({ d1: 1, d2: 1 });
	let log = $state<string[]>([]);

	let diceQueue: DiceRoll[] = [];
	let queueIndex = 0;
	let seededRoller = makeSeededRoller(42);
	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];

	onMount(() => {
		diceQueue = parseDiceQueue(window.location.search);
		seededRoller = makeSeededRoller(seedFromSearch(window.location.search));
	});

	function cancelChoreography() {
		generation += 1;
		fxToken += 1;
		for (const id of timers) clearTimeout(id);
		timers = [];
		animating = false;
		tumbling = false;
		fx = null;
	}

	/** Show a set-piece, clearing it after `duration` unless superseded. */
	function showFx(next: Exclude<BoardFx, null>, duration: number) {
		const token = ++fxToken;
		fx = next;
		schedule(() => {
			if (token === fxToken) fx = null;
		}, duration);
	}

	function schedule(fn: () => void, delay: number) {
		const gen = generation;
		const id = setTimeout(() => {
			if (gen === generation) fn();
		}, delay);
		timers.push(id);
	}

	function pushLog(entry: string) {
		log = [...log.slice(-7), entry];
	}

	function launch(count: number) {
		cancelChoreography();
		game = createGame(count);
		visualPositions = game.players.map(() => 0);
		log = [];
		queueIndex = 0;
		displayDice = { d1: 1, d2: 1 };
		screen = "board";
	}

	function handleRoll() {
		if (!game || animating || game.phase !== "awaiting-roll") return;
		const dice = diceQueue[queueIndex] ?? seededRoller();
		queueIndex += 1;
		const next = rollDiceAndMove(game, dice);
		if (next === game || !next.lastMove) return;
		const move = next.lastMove;
		const mover = next.players[move.playerId];
		if (!mover) return;
		pushLog(`${mover.name} rolled ${dice.d1}+${dice.d2} = ${dice.d1 + dice.d2}`);
		if (move.warpedTo !== undefined) {
			pushLog(
				move.from <= 7 || move.path[move.path.length - 1] === 7
					? `${mover.name} warped via Wormhole Alpha → Sector 21`
					: `${mover.name} warped via Wormhole Beta → Sector 07 · Earth grant +200 CR`,
			);
		} else if (move.earthPassed) {
			pushLog("Earth Flyby: +200 CR Mission Grant credited");
		}
		if (move.trapped) pushLog("Event Horizon lock — roll doubles or burn 50 CR thruster fuel");
		if (move.path.length === 0 && !move.trapped) pushLog(`${mover.name} remains trapped in the Black Hole`);

		const reduced =
			typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (reduced) {
			game = next;
			visualPositions = next.players.map((p) => p.position);
			displayDice = dice;
			return;
		}

		animating = true;
		tumbling = true;
		displayDice = dice;
		const finish = () => {
			fxToken += 1;
			fx = null;
			game = next;
			visualPositions = next.players.map((p) => p.position);
			animating = false;
			tumbling = false;
		};
		const lastHopAt = TIMING.dice + Math.max(0, move.path.length - 1) * TIMING.step;
		move.path.forEach((position, i) => {
			schedule(() => {
				visualPositions = visualPositions.map((pos, id) => (id === move.playerId ? position : pos));
			}, TIMING.dice + i * TIMING.step);
		});
		// Earth Flyby: ring pulse + badge concurrent with the hop onto space 0.
		const earthHop = move.path.indexOf(0);
		if (move.earthPassed && earthHop >= 0) {
			schedule(
				() => showFx({ kind: "earth", space: 0 }, earthDuration()),
				TIMING.dice + earthHop * TIMING.step,
			);
		}
		if (move.warpedTo !== undefined) {
			// Warp beat (750ms) overlaps the final hop; remainder runs after it.
			schedule(
				() =>
					showFx(
						{ kind: "warp", from: move.path[move.path.length - 1] ?? move.from, to: move.warpedTo ?? 0 },
						warpRemainder(),
					),
				lastHopAt,
			);
			schedule(finish, lastHopAt + warpRemainder());
		} else if (move.trapped && move.path.length > 0) {
			schedule(() => showFx({ kind: "capture", space: 14 }, captureRemainder()), lastHopAt);
			schedule(finish, lastHopAt + captureRemainder());
		} else if (move.path.length > 0) {
			schedule(finish, lastHopAt + TIMING.arrival);
		} else {
			schedule(finish, TIMING.dice + TIMING.settle);
		}
	}

	function handleEndTurn() {
		if (!game || animating) return;
		const next = endTurn(game);
		if (next === game) return;
		game = next;
		visualPositions = next.players.map((p) => p.position);
		const nextPlayer = next.players[next.currentPlayerIndex];
		if (nextPlayer) pushLog(`Flight deck to ${nextPlayer.name}`);
	}

	function handlePayEscape() {
		if (!game || animating) return;
		const next = payBlackHoleEscape(game);
		if (next === game) return;
		game = next;
		pushLog(`${next.players[game.currentPlayerIndex]?.name ?? "Commander"} burned 50 CR thruster fuel — freed in place`);
	}

	function handleNewGame() {
		cancelChoreography();
		game = null;
		visualPositions = [];
		log = [];
		screen = "setup";
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<Board
		players={game.players}
		{visualPositions}
		activePlayerId={game.players[game.currentPlayerIndex]?.id ?? 0}
		{fx}
		gameState={game}
	>
		{#snippet center({ gameState })}
			<CommandDeck
				game={gameState}
				{displayDice}
				{tumbling}
				{animating}
				{log}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayEscape={handlePayEscape}
				onNewGame={handleNewGame}
			/>
		{/snippet}
	</Board>
{/if}
