<script lang="ts">
	import {
		buildUpgrade,
		buyProperty,
		buyTakeover,
		declareBankruptcy,
		dismissCard,
		endTurn,
		mortgageProperty,
		payBlackHoleEscape,
		passProperty,
		passTakeover,
		acceptTrade,
		auctionBid,
		auctionDropOut,
		declineTrade,
		proposeTrade,
		rollDiceAndMove,
		sellUpgrade,
		skipUpgrade,
		useEscapeThrusters,
		createGame,
	} from '$lib/engine/game';
	import type { GameState, TradeOffer } from '$lib/engine/types';
	import SetupScreen, { type SetupConfig } from '$lib/components/SetupScreen.svelte';
	import HelpScreen from '$lib/components/HelpScreen.svelte';
	import BoardGrid from '$lib/components/board/BoardGrid.svelte';
	import AuctionDialog from '$lib/components/dialogs/AuctionDialog.svelte';
	import TradeDialog from '$lib/components/dialogs/TradeDialog.svelte';
	import BuyDialog from '$lib/components/dialogs/BuyDialog.svelte';
	import UpgradeDialog from '$lib/components/dialogs/UpgradeDialog.svelte';
	import LiquidationDialog from '$lib/components/dialogs/LiquidationDialog.svelte';
	import VictoryDialog from '$lib/components/dialogs/VictoryDialog.svelte';
	import CardDialog from '$lib/components/dialogs/CardDialog.svelte';
	import TakeoverDialog from '$lib/components/dialogs/TakeoverDialog.svelte';
	import TurnBanner from '$lib/components/hud/TurnBanner.svelte';
	import { onMount, untrack } from 'svelte';
	import { chooseAiAction } from '$lib/engine/ai';
	import { applyAiAction } from '$lib/engine/ai-dispatch';
	import { mulberry32 } from '$lib/rng';
	import { aiDelayMs, aiSpeed } from '$lib/stores/ai-speed';
	import { clearSavedGame, loadSavedGame, saveGame } from '$lib/stores/persistence';
	import { detectCapability, probeCapability } from '$lib/graphics/capability';
	import { graphics } from '$lib/stores/graphics';
	import { playTransitionEffects } from '$lib/audio/sfx';

	// Deterministic E2E seams (view layer only):
	// ?dice=6,6,1,2 consumed two per roll. ?deck= seeds a separate PRNG for
	// deck shuffles/draws so it never shifts the dice queue; ?deck=no-shuffle
	// keeps definition order (benign first cards) for position-sensitive flows.
	function parseDice(raw: string | null): number[] {
		if (!raw) return [];
		return raw
			.split(',')
			.map((part) => Number.parseInt(part.trim(), 10))
			.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
	}

	function deckRngFor(raw: string | null): () => number {
		if (raw === 'no-shuffle') return () => 0.999999;
		const seed = Number.parseInt(raw ?? '', 10);
		return Number.isInteger(seed) && raw !== null && raw !== '' ? mulberry32(seed) : Math.random;
	}

	const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
	const diceQueue: number[] = parseDice(params.get('dice'));
	const scriptedRng = (): number => {
		const face = diceQueue.shift();
		return face === undefined ? Math.random() : (face - 0.5) / 6;
	};
	const deckRng = deckRngFor(params.get('deck'));

	let screen: 'setup' | 'board' = $state('setup');
	let game: GameState | null = $state(null);
	/** The deciding seat: the current bidder during an auction, else the current player. */
	function isAiSeat(state: GameState | null): boolean {
		if (state === null || state.winnerId !== null) return false;
		const actorId =
			state.pendingAction?.type === 'auction' ? state.pendingAction.currentBidderId : state.currentPlayerIndex;
		return state.players[actorId]?.controller === 'ai';
	}
	let isAiTurn = $derived(isAiSeat(game));
	function auctionBidderIsAiSeat(state: GameState | null): boolean {
		if (state?.pendingAction?.type !== 'auction') return false;
		return state.players[state.pendingAction.currentBidderId]?.controller === 'ai';
	}
	let auctionBidderIsAi = $derived(auctionBidderIsAiSeat(game));

	// AI turn controller: one $effect arms exactly one timer per state;
	// the cleanup is the sole clear mechanism, so speed toggles, commits,
	// screen changes, and unmount can never double-arm or leak a timer.
	$effect(() => {
		if (!game || !isAiTurn) return;
		const delay = aiDelayMs($aiSpeed, $graphics.reducedMotion);
		const timer = setTimeout(() => {
			const current = untrack(() => game);
			if (!current || current.winnerId !== null) return;
			if (!isAiSeat(current)) return;
			try {
				const next = applyAiAction(current, chooseAiAction(current, Math.random), scriptedRng, deckRng);
				if (next) commit(next);
			} catch {
				// A rejected transition must never surface as a page error;
				// the next state change (or human action) re-arms the effect.
			}
		}, delay);
		return () => clearTimeout(timer);
	});

	let showHelp = $state(false);
	let startError: string | null = $state(null);
	// Loaded once on boot: a validated save is offered as Resume Game;
	// corrupt/incompatible saves are discarded inside loadSavedGame.
	// Capability probe + live reduced-motion tracking. The graphics store
	// keeps the stored preference; only the environment is set here.
	onMount(() => {
		const env = probeCapability();
		const decision = detectCapability(env);
		graphics.setEnvironment({ reducedMotion: env.reducedMotion, supportsEnhanced: decision.supportsEnhanced });
		// If no explicit preference was stored, apply the detected default.
		if (typeof localStorage !== 'undefined' && localStorage.getItem('xspace.graphics.v1') === null) {
			graphics.setMode(decision.defaultMode);
		}
		if (typeof window.matchMedia !== 'function') return;
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		const onChange = (event: MediaQueryListEvent) => graphics.setEnvironment({ reducedMotion: event.matches });
		query.addEventListener('change', onChange);
		return () => query.removeEventListener('change', onChange);
	});

	const loadedSave = loadSavedGame();
	let savedGame: GameState | null = $state(loadedSave.status === 'ok' ? loadedSave.state : null);

	/** Single choke-point: every successful transition saves, then diffs SFX. */
	function commit(next: GameState) {
		const prev = game;
		game = next;
		saveGame(next);
		playTransitionEffects(prev, next);
	}

	function resumeSaved() {
		if (!savedGame) return;
		game = savedGame;
		savedGame = null;
		startError = null;
		screen = 'board';
	}

	function start(config: SetupConfig) {
		let created: GameState;
		try {
			created = createGame(config.playerCount, {
				players: config.players,
				modifiers: config.modifiers,
				rng: deckRng,
			});
		} catch (err) {
			// Rejected setup (e.g. duplicate names): stay on Setup and report
			// it instead of surfacing an uncaught page error. Old save kept.
			startError = err instanceof Error ? err.message : 'Could not start the match';
			return;
		}
		commit(created);
		startError = null;
		savedGame = null;
		screen = 'board';
	}

	// Guards mirror the engine's preconditions so the scripted dice queue is
	// never consumed by a rejected roll and no engine throw reaches the UI.
	function handleRoll() {
		if (isAiTurn || !game || game.hasRolled || game.pendingAction || game.pendingTrade || game.winnerId !== null) return;
		if (game.players[game.currentPlayerIndex]?.bankrupt) return;
		commit(rollDiceAndMove(game, scriptedRng, deckRng));
	}
	function handleEndTurn() {
		if (isAiTurn || !game || game.pendingAction || game.pendingTrade || game.winnerId !== null) return;
		commit(endTurn(game));
	}
	function handlePayEscape() {
		if (isAiTurn || !game || game.pendingAction || game.pendingTrade || game.winnerId !== null) return;
		commit(payBlackHoleEscape(game));
	}
	function handleUseThrusters() {
		if (isAiTurn || !game || game.pendingAction || game.pendingTrade || game.winnerId !== null) return;
		commit(useEscapeThrusters(game));
	}
	function handleBuy() {
		if (!isAiTurn && game?.pendingAction?.type === 'buy') commit(buyProperty(game));
	}
	function handlePass() {
		if (!isAiTurn && game?.pendingAction?.type === 'buy') commit(passProperty(game));
	}
	function handleBuild() {
		if (!isAiTurn && game?.pendingAction?.type === 'upgrade') commit(buildUpgrade(game));
	}
	function handleSkip() {
		if (!isAiTurn && game?.pendingAction?.type === 'upgrade') commit(skipUpgrade(game));
	}
	function handleSell(index: number) {
		if (!isAiTurn && game?.pendingAction?.type === 'liquidation') commit(sellUpgrade(game, index));
	}
	function handleMortgage(index: number) {
		if (!isAiTurn && game?.pendingAction?.type === 'liquidation') commit(mortgageProperty(game, index));
	}
	function handleBankrupt() {
		if (!isAiTurn && game?.pendingAction?.type === 'liquidation') commit(declareBankruptcy(game));
	}
	function handleDismissCard() {
		if (!isAiTurn && game?.pendingAction?.type === 'card') commit(dismissCard(game));
	}
	function handleBuyTakeover() {
		if (!isAiTurn && game?.pendingAction?.type === 'takeover') commit(buyTakeover(game));
	}
	function handlePassTakeover() {
		if (!isAiTurn && game?.pendingAction?.type === 'takeover') commit(passTakeover(game));
	}
	function handleAuctionBid(amount?: number) {
		if (auctionBidderIsAi || game?.pendingAction?.type !== 'auction') return;
		commit(auctionBid(game, amount));
	}
	function handleAuctionDropOut() {
		if (auctionBidderIsAi || game?.pendingAction?.type !== 'auction') return;
		commit(auctionDropOut(game));
	}
	let tradeOpen = $state(false);
	function handleOpenTrade() {
		if (isAiTurn || !game || game.pendingAction || game.pendingTrade || game.winnerId !== null) return;
		tradeOpen = true;
	}
	function handleProposeTrade(offer: TradeOffer) {
		if (isAiTurn || !game || game.pendingAction || game.pendingTrade) return;
		commit(proposeTrade(game, offer));
		// AI recipients resolve synchronously; a pendingTrade means a human reviews.
		if (game.pendingTrade === null) tradeOpen = false;
	}
	function handleAcceptTrade() {
		if (game?.pendingTrade) commit(acceptTrade(game));
		tradeOpen = false;
	}
	function handleDeclineTrade() {
		if (game?.pendingTrade) commit(declineTrade(game));
		tradeOpen = false;
	}
	function handleRestart() {
		clearSavedGame();
		game = null;
		savedGame = null;
		screen = 'setup';
		showHelp = false;
	}
