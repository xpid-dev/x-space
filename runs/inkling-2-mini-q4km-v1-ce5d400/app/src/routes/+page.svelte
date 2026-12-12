<script lang="ts">
	import CardDialog from '$lib/components/cards/CardDialog.svelte';
	import TurnBanner from '$lib/components/hud/TurnBanner.svelte';
	import BoardTile from '$lib/components/board/BoardTile.svelte';
	import HudPanel from '$lib/components/hud/HudPanel.svelte';
	import LandingDialog from '$lib/components/hud/LandingDialog.svelte';
	import PlayerStrip from '$lib/components/hud/PlayerStrip.svelte';
	import ResumeDialog from '$lib/components/setup/ResumeDialog.svelte';
	import VictoryDialog from '$lib/components/hud/VictoryDialog.svelte';
	import GameSetup from '$lib/components/setup/GameSetup.svelte';
	import MuteToggle from '$lib/components/hud/MuteToggle.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import SpaceBackdrop from '$lib/components/board/SpaceBackdrop.svelte';
	import EffectsLayer from '$lib/components/board/EffectsLayer.svelte';
	import { Button } from '$lib/components/ui/button';
	import { SPACES } from '$lib/engine/board';
	import { getMatchWinner } from '$lib/engine/game';
	import { gameStore, type GameSetupConfig } from '$lib/stores/game.svelte';
	import { graphicsStore } from '$lib/stores/graphics.svelte';
	import { animationStore } from '$lib/stores/animation.svelte';
	import { loadGameSave } from '$lib/stores/persistence';
	import { readPrefersReducedMotion } from '$lib/stores/graphics';
	import { playBlackHole, playBuild, playCredits, playDice, playShipSteps, playWarp, playClick } from '$lib/audio/sfx';
	import type { GameState, Player, PlayerCount, Space } from '$lib/engine/types';
	import { Rocket, RotateCcw } from '@lucide/svelte';
	import { cn } from '$lib/utils';
	import { onMount } from 'svelte';

	// While a saved match is pending resume, render it behind the dialog.
	let savedGame = $state<GameState | null>(null);
	let reducedMotion = $state(false);
	const game = $derived(savedGame ?? gameStore.state);
	const activePlayer = $derived(game.players[game.currentPlayerIndex]);
	const currentCount = $derived(game.players.length as PlayerCount);
	const pending = $derived(game.pendingInteraction);
	const winner = $derived(getMatchWinner(game));
	const canAct = $derived(!pending && !winner);

	const playersBySpace = $derived.by(() => {
		const map: Record<number, Player[]> = {};
		for (const p of game.players) {
			if (p.eliminated) continue;
			(map[p.position] ??= []).push(p);
		}
		return map;
	});

	function tilesOn(space: Space): Player[] {
		return playersBySpace[space.index] ?? [];
	}

	function ownershipOn(space: Space) {
		return game.properties[space.index] ?? null;
	}

	function ownerOf(space: Space) {
		const own = game.properties[space.index];
		if (!own) return null;
		return game.players.find((p) => p.id === own.ownerId) ?? null;
	}

	let setupOpen = $state(false);

	/* Resume flow: on mount, read the persisted match and offer to resume. */
	onMount(() => {
		const saved = loadGameSave();
		if (saved) savedGame = saved;
		// Base the sound tracker on what is displayed — never on the fresh boot.
		lastLogSeq = saved?.logSeq ?? gameStore.state.logSeq;

		// Track the OS reduced-motion flag live so heavy visuals switch off
		// the moment the user flips it — no restart required.
		reducedMotion = readPrefersReducedMotion();
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const onMotionChange = (e: MediaQueryListEvent) => {
			reducedMotion = e.matches;
		};
		mq.addEventListener('change', onMotionChange);
		return () => mq.removeEventListener('change', onMotionChange);
	});

	// Reduced motion disables every heavy animation, even when the user
	// force-enables Enhanced Visuals.
	const enhanced = $derived(graphicsStore.mode === 'enhanced');
	const motionOk = $derived(enhanced && !reducedMotion);

	function openSetup(): void {
		setupOpen = true;
	}

	function startSetup(config: GameSetupConfig): void {
		gameStore.startGame(config);
		setupOpen = false;
		// Fresh match: reset sound tracking so no inherited log plays SFX.
		lastLogSeq = gameStore.state.logSeq;
	}

	function startCount(count: PlayerCount): void {
		gameStore.startGame({ playerCount: count });
		lastLogSeq = gameStore.state.logSeq;
	}

	function newGameFlow(): void {
		setupOpen = true;
	}

	function resumeSavedGame(): void {
		if (!savedGame) return;
		gameStore.resumeFrom(savedGame);
		lastLogSeq = gameStore.state.logSeq;
		savedGame = null;
	}

	function startNewGame(): void {
		const saved = savedGame;
		gameStore.discardSave();
		const count = saved ? (saved.players.length as PlayerCount) : (currentCount as PlayerCount);
		gameStore.startGame({ playerCount: count });
		lastLogSeq = gameStore.state.logSeq;
		savedGame = null;
	}

	/* ── Property Inspector (single controlled tile popover) ────── */
	let inspectedIndex = $state<number | null>(null);
	function inspectSpace(space: Space): void {
		inspectedIndex = inspectedIndex === space.index ? null : space.index;
	}
	function closeInspector(): void {
		inspectedIndex = null;
	}

	/* ── SFX wiring ─────────────────────────────────────────────── */

	/** Last log sequence seen — used to keep sounds scoped to new events. */
	let lastLogSeq = gameStore.state.logSeq;

	function handleRoll(): void {
		playDice();
		gameStore.roll();
		const roll = gameStore.state.lastRoll;
		const recent = gameStore.state.log.slice(-4).map((e) => e.text).join(' ');
		if (roll && !/warped|trapped/.test(recent)) {
			playShipSteps(roll.d1 + roll.d2);
		}
	}

	function handleEndTurn(): void {
		playClick();
		gameStore.endTurn();
	}

	$effect(() => {
		// Fire sounds for new log entries (the engine appends to the log on
		// every transition, so this is a reliable change detector).
		const seq = game.logSeq;
		if (seq === lastLogSeq) return;
		const fresh = game.log.filter((entry) => entry.id > lastLogSeq);
		lastLogSeq = seq;
		if (fresh.length === 0) return;
		const text = fresh.map((e) => e.text).join(' ');
		if (/warped through/.test(text)) playWarp();
		if (/trapped|pulled straight into the Black Hole/.test(text)) playBlackHole();
		if (/Mission Grant|collected|purchased|took over/.test(text)) playCredits();
		if (/built [A-Z]/.test(text)) playBuild();
	});
