<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState } from "$lib/engine/types";

	// Choreography budget (DESIGN-BRIEF §5, worst case ≤ 3.2s):
	// dice 600 + settle 100 + 12 steps × 175 + arrival 150 = 2,950ms.
	// Warp/capture durations shrink to fit the remaining 3,150ms budget.
	const DICE_MS = 600;
	const DICE_SETTLE_MS = 100;
	const STEP_MS = 175;
	const ARRIVAL_MS = 150;
	const BUDGET_MS = 3150;
	const WARP_MAX_MS = 850;
	const CAPTURE_MS = 650;

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState>(createGame(2));
	let displayPositions = $state<Record<number, number>>({});
	let diceValues = $state<[number, number]>([1, 1]);
	let rolling = $state(false);
	let animating = $state(false);
	let log = $state<{ id: number; text: string }[]>([]);
	let logSeq = 0;
	let reducedMotion = $state(false);
	let box = $state({ width: 1024, height: 640 });
	let boardWrap = $state<HTMLElement | null>(null);
	let animGen = 0;

	const compact = $derived(box.width < 640);
	const cols = $derived(compact ? 4 : Math.min(11, Math.max(5, Math.round((16 * box.width) / (box.width + box.height)))));
	const rows = $derived(16 - cols);

	// Deterministic test seam: ?dice=3,4,1,2 consumed in order; then Math.random.
	let diceQueue: [number, number][] = [];
	if (typeof window !== "undefined") {
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (raw) {
			const nums = raw.split(",").map((n) => Number.parseInt(n, 10)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
			for (let i = 0; i + 1 < nums.length; i += 2) {
				const a = nums[i];
				const b = nums[i + 1];
				if (a !== undefined && b !== undefined) diceQueue.push([a, b]);
			}
		}
	}
	function roller(): [number, number] {
		const next = diceQueue.shift();
		if (next) return next;
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
	}

	function delay(ms: number): Promise<void> {
		return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
	}

	function pushLog(entry: string) {
		logSeq += 1;
		log = [{ id: logSeq, text: entry }, ...log].slice(0, 30);
	}

	function launch(playerCount: 2 | 3 | 4) {
		animGen += 1;
		game = createGame(playerCount);
		displayPositions = Object.fromEntries(game.players.map((p) => [p.id, 0]));
		diceValues = [1, 1];
		rolling = false;
		animating = false;
		logSeq += 1;
		log = [{ id: logSeq, text: "Mission launched — all ships on Earth (Sector 00)." }];
		screen = "board";
	}

	function newGame() {
		animGen += 1;
		animating = false;
		rolling = false;
		screen = "setup";
	}

	function handleEndTurn() {
		if (animating) return;
		game = endTurn(game);
		const next = game.players[game.currentPlayerIndex];
		if (next) pushLog(`${next.name} takes the helm.`);
	}

	function handlePayEscape() {
		if (animating) return;
		const active = game.players[game.currentPlayerIndex];
		if (!active?.inBlackHole) return;
		try {
			game = payBlackHoleEscape(game);
			pushLog(`${active.name} burns 50 CR thruster fuel and escapes the Black Hole.`);
		} catch {
			pushLog(`${active.name} cannot pay 50 CR — roll doubles to escape.`);
		}
	}

	async function handleRoll() {
		if (animating) return;
		const gen = ++animGen;
		const state = game;
		const player = state.players[state.currentPlayerIndex];
		if (!player) return;
		const startPos = displayPositions[player.id] ?? player.position;
		const result = rollDiceAndMove(state, roller);
		const finalPos = result.state.players[player.id]?.position ?? startPos;
		game = result.state;
		animating = true;
		rolling = true;
		const [d1, d2] = result.dice.dice;
		pushLog(`${player.name} rolls ${d1} + ${d2} = ${result.dice.total}.`);
		if (result.earthGrant > 0) pushLog(`Earth Flyby: +${result.earthGrant} CR Mission Grant credited to ${player.name}.`);
		if (result.warpedFrom !== null) pushLog(`${player.name} warped via Sector ${result.warpedFrom} → Sector ${finalPos}.`);
		if (result.trapped) pushLog(`Event Horizon lock — ${player.name} is trapped. Roll doubles or burn 50 CR.`);
		if (result.autoPaid) pushLog(`${player.name} auto-pays 50 CR on the 3rd trapped roll and escapes in place.`);

		if (reducedMotion) {
			diceValues = [d1, d2];
			rolling = false;
			displayPositions = { ...displayPositions, [player.id]: finalPos };
			animating = false;
			return;
		}
		await delay(DICE_MS);
		if (gen !== animGen) return;
		diceValues = [d1, d2];
		rolling = false;
		await delay(DICE_SETTLE_MS);
		if (gen !== animGen) return;

		const stayed = result.path.length === 1 && result.path[0] === startPos;
		if (stayed) {
			await delay(ARRIVAL_MS);
			if (gen === animGen) animating = false;
			return;
		}
		let elapsed = DICE_MS + DICE_SETTLE_MS;
		for (const step of result.path) {
			displayPositions = { ...displayPositions, [player.id]: step };
			await delay(STEP_MS);
			elapsed += STEP_MS;
			if (gen !== animGen) return;
		}
		if (result.warpedFrom !== null) {
			const warpMs = Math.min(WARP_MAX_MS, Math.max(350, BUDGET_MS - elapsed));
			await delay(warpMs);
			if (gen !== animGen) return;
			displayPositions = { ...displayPositions, [player.id]: finalPos };
		} else if (result.trapped) {
			await delay(Math.min(CAPTURE_MS, Math.max(300, BUDGET_MS - elapsed)));
			if (gen !== animGen) return;
		} else {
			await delay(ARRIVAL_MS);
			if (gen !== animGen) return;
		}
		animating = false;
	}

	$effect(() => {
		const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => (reducedMotion = mq.matches);
		update();
		mq.addEventListener("change", update);
		return () => mq.removeEventListener("change", update);
	});

	$effect(() => {
		const el = boardWrap;
		if (!el) return;
		const update = () => {
			box = { width: el.clientWidth, height: el.clientHeight };
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	});
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else}
	<div class="flex h-dvh flex-col overflow-hidden" data-animating={animating} data-screen="board">
		<div
			class={compact ? "h-[62dvh] shrink-0 p-2" : "min-h-0 flex-1 p-2"}
			bind:this={boardWrap}
		>
			<Board players={game.players} {displayPositions} {cols} {rows} {compact}>
				{#snippet deck()}
					<CommandDeck
						{game}
						{diceValues}
						{rolling}
						{animating}
						{reducedMotion}
						{log}
						onRoll={handleRoll}
						onEndTurn={handleEndTurn}
						onPayEscape={handlePayEscape}
						onNewGame={newGame}
					/>
				{/snippet}
			</Board>
		</div>
		{#if compact}
			<div class="min-h-0 flex-1 overflow-y-auto p-2 pt-0">
				<CommandDeck
					{game}
					{diceValues}
					{rolling}
					{animating}
					{reducedMotion}
					{log}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayEscape={handlePayEscape}
					onNewGame={newGame}
				/>
			</div>
		{/if}
	</div>
{/if}
