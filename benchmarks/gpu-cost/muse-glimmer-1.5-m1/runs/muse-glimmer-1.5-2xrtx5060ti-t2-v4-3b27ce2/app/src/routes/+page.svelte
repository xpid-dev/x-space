<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, PlayerCount } from "$lib/engine/types";
	import { onDestroy } from "svelte";

	let game: GameState | null = $state(null);
	let visualPositions: Record<number, number> = $state({});
	let rolling = $state(false);
	let animating = $state(false);
	let log: string[] = $state([]);

	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let reducedMotion = false;

	function parseDiceQueue(): number[] {
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (!raw) return [];
		return raw
			.split(",")
			.map((part) => Number.parseInt(part.trim(), 10))
			.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
	}
	let diceQueue: number[] = $state([]);
	let queueIndex = 0;

	function nextDice(): [number, number] {
		if (queueIndex + 1 < diceQueue.length) {
			const pair: [number, number] = [diceQueue[queueIndex] as number, diceQueue[queueIndex + 1] as number];
			queueIndex += 2;
			return pair;
		}
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
	}

	function schedule(fn: () => void, ms: number, gen: number) {
		if (reducedMotion || ms <= 0) {
			fn();
			return;
		}
		timers.push(
			setTimeout(() => {
				if (gen === generation) fn();
			}, ms),
		);
	}

	function clearTimers() {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}

	function launch(count: PlayerCount) {
		generation++;
		clearTimers();
		reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		diceQueue = parseDiceQueue();
		queueIndex = 0;
		game = createGame(count);
		visualPositions = Object.fromEntries(game.players.map((p) => [p.id, 0]));
		log = ["Mission launched. All fleets docked at Earth (00)."];
		rolling = false;
		animating = false;
	}

	function handleRoll() {
		if (!game || animating) return;
		const current = game.players[game.currentPlayerIndex];
		if (!current || current.hasRolled) return;
		const startPos = current.position;
		const wasTrapped = current.inBlackHole;
		const next = rollDiceAndMove(game, nextDice);
		if (next === game) return;
		game = next;
		const dice = next.dice as [number, number];
		const player = next.players[next.currentPlayerIndex] as typeof current;
		const gen = generation;
		animating = true;
		rolling = true;

		const total = dice[0] + dice[1];
		// Dice-path entry: step the dice amount only; warp is a separate beat.
		let entry = startPos;
		for (let i = 0; i < total; i++) entry = (entry + 1) % 28;
		const warped = entry !== player.position;
		const trappedNow = player.position === 14 && player.inBlackHole;

		const diceMs = reducedMotion ? 0 : 700;
		const settleMs = reducedMotion ? 0 : 180;
		const stepMs = warped || trappedNow ? 160 : 170;
		const effectMs = warped || trappedNow ? 400 : 200;

		const messages: string[] = [];
		if (wasTrapped && dice[0] === dice[1]) messages.push(`${current.name} rolled doubles — free from the Event Horizon!`);
		if (wasTrapped && dice[0] !== dice[1] && player.position === 14) {
			messages.push(player.inBlackHole ? `${current.name} failed to escape (${player.blackHoleTurns}/3).` : `${current.name} auto-paid 50 CR and broke free.`);
		}
		if (!wasTrapped || dice[0] === dice[1]) {
			if (warped) messages.push(`${current.name} warped via ${entry === 7 ? "Wormhole Alpha" : "Wormhole Beta"} → Sector ${player.position}`);
			else if (trappedNow) messages.push(`${current.name} captured by the Black Hole at Sector 14`);
			else if (player.credits > current.credits) messages.push(`Earth Flyby: +200 CR Mission Grant credited to ${current.name}`);
		}

		if (reducedMotion) {
			visualPositions = { ...visualPositions, [current.id]: player.position };
			rolling = false;
			animating = false;
			if (messages.length) log = [...messages, ...log].slice(0, 12);
			return;
		}

		// Trapped non-doubles: the engine keeps the ship at sector 14 (failure
		// count / auto-pay only) — dice tumble, then settle in place. Never
		// step the ship out of the Black Hole and snap it back.
		if (wasTrapped && dice[0] !== dice[1]) {
			schedule(
				() => {
					rolling = false;
					animating = false;
					if (messages.length) log = [...messages, ...log].slice(0, 12);
				},
				diceMs + settleMs,
				gen,
			);
			return;
		}

		// Beat 1: dice tumble + settle. Beat 2: stepped flight.
		schedule(
			() => {
				rolling = false;
				let pos = startPos;
				for (let step = 0; step < total; step++) {
					const stepPos = (pos + 1) % 28;
					pos = stepPos;
					const hopPos = stepPos;
					schedule(
						() => {
							visualPositions = { ...visualPositions, [current.id]: hopPos };
						},
						stepMs * (step + 1),
						gen,
					);
				}
				// Warp / capture / arrival beat after the final hop.
				schedule(
					() => {
						if (warped || trappedNow) visualPositions = { ...visualPositions, [current.id]: player.position };
						animating = false;
						if (messages.length) log = [...messages, ...log].slice(0, 12);
					},
					stepMs * total + effectMs,
					gen,
				);
			},
			diceMs + settleMs,
			gen,
		);
	}

	function handleEndTurn() {
		if (!game || animating) return;
		const next = endTurn(game);
		if (next !== game) {
			const nextPlayer = next.players[next.currentPlayerIndex];
			log = [`Turn handoff — ${nextPlayer?.name ?? "next commander"} on deck.`, ...log].slice(0, 12);
			game = next;
		}
	}

	function handlePayEscape() {
		if (!game || animating) return;
		const next = payBlackHoleEscape(game);
		if (next !== game) {
			log = [`Escape thrusters burned: 50 CR. Ship free.`, ...log].slice(0, 12);
			game = next;
		}
	}

	function handleNewGame() {
		generation++;
		clearTimers();
		animating = false;
		rolling = false;
		game = null;
	}

	onDestroy(() => {
		generation++;
		clearTimers();
	});
</script>

{#if !game}
	<SetupScreen onLaunch={launch} />

{:else}
	<div class="flex h-dvh w-full flex-col overflow-hidden bg-background p-2 sm:p-3" data-testid="game-screen">
		<div class="min-h-0 flex-1">
			<Board players={game.players} {visualPositions} currentPlayerIndex={game.currentPlayerIndex}>
				<CommandDeck state={game} {rolling} {animating} {log} onRoll={handleRoll} onEndTurn={handleEndTurn} onPayEscape={handlePayEscape} onNewGame={handleNewGame} />
			</Board>
		</div>
	</div>
{/if}