</script>

<div
	class="stars relative flex min-h-screen flex-col overflow-hidden"
	data-enhanced={enhanced ? 'true' : 'false'}
	data-graphics-mode={graphicsStore.mode}
	data-motion-ok={motionOk ? 'true' : 'false'}
>
	{#if enhanced}
		<SpaceBackdrop />
	{/if}
	<TurnBanner {game} />

	<!-- Header -->
	<header class="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-4 py-3 sm:px-6">
		<div class="flex min-w-0 items-center gap-3">
			<span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_0_20px_rgba(34,211,238,0.35)]">
				<Rocket class="size-5" aria-hidden="true" />
			</span>
			<div class="min-w-0">
				<h1 class="truncate text-sm font-black tracking-[0.2em] text-foreground sm:text-lg">
					SPACE MONOPOLY
				</h1>
				<p class="hidden text-[10px] uppercase tracking-widest text-muted-foreground min-[480px]:block">
					Hotseat · 2–4 players · 28-space board
				</p>
			</div>
		</div>

		<div class="flex items-center gap-2">
			<div class="flex overflow-hidden rounded-lg border border-border" role="group" aria-label="Player count">
				{#each [2, 3, 4] as count (count)}
					<button
						type="button"
						class={cn(
							'px-3 py-1.5 text-xs font-bold transition-colors',
							currentCount === count
								? 'bg-primary text-primary-foreground'
								: 'bg-secondary text-secondary-foreground hover:bg-accent',
						)}
						onclick={() => startCount(count as PlayerCount)}
						data-testid={`player-count-${count}`}
						aria-pressed={currentCount === count}
					>
						{count}P
					</button>
				{/each}
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onclick={openSetup}
				data-testid="reset-game-button"
				aria-label="Start a new game"
			>
				<RotateCcw class="size-3.5" aria-hidden="true" />
				New Game
			</Button>
			<GraphicsToggle />
			<MuteToggle />
		</div>
	</header>

	<!-- Board -->
	<main class="flex flex-1 items-center justify-center p-3 sm:p-4">
		<div
			class="relative grid aspect-square w-[min(96vw,74vh)] gap-[3px] rounded-xl border border-border/60 bg-card/30 p-[6px] shadow-[0_0_80px_rgba(20,60,120,0.25)] backdrop-blur-sm sm:w-[min(96vw,78vh)]"
			data-moving-player={animationStore.movingPlayerId ?? undefined}
			style="grid-template-columns: repeat(8, minmax(0,1fr)); grid-template-rows: repeat(8, minmax(0,1fr));"
			data-testid="board"
		>
			{#each SPACES as space (space.index)}
				<div class="min-w-0 min-h-0" style={`grid-row:${space.row + 1}; grid-column:${space.col + 1};`}>
					<BoardTile
						{space}
						{game}
						players={tilesOn(space)}
						isActiveTile={activePlayer.position === space.index && !activePlayer.eliminated}
						ownership={ownershipOn(space)}
						owner={ownerOf(space)}
						inspected={inspectedIndex === space.index}
						onInspect={() => inspectSpace(space)}
						onClose={closeInspector}
					/>
				</div>
			{/each}

			<EffectsLayer {game} enabled={motionOk} />

			<!-- Center HUD -->
			<div class="min-w-0 min-h-0" style="grid-area: 2 / 2 / 8 / 8;">
				<HudPanel
					{game}
					disabled={!canAct}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayFuel={() => gameStore.payFuel()}
					onUseEscapeThrusters={() => gameStore.useEscapeThrusters()}
				/>
			</div>
		</div>
	</main>

	<!-- Player strip -->
	<footer class="relative z-10 border-t border-border/50 px-4 py-3 sm:px-6">
		<PlayerStrip {game} />
	</footer>

	<!-- Resume prompt -->
	{#if savedGame}
		<ResumeDialog saved={savedGame} onResume={resumeSavedGame} onStartNew={startNewGame} />
	{/if}

	<LandingDialog
		{game}
		onBuy={() => gameStore.buyProperty()}
		onPass={() => gameStore.passOnProperty()}
		onBuild={() => gameStore.buildUpgrade()}
		onSkip={() => gameStore.skipUpgrade()}
		onSellAll={() => gameStore.sellAllUpgrades()}
		onMortgage={(index) => gameStore.mortgageProperty(index)}
		onBankrupt={() => gameStore.declareBankruptcy()}
		onTakeover={() => gameStore.takeoverHostileSpace()}
		onPassTakeover={() => gameStore.passHostileTakeover()}
	/>

	<CardDialog
		{game}
		onContinue={() => gameStore.continueCard()}
		onKeep={() => gameStore.keepCard()}
	/>

	<VictoryDialog {game} onNewGame={newGameFlow} />

	{#if setupOpen}
		<GameSetup onStart={startSetup} onCancel={() => (setupOpen = false)} />
	{/if}
</div>

<style>
	.stars::before {
		content: '';
		position: fixed;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background:
			radial-gradient(1.6px 1.6px at 5% 18%, rgba(230, 240, 255, 0.95) 50%, transparent 51%),
			radial-gradient(1.4px 1.4px at 8% 42%, rgba(150, 205, 255, 0.85) 50%, transparent 51%),
			radial-gradient(2px 2px at 7% 66%, rgba(230, 240, 255, 0.95) 50%, transparent 51%),
			radial-gradient(1.5px 1.5px at 4% 86%, rgba(150, 205, 255, 0.8) 50%, transparent 51%),
			radial-gradient(1.6px 1.6px at 12% 92%, rgba(230, 240, 255, 0.75) 50%, transparent 51%),
			radial-gradient(2px 2px at 26% 6%, rgba(230, 240, 255, 0.9) 50%, transparent 51%),
			radial-gradient(1.4px 1.4px at 44% 3%, rgba(150, 205, 255, 0.75) 50%, transparent 51%),
			radial-gradient(1.7px 1.7px at 60% 5%, rgba(230, 240, 255, 0.85) 50%, transparent 51%),
			radial-gradient(1.5px 1.5px at 78% 9%, rgba(150, 205, 255, 0.75) 50%, transparent 51%),
			radial-gradient(2px 2px at 91% 4%, rgba(230, 240, 255, 0.9) 50%, transparent 51%),
			radial-gradient(1.5px 1.5px at 96% 22%, rgba(150, 205, 255, 0.8) 50%, transparent 51%),
			radial-gradient(1.8px 1.8px at 94% 40%, rgba(230, 240, 255, 0.85) 50%, transparent 51%),
			radial-gradient(1.6px 1.6px at 96% 68%, rgba(150, 205, 255, 0.8) 50%, transparent 51%),
			radial-gradient(1.8px 1.8px at 92% 82%, rgba(230, 240, 255, 0.9) 50%, transparent 51%),
			radial-gradient(1.5px 1.5px at 80% 93%, rgba(150, 205, 255, 0.8) 50%, transparent 51%),
			radial-gradient(1.3px 1.3px at 55% 96%, rgba(230, 240, 255, 0.75) 50%, transparent 51%),
			radial-gradient(1.7px 1.7px at 33% 94%, rgba(150, 205, 255, 0.8) 50%, transparent 51%),
			radial-gradient(2px 2px at 21% 8%, rgba(230, 240, 255, 0.85) 50%, transparent 51%);

		animation: twinkle 9s ease-in-out infinite alternate;
	}

	@keyframes twinkle {
		from {
			opacity: 1;
		}
		to {
			opacity: 0.55;
		}
	}

	[data-enhanced='true']::before {
		opacity: 0;
		animation: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.stars::before {
			animation: none;
		}
	}
</style>
