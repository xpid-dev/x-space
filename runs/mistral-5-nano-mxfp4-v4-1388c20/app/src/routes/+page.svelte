<script lang="ts">
	import { onMount, untrack } from "svelte";
	import { fade } from "svelte/transition";
	import Board from "$lib/components/board/Board.svelte";
	import SpaceBackdrop from "$lib/components/board/SpaceBackdrop.svelte";
	import PropertyInspector from "$lib/components/board/PropertyInspector.svelte";
	import { Button } from "$lib/components/ui/button";
	import GameDialogs from "$lib/components/hud/GameDialogs.svelte";
	import ResumeDialog from "$lib/components/hud/ResumeDialog.svelte";
	import TurnHandoff from "$lib/components/hud/TurnHandoff.svelte";
	import HelpScreen from "$lib/components/help/HelpScreen.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
		import { actingPlayer } from "$lib/engine/state";
	import { AiController } from "$lib/stores/ai-controller";
	import { audio } from "$lib/stores/audio.svelte";
	import { GameController } from "$lib/stores/game.svelte";
	import { TradingController } from "$lib/stores/trading-controller";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { motion } from "$lib/stores/motion.svelte";
	import { loadSettings, updateSettings, type AiSpeed } from "$lib/stores/settings";
	import {
		clearGame,
		invalidateGame,
		loadGame,
		preserveInvalidSave,
		saveGame,
		type SaveEnvelope,
	} from "$lib/stores/persistence";

	const controller = new GameController(
		typeof window === "undefined" ? "" : window.location.search,
	);
	const trading = new TradingController(controller);
	const reducedMotion = $derived(graphics.reducedMotion);
	let aiSpeed = $state<AiSpeed>("normal");
	const ai = new AiController(controller, {
		reducedMotion: () => reducedMotion,
		speed: () => aiSpeed,
	});
	$effect(() => {
		void reducedMotion;
		untrack(() => ai.sync());
	});
	let helpOpen = $state(false);
	let resumeSave = $state<SaveEnvelope | null>(null);
	let saveNotice = $state<string | null>(null);
	let inspectorOpen = $state(false);
	let tradeComposerOpen = $state(false);
	let inspectedSpace = $state<number | null>(null);

	controller.onTransition = (transition) => {
		motion.handleTransition(transition);
		try {
			audio.handleTransition(transition);
		} catch {
			// Audio is optional and must not invalidate a committed game action.
		}
	};
	controller.onPersist = (transition, session) => saveGame(transition.next, session);
	controller.onPersistRollback = (transition, session) => {
		if (!transition.previous) return invalidateGame();
		return saveGame(transition.previous, session) || preserveInvalidSave();
	};

	onMount(() => {
		graphics.init();
		audio.init();
		aiSpeed = loadSettings().aiSpeed;
		ai.sync();
		const unlock = () => audio.unlock();
		window.addEventListener("pointerdown", unlock, { capture: true });
		window.addEventListener("keydown", unlock, { capture: true });
		const loaded = loadGame();
		if (loaded.status === "ready") resumeSave = loaded.save;
		if (loaded.status === "invalid") {
			saveNotice =
				loaded.reason === "incompatible"
					? "The saved game uses an incompatible version. Start a new game to continue."
					: "The saved game could not be read. Start a new game to continue.";
		}
		return () => {
			ai.dispose();
			graphics.dispose();
			window.removeEventListener("pointerdown", unlock, { capture: true });
			window.removeEventListener("keydown", unlock, { capture: true });
			void audio.dispose();
		};
	});

	function resume(): void {
		const save = resumeSave;
		if (!save) return;
		tradeComposerOpen = false;
		try {
			controller.restore(save.state, save.session);
			motion.clear();
			resumeSave = null;
			saveNotice = null;
			inspectorOpen = false;
			inspectedSpace = null;
		} catch {
			clearGame();
			resumeSave = null;
			saveNotice = "The saved game could not be restored. Start a new game to continue.";
		}
	}

	function startNew(): void {
		void audio.dispose();
		audio.init();
		clearGame();
		controller.startNew();
		motion.clear();
		resumeSave = null;
		saveNotice = null;
		tradeComposerOpen = false;
		inspectorOpen = false;
		inspectedSpace = null;
	}

	function changeAiSpeed(event: Event): void {
		const value = (event.currentTarget as HTMLSelectElement).value as AiSpeed;
		aiSpeed = value;
		updateSettings({ aiSpeed: value });
		ai.sync();
	}

	function inspect(spaceIndex?: number): void {
		if (!controller.state) return;
		const phase = controller.state.phase;
		const fallback = "spaceIndex" in phase ? phase.spaceIndex : 0;
		inspectedSpace = spaceIndex ?? fallback;
		inspectorOpen = true;
	}
