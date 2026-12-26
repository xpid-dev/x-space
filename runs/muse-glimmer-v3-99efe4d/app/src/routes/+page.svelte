<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import SpaceBackdrop from "$lib/components/board/SpaceBackdrop.svelte";
	import CenterHud from "$lib/components/hud/CenterHud.svelte";
	import AuctionDialog from "$lib/components/hud/AuctionDialog.svelte";
	import CardDialog from "$lib/components/hud/CardDialog.svelte";
	import LandingDialog from "$lib/components/hud/LandingDialog.svelte";
	import LiquidationDialog from "$lib/components/hud/LiquidationDialog.svelte";
	import TradeDialog from "$lib/components/hud/TradeDialog.svelte";
	import VictoryDialog from "$lib/components/hud/VictoryDialog.svelte";
	import TurnHandoff from "$lib/components/hud/TurnHandoff.svelte";
	import HelpScreen from "$lib/components/HelpScreen.svelte";
	import SetupScreen, { type SetupConfig } from "$lib/components/SetupScreen.svelte";
	import { spaceAt } from "$lib/engine/board";
	import { buildUpgrade, buyProperty, calculateRent, declareBankruptcy, mortgageProperty, netWorth, payRent, redeemMortgage, sellUpgrade, takeoverProperty, turnLimitWinner, winnerId } from "$lib/engine/economy";
	import { drawCard } from "$lib/engine/cards";
	import type { CardDefinition } from "$lib/engine/cards";
	import { rollLogLine, tileInfoFor } from "$lib/view/boardView";
	import { createDiceQueue } from "$lib/view/dice";
	import { resumeGameFrom } from "$lib/view/resume";
	import { applyCardOverrides, parseCredits, parseStepDelay } from "$lib/view/seams";
	import { isMuted, playAuctionBid, playAuctionWin, playBlackHole, playBuild, playCredits, playDice, playStep, playTradeAccept, playTradeDecline, playWarp, toggleMuted, unlockAudio } from "$lib/audio/sfx";
	import { clearSave, defaultStorage, loadSave, saveSave, type SaveEnvelope } from "$lib/stores/persistence";
	import { GraphicsController } from "$lib/view/graphics.svelte";
	import type { GraphicsMode } from "$lib/view/graphics";
	import { EffectsState } from "$lib/view/fx.svelte";
	import { AiSession } from "$lib/view/aiSession.svelte";
	import { Market } from "$lib/view/market.svelte";
	import { loadAiSpeed, saveAiSpeed, type AiSpeed } from "$lib/view/aiSpeed";
	import { isAiTurn } from "$lib/view/aiDriver";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import { defaultPlayerConfig, type GameModifiers, type PlayerConfig } from "$lib/engine/setup";
	import type { GameState, LandingInfo, RollResult } from "$lib/engine/types";
	import { onDestroy, onMount } from "svelte";

	let screen = $state<"setup" | "board" | "help">("setup");
	let helpFrom = $state<"setup" | "board">("setup");
	let setupPlayerCount = $state<2 | 3 | 4>(2);
	let setupConfigs = $state<PlayerConfig[]>(Array.from({ length: 4 }, (_, i) => defaultPlayerConfig(i)));
	let setupModifiers = $state<GameModifiers>({ quickStart: false, turnLimit: false, hostileTakeover: false });
	let handoff = $state<{ player: import("$lib/engine/types").Player; sequence: number; round: number } | null>(null);
	let handoffSequence = 0;
	let game = $state<GameState | null>(null);
	let lastResult = $state<RollResult | null>(null);
	let log = $state<string[]>([]);
	let pendingAction = $state<Exclude<LandingInfo, { kind: "none" } | { kind: "rent" }> | null>(null);
	let pendingDebt = $state<{ spaceIndex: number; ownerId: number; amount: number } | null>(null);
	let pendingCard = $state<CardDefinition | null>(null);
	let busy = $state(false);
	let displayPositions = $state<Record<number, number>>({});
	let reducedMotion = $state(false);
	let loaded = $state(false);
	let savedEnvelope = $state<SaveEnvelope | null>(null);
	let muted = $state(false);
	let aiSpeed = $state<AiSpeed>("normal");
	let tradeOpen = $state(false);

	const aiTurn = $derived(isAiTurn(game, screen));

	let animationTimer: ReturnType<typeof setInterval> | null = null;
	let mediaQuery: MediaQueryList | null = null;

	const graphics = new GraphicsController();
	const fx = new EffectsState();
	let makeRoller: () => [number, number] = createDiceQueue("");

	onMount(() => {
		makeRoller = createDiceQueue(window.location.search);
		mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = mediaQuery.matches;
		const onChange = () => (reducedMotion = mediaQuery?.matches ?? false);
		mediaQuery.addEventListener("change", onChange);
		muted = isMuted();
		const storage = defaultStorage();
		if (storage) aiSpeed = loadAiSpeed(storage);
		graphics.init();
		savedEnvelope = storage ? loadSave(storage) : null;
		loaded = true;
		return () => mediaQuery?.removeEventListener("change", onChange);
	});

	const market = new Market({ getGame: () => game, setGame: (g) => (game = g), getPendingAction: () => pendingAction, setPendingAction: (a) => (pendingAction = a), pushLog, playAuctionBid, playAuctionWin, playTradeAccept, playTradeDecline });
	$effect(() => {
		const storage = defaultStorage();
		if (loaded && !busy && game && storage) saveSave(storage, game, pendingAction?.kind === "card" ? null : pendingAction, pendingDebt, pendingCard?.id ?? null, market.pendingAuction, market.pendingTrade);
	});
	market.attach({ screen: () => screen, busy: () => busy, aiSpeed: () => aiSpeed, reducedMotion: () => reducedMotion, game: () => game });

	const aiHost = {
		getGame: () => game, getPendingAction: () => pendingAction, getPendingDebt: () => pendingDebt, getPendingCard: () => pendingCard,
		setPendingAction: (a: typeof pendingAction) => (pendingAction = a), setPendingCard: (c: CardDefinition | null) => (pendingCard = c),
		rng: () => Math.random(), roll: handleRoll, endTurn: handleEndTurn, payFuel: handlePayFuel, buy: handleBuy, build: handleBuild,
		takeover: handleTakeover, payDebt: handlePayDebt, liquidate: (action: "sell" | "mortgage", i: number) => handleLiquidate(action, i), bankrupt: handleBankruptcy, startAuction: () => market.passBuy(),
	};
	const aiSession = new AiSession(aiHost);
	aiSession.attach({ screen: () => screen, busy: () => busy, aiSpeed: () => aiSpeed, reducedMotion: () => reducedMotion, game: () => game, marketBlocked: () => market.pendingAuction !== null || market.pendingTrade !== null });

	function resumeGame() {
		aiSession.cancel();
		stopAnimation(); // stop a stale roll interval before swapping state
		if (!savedEnvelope) return;
		resumeGameFrom(savedEnvelope, {
			setGame: (g) => (game = g),
			setPendingAction: (a) => (pendingAction = a),
			setPendingDebt: (d) => (pendingDebt = d),
			setPendingCard: (c) => (pendingCard = c),
			setPendingAuction: (a) => (market.pendingAuction = a),
			setPendingTrade: (t) => (market.pendingTrade = t),
			setLastResult: () => (lastResult = null),
			setLog: (entries) => (log = entries),
			setDisplayPositions: (positions) => (displayPositions = positions),
			setScreen: (s) => (screen = s),
			setSavedEnvelope: () => (savedEnvelope = null),
			showHandoff,
		});
		fx.reset();
	}

	function discardSave() {
		const storage = defaultStorage();
		if (storage) clearSave(storage);
		savedEnvelope = null;
	}

	onDestroy(() => {
		if (animationTimer) clearInterval(animationTimer);
		aiSession.destroy();
		market.destroy();
		graphics.destroy();
		fx.destroy();
	});

	function handleGraphicsMode(mode: GraphicsMode) {
		graphics.setMode(mode);
		if (mode === "classic") fx.clearTransient();
	}

	function handleAiSpeed(speed: AiSpeed) {
		if (reducedMotion || speed === aiSpeed) return;
		aiSpeed = speed;
		const s = defaultStorage();
		if (s) saveAiSpeed(s, speed);
	}

	function showHandoff(player: import("$lib/engine/types").Player, round: number) {
		handoffSequence += 1;
		handoff = { player, sequence: handoffSequence, round };
	}

	function startMatch(config: SetupConfig) {
		aiSession.cancel();
		stopAnimation();
		unlockAudio();
		game = createGame(config.playerCount, parseCredits(window.location.search), {
			players: config.players,
			modifiers: config.modifiers,
		});
		game = applyCardOverrides(game, window.location.search);
		market.clearPending();
		tradeOpen = false;
		pendingAction = null;
		pendingDebt = null;
		pendingCard = null;
		lastResult = null;
		log = [`Match launched with ${config.playerCount} captains. ${game.players[0]?.name} rolls first.`];
		displayPositions = Object.fromEntries(game.players.map((p) => [p.id, p.position]));
		fx.reset();
		screen = "board";
		if (game.players[0]) showHandoff(game.players[0], game.round);
	}

	function openHelp() {
		aiSession.cancel();
		stopAnimation();
		helpFrom = screen === "board" ? "board" : "setup";
		screen = "help";
	}

	function stopAnimation() {
		if (animationTimer) {
			clearInterval(animationTimer);
			animationTimer = null;
		}
		busy = false;
	}

	function handleRoll(fromAi = false) {
		if (!fromAi && aiTurn) return;
		if (!game || busy || pendingAction || pendingDebt || pendingCard || market.pendingAuction || market.pendingTrade || tradeOpen || winnerId(game) !== null || turnLimitWinner(game) !== null) return;
		if (game.players[game.currentPlayerIndex]?.bankrupt) return;
		const playerId = game.players[game.currentPlayerIndex]?.id;
		if (playerId === undefined) return;
		unlockAudio();
		playDice();
		const { state: next, result } = rollDiceAndMove(game, makeRoller);
		game = next;
		lastResult = result;
		fx.beginRoll(result);
		const playerName = next.players[playerId]?.name ?? "Player";

		log = [rollLogLine(result, playerName), ...log].slice(0, 50);

		// Animate toward the settled state; dialogs open only once settled.
		const steps = [...result.path];
		if (result.warpedTo !== undefined) steps.push(result.warpedTo);
		if (reducedMotion || steps.length === 0) {
			displayPositions = { ...displayPositions, [playerId]: result.finalPosition };
			settleLanding(result);
			return;
		}
		busy = true;
		let i = 0;
		animationTimer = setInterval(() => {
			const step = steps[i];
			playStep(i);
			i += 1;
			if (step !== undefined) {
				displayPositions = { ...displayPositions, [playerId]: step };
				fx.noteStep(playerId, step);
			}
			if (i >= steps.length) {
				stopAnimation();
				settleLanding(result);
			}
		}, parseStepDelay(window.location.search));
	}

	function pushLog(entry: string) {
		log = [entry, ...log].slice(0, 50);
	}

	function settleLanding(result: RollResult) {
		if (!game) return;
		const landing = result.landing;
		if (result.warpedTo !== undefined) playWarp();
		else if (result.trapped) playBlackHole();
		else if (result.earthPayout > 0) playCredits();
		if (landing.kind === "rent") {
			const debtor = game.players[result.playerId];
			const creditor = game.players[landing.ownerId];
			if (debtor && creditor && debtor.credits >= landing.amount) {
				const { state: next, ok } = payRent(game, result.playerId, landing.spaceIndex);
				if (ok) {
					playCredits();
					game = next;
					pushLog(
						`${debtor.name} landed on ${spaceAt(landing.spaceIndex).name}, paid ¢${landing.amount} rent to ${creditor.name}.`,
					);
					return;
				}
			}
			pendingDebt = { spaceIndex: landing.spaceIndex, ownerId: landing.ownerId, amount: landing.amount };
			pushLog(`${debtor?.name ?? "Player"} cannot afford ¢${landing.amount} rent for ${spaceAt(landing.spaceIndex).name} — liquidate!`);
		} else if (landing.kind === "card") {
			// Draw once after settling; the dialog only acknowledges it.
			const { state: next, card } = drawCard(game, result.playerId, landing.deck);
			game = next;
			pendingCard = card;
			const moved = next.players[result.playerId];
			if (moved) displayPositions = { ...displayPositions, [moved.id]: moved.position };
			pushLog(`${next.players[result.playerId]?.name ?? "Player"} drew ${card.title}: ${card.summary}`);
		} else if (landing.kind !== "none") {
			pendingAction = landing;
		}
	}

	function activePlayerId(): number {
		return game?.players[game.currentPlayerIndex]?.id ?? 0;
	}

	type LandingFn = (state: GameState, playerId: number, spaceIndex: number) => import("$lib/engine/types").ActionResult;
	function resolveLanding(kind: string, fn: LandingFn, sfx: () => void, describe: (next: GameState) => string) {
		if (!game || !pendingAction || pendingAction.kind !== kind) return;
		const action = pendingAction;
		const { state: next, ok } = fn(game, activePlayerId(), action.spaceIndex);
		if (ok) {
			game = next;
			sfx();
			pushLog(describe(next));
		}
		pendingAction = null;
	}
	function handleBuy() {
		resolveLanding("buy", buyProperty, playCredits, (next) => `${next.players[activePlayerId()]?.name} bought ${spaceAt(pendingAction?.spaceIndex ?? 0).name} for ¢${pendingAction?.kind === "buy" ? pendingAction.price : 0}.`);
	}
	function handleBuild() {
		resolveLanding("upgrade", buildUpgrade, playBuild, (next) => `${next.players[activePlayerId()]?.name} built a ${pendingAction?.kind === "upgrade" && pendingAction.nextTier === 4 ? "Starbase" : "Outpost"} on ${spaceAt(pendingAction?.spaceIndex ?? 0).name} for ¢${pendingAction?.kind === "upgrade" ? pendingAction.cost : 0}.`);
	}
	function handleTakeover() {
		resolveLanding("takeover", takeoverProperty, playCredits, (next) => `${next.players[activePlayerId()]?.name} took over ${spaceAt(pendingAction?.spaceIndex ?? 0).name} for ¢${pendingAction?.kind === "takeover" ? pendingAction.price : 0} from ${next.players[pendingAction?.kind === "takeover" ? pendingAction.ownerId : 0]?.name}.`);
	}

	function handlePayDebt() {
		if (!game || !pendingDebt) return;
		const { state: next, ok } = payRent(game, activePlayerId(), pendingDebt.spaceIndex);
		if (ok) {
			game = next;
			playCredits();
			pushLog(`${next.players[activePlayerId()]?.name} paid ¢${pendingDebt.amount} rent after liquidation.`);
			pendingDebt = null;
		}
	}

	function handleLiquidate(action: "sell" | "mortgage" | "redeem", spaceIndex: number) {
		if (!game) return;
		const result =
			action === "sell" ? sellUpgrade(game, activePlayerId(), spaceIndex) : action === "mortgage" ? mortgageProperty(game, activePlayerId(), spaceIndex) : redeemMortgage(game, activePlayerId(), spaceIndex);
		if (result.ok) game = result.state;
	}

	function handleBankruptcy() {
		if (!game || !pendingDebt) return;
		const debt = pendingDebt;
		const debtor = game.players[game.currentPlayerIndex];
		const { state: next, ok } = declareBankruptcy(game, activePlayerId(), debt.ownerId);
		if (ok) {
			game = next;
			pendingDebt = null;
			pushLog(`${debtor?.name ?? "Player"} declared bankruptcy! Their assets went to ${next.players[debt.ownerId]?.name ?? "the bank"}.`);
			// declareBankruptcy already advanced the turn (REV-6).
			if (winnerId(next) === null && turnLimitWinner(next) === null && next.players[next.currentPlayerIndex]?.id !== debtor?.id) {
				const nextPlayer = next.players[next.currentPlayerIndex];
				if (nextPlayer) {
					pushLog(`${nextPlayer.name}'s turn.`);
					showHandoff(nextPlayer, next.round);
				}
			}
		}
	}

	function handleEndTurn(fromAi = false) {
		if (!fromAi && aiTurn) return;
		if (!game || busy || pendingAction || pendingDebt || pendingCard || market.pendingAuction || market.pendingTrade || tradeOpen) return;
		stopAnimation();
		game = endTurn(game);
		const nextPlayer = game.players[game.currentPlayerIndex];
		if (nextPlayer) {
			displayPositions = Object.fromEntries(game.players.map((p) => [p.id, p.position]));
			log = [`${nextPlayer.name}'s turn.`, ...log].slice(0, 50);
			if (winnerId(game) === null && turnLimitWinner(game) === null) showHandoff(nextPlayer, game.round);
		}
	}

	function handlePayFuel(fromAi = false) {
		if (!fromAi && aiTurn) return;
		if (!game || busy) return;
		const { state: next, paid } = payBlackHoleEscape(game);
		if (paid) {
			game = next;
			log = [`${next.players[next.currentPlayerIndex]?.name} paid ¢50 fuel to escape.`, ...log].slice(0, 50);
		}
	}
