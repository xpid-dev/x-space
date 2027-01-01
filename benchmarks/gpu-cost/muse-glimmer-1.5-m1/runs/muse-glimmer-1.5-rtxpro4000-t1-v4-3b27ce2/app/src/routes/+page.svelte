<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import { isReducedMotion, planChoreography } from '$lib/choreography';
	import { createGame, endTurn, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import { onDestroy } from 'svelte';

	type Screen = 'setup' | 'board';

	let screen: Screen = $state('setup');
	let game: GameState | null = $state(null);
	let displayPositions: Record<number, number> = $state({});
	let dice: [number, number] | null = $state(null);
	let tumbling = $state(false);
	let busy = $state(false);
	let hoppingPlayerId: number | undefined = $state(undefined);
	let fx: string | null = $state(null);
	let log: string[] = $state([]);
	let generation = 0;

	const rollQueue: Array<[number, number]> = [];

	function sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	/** Queue-backed rng for the E2E seam; falls back to a real random source. */
	function nextRng(): () => number {
		const queued = rollQueue.shift();
		if (queued) {
			const values = queued.map((d) => (d - 0.5) / 6);
			let i = 0;
			return () => values[i++] ?? 0.5;
		}
		return () => Math.random();
	}

	function pushLog(entry: string) {
		log = [entry, ...log].slice(0, 30);
	}

	function launch(count: number) {
		generation += 1;
		game = createGame(count);
		displayPositions = Object.fromEntries(game.players.map((p) => [p.id, p.position]));
		dice = null;
		fx = null;
		log = [`MISSION LAUNCHED · ${count} COMMANDERS ABOARD`];
		screen = 'board';
	}

	function resetToSetup() {
		generation += 1;
		busy = false;
		tumbling = false;
		screen = 'setup';
		game = null;
	}

	async function handleRoll(payFuel: boolean) {
		if (!game || busy) return;
		const gen = ++generation;
		const active = game.players[game.currentPlayerIndex];
		if (!active) return;
		busy = true;
		// Engine settles synchronously; the view animates toward it.
		const result = rollDiceAndMove(game, nextRng(), { payFuel });
		game = result.state;
		dice = result.roll;
		const hasSpecial = result.events.some(
			(e) => e.type === 'wormhole-warp' || e.type === 'black-hole-captured',
		);
		const plan = planChoreography(result.path.length, hasSpecial);
		const reduced = isReducedMotion();

		const finalPosition = result.state.players[active.id]?.position ?? active.position;
		const applyEvents = () => {
			for (const e of result.events) {
				if (e.type === 'earth-grant') pushLog(`EARTH FLYBY: +${e.amount} CR MISSION GRANT CREDITED`);
				else if (e.type === 'wormhole-warp') pushLog(`${active.name} WARPED VIA WORMHOLE → SECTOR ${String(e.to).padStart(2, '0')}`);
				else if (e.type === 'black-hole-captured') pushLog('EVENT HORIZON LOCK — ROLL DOUBLES OR BURN 50 CR THRUSTER FUEL');
				else if (e.type === 'black-hole-escape') pushLog(`${active.name} ESCAPED THE EVENT HORIZON (${e.method.toUpperCase()})`);
				else pushLog(`${active.name} REMAINS TRAPPED · TURN ${e.turns} IN THE EVENT HORIZON`);
			}
		};

		if (reduced || result.path.length === 0 && !hasSpecial) {
			displayPositions[active.id] = finalPosition;
			tumbling = false;
			applyEvents();
			busy = false;
			return;
		}

		tumbling = true;
		await sleep(plan.diceMs);
		if (gen !== generation) return;
		tumbling = false;
		await sleep(plan.settleMs);
		if (gen !== generation) return;

		for (const step of result.path) {
			hoppingPlayerId = active.id;
			displayPositions[active.id] = step;
			await sleep(plan.perTileMs);
			if (gen !== generation) return;
		}
		hoppingPlayerId = undefined;

		const warp = result.events.find((e) => e.type === 'wormhole-warp');
		const capture = result.events.some((e) => e.type === 'black-hole-captured');
		if (warp) fx = 'warp';
		else if (capture) fx = 'capture';
		displayPositions[active.id] = finalPosition;
		await sleep(plan.finalMs);
		if (gen !== generation) return;
		fx = null;
		applyEvents();
		busy = false;
	}

	function handleEndTurn() {
		if (!game || busy) return;
		const from = game.players[game.currentPlayerIndex];
		game = endTurn(game);
		const to = game.players[game.currentPlayerIndex];
		if (from && to) pushLog(`HELM TRANSFERRED → ${to.name}`);
	}

	// Narrow typed E2E seam (never monkey-patches Math.random).
	if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('e2e') === '1') {
		window.__XSPACE__ = {
			setNextRoll(d1: number, d2: number) {
				if (!Number.isInteger(d1) || !Number.isInteger(d2) || d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) {
					throw new RangeError('dice values must be integers in 1..6');
				}
				rollQueue.push([d1, d2]);
			},
			getState() {
				// JSON clone: structuredClone cannot clone Svelte reactive proxies.
				return game ? (JSON.parse(JSON.stringify(game)) as GameState) : null;
			},
			getDisplayPositions() {
				return { ...displayPositions };
			},
		};
	}

	onDestroy(() => {
		generation += 1;
	});