</script>

<div class="screen-stack">
	{#if controller.screen === "setup"}
		<div class="screen-transition" transition:fade={{ duration: reducedMotion ? 0 : 180 }}>
			<SetupScreen
				notice={saveNotice}
				onStart={(players, modifiers) => controller.start(players, modifiers)}
				onHelp={() => (helpOpen = true)}
			/>
		</div>
	{:else if controller.state}
		<div class="screen-transition" transition:fade={{ duration: reducedMotion ? 0 : 180 }}>
			<div class="game-screen">
				{#if graphics.enhanced}
					<SpaceBackdrop active />
				{/if}
				<header class="game-header">
					<span class="header-brand">Space Monopoly</span>
					<div class="handoff-slot">
						<TurnHandoff
							player={actingPlayer(controller.state)}
							phase={controller.state.phase}
							{reducedMotion}
						/>
					</div>
					<div class="header-meta">
						<span class="header-count">HOTSEAT / {controller.state.players.length} PLAYERS</span>
						<label class="ai-speed-control">
							AI speed
							<select data-testid="ai-speed" value={aiSpeed} onchange={changeAiSpeed}>
								<option value="normal">Normal</option>
								<option value="fast">Fast</option>
							</select>
						</label>
						<Button
							data-testid="board-new-game"
							variant="ghost"
							class="new-game-button"
							onclick={startNew}
						>
							New Game
						</Button>
					</div>
				</header>
				<Board
					game={controller.state}
					{reducedMotion}
					onRoll={() => controller.roll()}
					onTrade={() => (tradeComposerOpen = true)}
					onEndTurn={() => controller.endTurn()}
					onPayFuel={() => controller.payFuel()}
					onHelp={() => (helpOpen = true)}
					onUseThrusters={() => controller.useThrusters()}
					onInspect={inspect}
					humanLocked={controller.humanLocked}
					inspectedSpace={inspectorOpen ? inspectedSpace : null}
					muted={audio.muted}
					onToggleMute={() => audio.toggle()}
					canRoll={controller.canRoll}
					canPay={controller.canPay}
					canUseThrusters={controller.canUseThrusters}
					diceExhausted={controller.diceExhausted}
					error={controller.error ?? controller.inputError}
					activity={controller.activity}
				/>
				<GameDialogs
					game={controller.state}
					{reducedMotion}
					humanLocked={controller.humanLocked}
					canBuy={controller.canBuy}
					canBuyTakeover={controller.canBuyTakeover}
					canBuild={controller.canBuild}
					canAffordBuild={controller.canAffordBuild}
					canPayDebt={controller.canPayDebt}
					onBuy={() => controller.buy()}
					onPass={() => controller.pass()}
					onBuild={() => controller.build()}
					onSkipUpgrade={() => controller.skipUpgrade()}
					onCancelUpgrade={() => controller.cancelUpgrade()}
					onSell={(spaceIndex) => controller.sell(spaceIndex)}
					onMortgage={(spaceIndex) => controller.mortgage(spaceIndex)}
					onPayDebt={() => controller.payDebt()}
					onBankrupt={() => controller.bankrupt()}
					onResolveCard={() => controller.resolveCard(false)}
					onKeepCard={() => controller.resolveCard(true)}
					onBuyTakeover={() => controller.buyTakeover()}
					onPassTakeover={() => controller.passTakeover()}
					onAuctionBid={(amount) => trading.bid(amount)}
					onAuctionDrop={() => trading.drop()}
					onTradePropose={(offer) => trading.propose(offer)}
					onTradeAccept={() => trading.accept()}
					onTradeDecline={() => trading.decline()}
					{tradeComposerOpen}
					onCloseTradeComposer={() => (tradeComposerOpen = false)}
					onInspect={() => inspect()}
					graphicsMode={graphics.mode}
					onToggleGraphics={() => graphics.toggle()}
				/>
				<PropertyInspector
					game={controller.state}
					open={inspectorOpen}
					spaceIndex={inspectedSpace}
					onOpenChange={(open) => (inspectorOpen = open)}
					onSelect={(spaceIndex) => (inspectedSpace = spaceIndex)}
				/>
			</div>
		</div>
	{/if}
</div>

{#if helpOpen}
	<HelpScreen onClose={() => (helpOpen = false)} {reducedMotion} />
{/if}

{#if resumeSave}
	<ResumeDialog save={resumeSave} onResume={resume} onStartNew={startNew} />
{/if}