</script>

{#if screen === 'setup' || !game}
	<SetupScreen onStart={start} {startError} {savedGame} onResume={resumeSaved} />
{:else}
	<div class="flex h-dvh flex-col">
		<TurnBanner {game} />
		<BoardGrid {game} onRoll={handleRoll} onEndTurn={handleEndTurn} onPayEscape={handlePayEscape} onUseThrusters={handleUseThrusters} onHelp={() => (showHelp = true)} onOpenTrade={handleOpenTrade} {isAiTurn} />
	</div>
	<BuyDialog {game} onBuy={handleBuy} onPass={handlePass} {isAiTurn} />
	<UpgradeDialog {game} onBuild={handleBuild} onSkip={handleSkip} {isAiTurn} />
	<LiquidationDialog {game} onSell={handleSell} onMortgage={handleMortgage} onBankrupt={handleBankrupt} {isAiTurn} />
	<CardDialog {game} onDismiss={handleDismissCard} {isAiTurn} />
	<TakeoverDialog {game} onBuy={handleBuyTakeover} onPass={handlePassTakeover} {isAiTurn} />
	<AuctionDialog {game} onBid={handleAuctionBid} onDropOut={handleAuctionDropOut} bidderIsAi={auctionBidderIsAi} />
	<TradeDialog {game} open={tradeOpen || game.pendingTrade !== null} onClose={() => (tradeOpen = false)} onPropose={handleProposeTrade} onAccept={handleAcceptTrade} onDecline={handleDeclineTrade} />
	<VictoryDialog {game} onRestart={handleRestart} />
{/if}

{#if showHelp}
	<HelpScreen onClose={() => (showHelp = false)} />
{/if}