</script>

{#if screen === 'setup' || !game}
	<SetupScreen onLaunch={launch} />
{:else}
	<div class="app-shell">
		<header class="topbar">
			<p class="brand">SPACE MONOPOLY</p>
			<p class="micro">ORBITAL FLIGHT DECK · 28 SECTORS</p>
		</header>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<main class="stage" tabindex={0} aria-label="Board and Command Deck">
			<div class="board-wrap">
				<Board
					players={game.players}
					{displayPositions}
					activePlayerId={game.players[game.currentPlayerIndex]?.id ?? 0}
					{hoppingPlayerId}
				/>
			</div>
			<div class="deck-wrap" class:fx-warp={fx === 'warp'} class:fx-capture={fx === 'capture'}>
				<CommandDeck
					state={game}
					{dice}
					{tumbling}
					{busy}
					{log}
					onRoll={() => handleRoll(false)}
					onPayFuelRoll={() => handleRoll(true)}
					onEndTurn={handleEndTurn}
					onNewGame={resetToSetup}
				/>
			</div>
		</main>
	</div>
{/if}

<style>
	.app-shell { height: 100dvh; display: flex; flex-direction: column; background: var(--background); }
	.topbar { flex: none; display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; padding: 0.5rem 1rem; border-bottom: 1px solid var(--border); }
	.brand { font-family: var(--font-display); font-weight: 700; letter-spacing: 0.08em; }
	.micro { font-family: var(--font-mono); font-size: 0.62rem; letter-spacing: 0.16em; color: var(--micro-foreground); }
	.stage { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0.75rem; gap: 0.75rem; overflow: hidden; }
	.board-wrap { flex: 1; min-height: 0; }
	.deck-wrap { flex: 1; min-height: 0; display: flex; }
	.deck-wrap :global(.deck) { flex: 1; }
	@media (min-width: 768px) {
		.stage { display: block; padding: 0; overflow: hidden; }
		.board-wrap { position: absolute; inset: 0; padding: 0.75rem; }
		/* Command Deck lives in the board's interior void (cols/rows 2..7). */
		.deck-wrap { position: absolute; inset: calc(12.5% + 0.75rem) calc(12.5% + 0.75rem); padding: 0.5rem; }
	}
	@media (max-width: 767px) {
		.stage { overflow-y: auto; }
		.board-wrap { flex: none; }
		.deck-wrap { flex: none; }
	}
	.deck-wrap.fx-warp { box-shadow: 0 0 0 2px var(--signal-violet), 0 0 28px rgba(143, 123, 255, 0.55); }
	.deck-wrap.fx-capture { box-shadow: 0 0 0 2px var(--signal-crimson), 0 0 28px rgba(255, 92, 119, 0.55); }
	@media (prefers-reduced-motion: reduce) {
		* { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
	}
</style>
