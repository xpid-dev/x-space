<script lang="ts">
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import Board from "$lib/components/board/Board.svelte";
	import { ChoreographyDirector } from "$lib/components/board/choreography";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, MoveRecord, PlayerCount } from "$lib/engine/types";

	function parseDiceQueue(): [number, number][] {
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (raw === null) return [];
		const values = raw
			.split(",")
			.map((token) => Number(token.trim()))
			.filter((value) => value % 1 === 0 && value >= 1 && value <= 6);
		const pairs: [number, number][] = [];
		for (let i = 0; i + 1 < values.length; i += 2) {
			const first = values[i];
			const second = values[i + 1];
			if (first !== undefined && second !== undefined) pairs.push([first, second]);
		}
		return pairs;
	}

	let screen: "setup" | "board" = $state("setup");
	let playerCount: PlayerCount = $state(2);
	let game: GameState | null = $state(null);
	let displayPositions: Record<number, number> = $state({});
	let displayDice: [number, number] | null = $state(null);
	let tumbling = $state(false);
	let animating = $state(false);
	let log: string[] = $state([]);
	let reducedMotion = $state(false);
	let diceQueue: [number, number][] = $state(parseDiceQueue());

	const director = new ChoreographyDirector();

	$effect(() => {
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = media.matches;
		const onChange = (event: MediaQueryListEvent) => (reducedMotion = event.matches);
		media.addEventListener("change", onChange);
		return () => media.removeEventListener("change", onChange);
	});

	$effect(() => {
		return () => director.cancel();
	});

	function launch() {
		director.cancel();
		const next = createGame(playerCount);
		game = next;
		displayPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
		displayDice = null;
		tumbling = false;
		animating = false;
		log = [`Mission launched — ${playerCount} commanders deployed from Earth.`];
		screen = "board";
	}

	function describeMove(record: MoveRecord, state: GameState): string {
		const player = state.players[record.playerId];
		const name = player?.name.toUpperCase() ?? "UNKNOWN";
		if (record.autoPaid) return `${name} auto-paid 50 CR thruster fuel — free of the Event Horizon.`;
		if (!record.escaped && record.path.length === 0) {
			return `${name} is trapped — failed escape roll (${record.dice[0]}+${record.dice[1]}).`;
		}
		let text = `${name} rolled ${record.dice[0]}+${record.dice[1]} → Sector ${String(record.to).padStart(2, "0")}`;
		if (record.warp === "alpha") text += " · warped via Wormhole Alpha";
		if (record.warp === "beta") text += " · warped via Wormhole Beta";
		if (record.escaped) text += " · escaped the Black Hole on doubles";
		if (record.trapped) text += " · Event Horizon lock!";
		if (record.earthGrant) text += " · Earth Flyby: +200 CR Mission Grant credited";
		return text;
	}

	function handleRoll() {
		if (game === null || game.hasRolled || animating) return;
		const injected = diceQueue.shift();
		const next =
			injected !== undefined
				? rollDiceAndMove(game, injected)
				: rollDiceAndMove(game, undefined, () => Math.random());
		if (next.lastMove === null) return;
		const record = next.lastMove;
		game = next;
		displayDice = record.dice;
		tumbling = true;
		animating = true;
		log = [...log, describeMove(record, next)];
		const playerId = record.playerId;
		director.play(
			record,
			reducedMotion,
			(position) => {
				displayPositions = { ...displayPositions, [playerId]: position };
			},
			() => {
				// Engine already settled; snap display to the final position.
				displayPositions = { ...displayPositions, [playerId]: record.to };
				tumbling = false;
				animating = false;
			},
		);
	}

	function handlePayEscape() {
		if (game === null || animating) return;
		const next = payBlackHoleEscape(game);
		if (next === game) return;
		game = next;
		log = [...log, `${next.players[next.currentPlayerIndex]?.name.toUpperCase() ?? ""} burned 50 CR thruster fuel — free of the Event Horizon.`];
	}

	function handleEndTurn() {
		if (game === null || animating) return;
		game = endTurn(game);
	}

	function handleNewGame() {
		director.cancel();
		screen = "setup";
		game = null;
		animating = false;
		tumbling = false;
	}
</script>

{#if screen === "setup"}
	<SetupScreen
		{playerCount}
		onPlayerCount={(count: PlayerCount) => {
			playerCount = count;
		}}
		onLaunch={launch}
	/>
{:else if game}
	<div class="flex h-dvh flex-col overflow-hidden">
		<header class="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border px-3 sm:h-11">
			<span class="font-display text-xs font-bold tracking-[0.14em] sm:text-sm sm:tracking-[0.2em]">SPACE MONOPOLY</span>
			<span class="hidden font-mono text-[10px] tracking-[0.14em] text-muted-foreground min-[480px]:block">
				TACTICAL STAR CHART · 28 SECTORS
			</span>
		</header>
		<div class="min-h-0 flex-1 p-1 sm:p-2">
			<Board {game} {displayPositions}>
				<CommandDeck
					{game}
					{displayDice}
					{tumbling}
					{animating}
					{log}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayEscape={handlePayEscape}
					onNewGame={handleNewGame}
				/>
			</Board>
		</div>
	</div>
{/if}
