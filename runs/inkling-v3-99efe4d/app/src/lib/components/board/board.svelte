<script lang="ts">
	import { onDestroy } from "svelte";
	import { BOARD, BOARD_INDEX_MAP } from "$lib/engine/board";
	import {
		upgradeAvailability,
		rentFor,
		outpostRefund,
		starbaseRefund,
		mortgageValue,
		takeoverPrice as engineTakeoverPrice,
	} from "$lib/engine/economy";
	import type { LastCard, MoveRecord } from "$lib/engine/types";
	import { gameStore } from "$lib/stores/game.svelte";
	import { sfxOutpostBuild } from "$lib/audio/sfx";
	import { PLAYER_COLORS } from "./geometry";
	import CenterHud from "./center-hud.svelte";
	import PropertyInspector from "$lib/components/property-inspector.svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";
	import { animateMover } from "./mover";
	import { effectsForMove, fireEffects, type EffectHandle } from "./effects";
	import Starfield from "./starfield.svelte";
	import SpaceTile from "./space-tile.svelte";
	import BuyDialog from "$lib/components/dialogs/buy-dialog.svelte";
	import UpgradeDialog from "$lib/components/dialogs/upgrade-dialog.svelte";
	import LiquidationDialog from "$lib/components/dialogs/liquidation-dialog.svelte";
	import VictoryDialog from "$lib/components/dialogs/victory-dialog.svelte";
	import CardDialog from "$lib/components/dialogs/card-dialog.svelte";
	import TakeoverDialog from "$lib/components/dialogs/takeover-dialog.svelte";

	let boardEl: HTMLDivElement | null = $state(null);
	let animatingPlayerId = $state<number | null>(null);
	let inspectorIndex = $state<number | null>(null);
	let animatedMove: MoveRecord | null = null;
	let resolvedLanding: MoveRecord | null = null;
	let closedHandledMove: MoveRecord | null = null;
	let buyOpen = $state(false);
	let upgradeOpen = $state(false);
	let liquidationOpen = $state(false);
	let cardOpen = $state(false);
	let takeoverOpen = $state(false);
	let resolvedCard: LastCard | null = null;
	let victoryDismissed = $state(false);
	let cancelled = false;
	/** Outstanding event-effect handles — cancelled on unmount. */
	let effectHandles: EffectHandle[] = [];

	const enhanced = $derived(graphicsStore.effectiveMode === "enhanced");

	const settled = $derived(animatingPlayerId === null);
	const gameState = $derived(gameStore.state);
	const activePlayerIndex = $derived(gameState?.currentPlayerIndex ?? 0);
	const activePlayer = $derived(gameState ? gameState.players[gameState.currentPlayerIndex] : null);
	const winnerIndex = $derived(gameState?.winnerIndex ?? null);
	const lastMove = $derived(gameState?.lastMove ?? null);
	const lastCard = $derived(gameState?.lastCard ?? null);
	const landedSpace = $derived(lastMove ? (BOARD_INDEX_MAP.get(lastMove.to) ?? null) : null);
	const landedOwnership = $derived(landedSpace ? gameState?.ownership[landedSpace.index] : undefined);
	const landedProperty = $derived(landedSpace && landedSpace.type === "property" ? landedSpace : null);
	const takeoverOwner = $derived(
		landedOwnership && landedSpace ? gameState?.players[landedOwnership.ownerId] : undefined,
	);

	const dialogOpen = $derived(
		cardOpen
			? "card"
			: takeoverOpen
				? "takeover"
				: buyOpen
					? "buy"
					: upgradeOpen
						? "upgrade"
						: liquidationOpen
							? "liquidation"
							: null,
	);
	// Inspector is view-only; it never opens under a dialog or outside the board phase.
	const inspectorInteractive = $derived(gameStore.phase === "playing" && !dialogOpen);
	function toggleInspector(index: number) {
		if (!inspectorInteractive) return;
		inspectorIndex = inspectorIndex === index ? null : index;
	}
	const lastProperty = $derived(landedProperty);
	// Kept as a legacy alias used by dialogs; the structured type already constrains it.
	const lastBuyable = $derived(
		landedSpace && (landedSpace.type === "property" || landedSpace.type === "galaxy") ? landedSpace : null,
	);

	// Close any open dialog and reset the landing-resolution bookkeeping
	// when a new move arrives (or the match leaves the playing phase).
	$effect(() => {
		const phase = gameStore.phase;
		const move = gameState?.lastMove ?? null;
		if (phase !== "playing") {
			buyOpen = false;
			upgradeOpen = false;
			liquidationOpen = false;
			cardOpen = false;
			takeoverOpen = false;
			resolvedLanding = null;
			resolvedCard = null;
			closedHandledMove = null;
			inspectorIndex = null;
			return;
		}
		if (move === closedHandledMove) return;
		closedHandledMove = move;
		buyOpen = false;
		upgradeOpen = false;
		liquidationOpen = false;
		cardOpen = false;
		takeoverOpen = false;
		resolvedLanding = null;
		resolvedCard = null;
		inspectorIndex = null;
	});

	// Animate the mover whenever a new move arrives — and fire the Enhanced
	// event effects off the same key (independent of the animation), so
	// instant no-op moves (e.g. a trapped stay) still trigger their effect.
	$effect(() => {
		const phase = gameStore.phase;
		const move = gameState?.lastMove ?? null;
		if (phase !== "playing" || !move) return;
		if (move === animatedMove) return;
		animatedMove = move;
		void runMover(move);
		fireEventEffects(move);
	});

	onDestroy(() => {
		cancelled = true;
		for (const handle of effectHandles) handle.cancel();
		effectHandles = [];
	});

	/**
	 * Resolve the landing once the mover settles — human seats only.
	 * AI Pilot seats are driven by the AI controller, which owns the entire
	 * landing rail (settle → takeover → buy/upgrade → liquidation → end turn)
	 * through the store's canonical transitions.
	 */
	$effect(() => {
		if (gameStore.phase !== "playing") return;
		if (gameStore.activeSeatKind === "ai") return;
		const move = lastMove;
		if (!move || !settled) return;
		if (move === resolvedLanding) return;
		if (winnerIndex !== null) return; // victory dialog owns the screen; cards never fire on a losing final move

		const card = lastCard;
		if (card) {
			// The drawn card comes first; the landing dialog opens after it is dismissed.
			if (resolvedCard !== card) {
				resolvedCard = card;
				cardOpen = true;
			}
			return;
		}
		resolvedLanding = move;
		const outcome = gameStore.settleLanding();
		if (outcome === "buy") buyOpen = true;
		else if (outcome === "upgrade") upgradeOpen = true;
		else if (outcome === "unaffordable") liquidationOpen = true;
		else if (outcome === "hostile") takeoverOpen = true;
	});

	function prefersReducedMotion(): boolean {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}

	async function runMover(move: MoveRecord) {
		if (cancelled) return;
		const board = boardEl;
		if (!board) return;
		animatingPlayerId = move.player;
		try {
			await animateMover({
				board,
				move,
				color: gameStore.playerColors[move.player] ?? PLAYER_COLORS[move.player % 4],
				finalPosition: gameStore.state?.players[move.player]?.position ?? move.to,
				prefersReducedMotion,
				enhanced,
			});
		} finally {
			if (!cancelled) animatingPlayerId = null;
		}
	}

	/** Fire the enhanced event effects (warp flash / vortex / flyby badge) for a move. */
	function fireEventEffects(move: MoveRecord) {
		const board = boardEl;
		if (!board) return;
		if (graphicsStore.effectiveMode !== "enhanced") return;
		// Key off the same post-settle final position the baseline mover uses.
		const finalPosition = gameStore.state?.players[move.player]?.position ?? move.to;
		const kinds = effectsForMove(move, finalPosition);
		if (kinds.length === 0) return;
		const handles = fireEffects(move, finalPosition, {
			board,
			reduceMotion: prefersReducedMotion(),
		});
		effectHandles = [...effectHandles, ...handles];
	}

	function closeDialog() {
		buyOpen = false;
		upgradeOpen = false;
		liquidationOpen = false;
		cardOpen = false;
		takeoverOpen = false;
	}

	/** Dismiss the card dialog — the drawn card is spent, then the landing settles. */
	function dismissCard() {
		gameStore.dismissCard();
		cardOpen = false;
		resolvedCard = null;
	}

	/** Hostile Takeover — apply the takeover, then close. */
	function onTakeoverConfirm() {
		const applied = gameStore.takeoverLastSpace();
		takeoverOpen = false;
		if (!applied) onTakeoverPass();
	}

	/** Hostile Takeover — pass and settle the rent/liquidation flow instead. */
	function onTakeoverPass() {
		const result = gameStore.takeoverPass();
		takeoverOpen = false;
		if (result === "unaffordable") liquidationOpen = true;
	}

	const availability = $derived.by(() => {
		if (!landedSpace || landedSpace.type !== "property") return null;
		return upgradeAvailability(gameState!, landedSpace.index, activePlayerIndex);
	});

	function ownedProperties(): { index: number; name: string; outposts: number; starbase: boolean; upgradeRefund: number; mortgageRefund: number }[] {
		if (!gameState) return [];
		return Object.entries(gameState.ownership)
			.filter(([, o]) => o.ownerId === activePlayerIndex)
			.map(([index, o]) => {
				const space = BOARD_INDEX_MAP.get(Number(index));
				if (!space || (space.type !== "property" && space.type !== "galaxy")) return null;
				const upgradeRefund =
					(o.outposts > 0 && space.type === "property" ? o.outposts * outpostRefund(space) : 0) +
					(o.starbase && space.type === "property" ? starbaseRefund(space) : 0);
				return {
					index: space.index,
					name: space.name,
					outposts: o.outposts,
					starbase: o.starbase,
					upgradeRefund,
					mortgageRefund: mortgageValue(space),
				};
			})
			.filter((r): r is NonNullable<typeof r> => r !== null);
	}

	const liquidationOwned = $derived(ownedProperties());
	const rentAmount = $derived(landedSpace ? rentFor(gameState!, landedSpace.index) : 0);
	const creditorIndex = $derived(landedOwnership ? landedOwnership.ownerId : null);
	const creditorName = $derived(creditorIndex === null ? "" : gameState?.players[creditorIndex]?.name ?? "");

	function onBuy() {
		if (gameStore.buyLastSpace()) closeDialog();
	}

	function onPass() {
		closeDialog();
	}

	function onBuild(kind: "outpost" | "starbase") {
		if (gameStore.upgradeLastSpace(kind)) {
			sfxOutpostBuild();
			closeDialog();
		}
	}

	function onSkipUpgrade() {
		closeDialog();
	}

	function onPayRent() {
		if (gameStore.payLandingRent()) closeDialog();
	}

	function onSellUpgrades(index: number) {
		gameStore.sellAllUpgradesAt(index);
	}

	function onMortgage(index: number) {
		gameStore.mortgageAt(index);
	}

	function onBankrupt() {
		if (gameStore.declareBankruptcy()) closeDialog();
	}

	function onRestart() {
		gameStore.reset();
	}

	function onViewBoard() {
		victoryDismissed = true;
	}

	const victoryOpen = $derived(winnerIndex !== null && !victoryDismissed);