</script>

{#if screen === "setup"}
	<SetupScreen
		bind:playerCount={setupPlayerCount}
		bind:configs={setupConfigs}
		bind:modifiers={setupModifiers}
		saved={savedEnvelope?.game ?? null}
		onResume={resumeGame}
		onDiscardSave={discardSave}
		onStart={startMatch}
		onHelp={openHelp}
	/>
{:else if screen === "help"}
	<HelpScreen onBack={() => (screen = helpFrom)} />
{:else if game}
	{@const g = game}
	{@const winner = winnerId(g) ?? turnLimitWinner(g)}
	{@const winnerReason = winnerId(g) !== null ? "last-standing" : "turn-limit"}
	{@const tileInfo = tileInfoFor(g)}
	<main class="relative h-dvh w-full overflow-hidden">
		{#if graphics.enhanced}
			<SpaceBackdrop />
		{/if}
		{#if handoff}
			{#key handoff.sequence}
				<TurnHandoff player={handoff.player} sequence={handoff.sequence} round={handoff.round} onDone={() => (handoff = null)} />
			{/key}
		{/if}
		<Board
			players={game.players}
			{displayPositions}
			{tileInfo}
			state={game}
			activePlayerId={game.players[game.currentPlayerIndex]?.id ?? 0}
			enhanced={graphics.enhanced}
			warpFx={fx.warp}
			flyby={fx.flyby}
			trail={fx.trail}
		>
			{#snippet hud()}
				{#if game}
				<CenterHud
					state={game}
					{lastResult}
					{log}
					{busy}
					blocked={pendingAction !== null || pendingDebt !== null || pendingCard !== null || market.pendingAuction !== null || market.pendingTrade !== null || tradeOpen}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayFuel={handlePayFuel}
					onHelp={openHelp}
					{muted}
					graphicsMode={graphics.mode}
					onGraphicsMode={handleGraphicsMode}
					graphicsDisabled={graphics.disabled}
					aiSpeed={aiSpeed}
					onAiSpeed={handleAiSpeed}
					{aiTurn}
					onTrade={() => (tradeOpen = true)}
					onToggleMute={() => {
						unlockAudio();
						muted = toggleMuted();
					}}
				/>
				{/if}
			{/snippet}
		</Board>
		<LandingDialog
			action={aiTurn ? null : pendingAction}
			credits={game.players[game.currentPlayerIndex]?.credits ?? 0}
			onBuy={handleBuy}
			onPass={() => market.passBuy()}
			onBuild={handleBuild}
			onTakeover={handleTakeover}
			onSkip={() => market.clearLanding()}
			onDismiss={() => market.clearLanding()}
		/>
		<AuctionDialog auction={market.pendingAuction} game={game} onBid={(amount) => market.handleAuctionBid(amount)} onDrop={() => market.handleAuctionDrop()} />
		<TradeDialog offer={market.pendingTrade} game={game} open={tradeOpen} onSubmit={(o) => { tradeOpen = false; market.submitTrade(o); }} onAccept={() => market.resolveTrade(true)} onDecline={() => market.resolveTrade(false)} onCancel={() => (tradeOpen = false)} />
		<CardDialog
			card={aiTurn ? null : pendingCard}
			playerName={game.players[game.currentPlayerIndex]?.name ?? "Player"}
			onDismiss={() => (pendingCard = null)}
		/>
		<LiquidationDialog
			debt={aiTurn ? null : pendingDebt}
			state={game}
			onSell={(i) => handleLiquidate("sell", i)}
			onMortgage={(i) => handleLiquidate("mortgage", i)}
			onRedeem={(i) => handleLiquidate("redeem", i)}
			onPay={handlePayDebt}
			onBankrupt={handleBankruptcy}
		/>
		<VictoryDialog winner={winner !== null ? (game.players[winner] ?? null) : null} reason={winnerReason} netWorth={winner !== null ? netWorth(g, winner) : null} onNewMatch={() => { aiSession.cancel(); stopAnimation(); discardSave(); screen = "setup"; game = null; handoff = null; }} />
	</main>
{/if}