</script>

<div class="board-root">
	<div
		bind:this={boardEl}
		class="board"
		class:board--enhanced={enhanced}
		data-testid="board"
		data-settled={settled ? "true" : "false"}
		aria-label="Game board"
	>
		{#if enhanced}
			<Starfield />
		{/if}
		{#each BOARD as space (space.index)}
			<SpaceTile
				space={space}
				players={gameState?.players ?? []}
				animatingPlayerId={animatingPlayerId}
				ownership={gameState?.ownership[space.index]}
				playerColors={gameStore.playerColors}
				onTileClick={inspectorInteractive ? toggleInspector : undefined}
			/>
		{/each}
	</div>

	<CenterHud settling={!settled} controlsLocked={dialogOpen !== null || gameStore.activeSeatKind === "ai"} />

	{#if inspectorIndex !== null && gameState}
		<PropertyInspector
			state={gameState}
			index={inspectorIndex}
			onClose={() => (inspectorIndex = null)}
		/>
	{/if}
</div>

{#if lastBuyable && activePlayer}
	<BuyDialog
		open={buyOpen}
		onOpenChange={(v) => { if (!v) buyOpen = false; }}
		space={lastBuyable}
		credits={activePlayer.credits}
		onBuy={onBuy}
		onPass={onPass}
	/>
{/if}

{#if lastProperty && activePlayer && availability}
	<UpgradeDialog
		open={upgradeOpen}
		onOpenChange={(v) => { if (!v) upgradeOpen = false; }}
		space={lastProperty}
		credits={activePlayer.credits}
		availability={availability}
		onBuild={onBuild}
		onSkip={onSkipUpgrade}
	/>
{/if}

{#if lastBuyable && activePlayer}
	<LiquidationDialog
		open={liquidationOpen}
		onOpenChange={(v) => { if (!v) liquidationOpen = false; }}
		creditorName={creditorName}
		spaceName={lastBuyable.name}
		rent={rentAmount}
		playerCredits={activePlayer.credits}
		owned={liquidationOwned}
		onPayRent={onPayRent}
		onSellUpgrades={onSellUpgrades}
		onMortgage={onMortgage}
		onBankrupt={onBankrupt}
	/>
{/if}

{#if gameState && winnerIndex !== null}
	<VictoryDialog
		open={victoryOpen}
		onOpenChange={(v: boolean) => { if (!v) victoryDismissed = true; }}
		winnerName={gameState.players[winnerIndex].name}
		credits={gameState.players[winnerIndex].credits}
		properties={Object.values(gameState.ownership).filter((o) => o.ownerId === winnerIndex).length}
		onRestart={onRestart}
		onViewBoard={onViewBoard}
	/>
{/if}

{#if lastCard}
	<CardDialog
		open={cardOpen}
		onOpenChange={(v) => { if (!v) dismissCard(); }}
		card={lastCard}
		onContinue={dismissCard}
	/>
{/if}

{#if lastProperty && activePlayer && landedOwnership && takeoverOwner}
	<TakeoverDialog
		open={takeoverOpen}
		onOpenChange={(v) => { if (!v) onTakeoverPass(); }}
		space={lastProperty}
		ownerName={takeoverOwner.name}
		price={engineTakeoverPrice(lastProperty)}
		credits={activePlayer.credits}
		onTakeover={onTakeoverConfirm}
		onPass={onTakeoverPass}
	/>
{/if}
