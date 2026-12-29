<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		Content as DialogContent,
		Dialog,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { BOARD } from "$lib/engine/board";
	import { cardById, cardEffectSummary } from "$lib/engine/cards";
	import { canDeclareBankruptcy, ownsColorPair, wouldInvalidateUpgrade } from "$lib/engine/economy";
	import { mortgageValue, TURN_LIMIT_ROUNDS, upgradeCost, upgradeResaleValue } from "$lib/engine/rules";
	import CardGlyph from "./CardGlyph.svelte";
	import { actingPlayer } from "$lib/engine/state";
import type { GameState, TradeOffer, TurnPhase } from "$lib/engine/types";
	import { tierName } from "$lib/stores/controller-utils";
import TradingDialogs from "./TradingDialogs.svelte";

	let {
		game,
		reducedMotion,
		humanLocked,
		canBuy,
		canBuild,
		canAffordBuild,
		canPayDebt,
		canBuyTakeover,
		onBuy,
		onPass,
		onBuild,
		onSkipUpgrade,
		onCancelUpgrade,
		onSell,
		onMortgage,
		onPayDebt,
		onBankrupt,
		onResolveCard,
		onKeepCard,
		onBuyTakeover,
		onPassTakeover,
		onAuctionBid,
		onAuctionDrop,
		onTradePropose,
		onTradeAccept,
		onTradeDecline,
		tradeComposerOpen,
		onCloseTradeComposer,
		onInspect,
		graphicsMode,
		onToggleGraphics,
	}: {
		game: GameState;
		reducedMotion: boolean;
		humanLocked: boolean;
		canBuy: boolean;
		canBuild: boolean;
		canAffordBuild: boolean;
		canPayDebt: boolean;
		canBuyTakeover: boolean;
		onBuy: () => void;
		onPass: () => boolean;
		onBuild: () => void;
		onSkipUpgrade: () => boolean;
		onCancelUpgrade: () => void;
		onSell: (spaceIndex: number) => void;
		onMortgage: (spaceIndex: number) => void;
		onPayDebt: () => void;
		onBankrupt: () => void;
		onResolveCard: () => void;
		onKeepCard: () => void;
		onBuyTakeover: () => void;
		onPassTakeover: () => boolean;
		onAuctionBid: (amount: number) => void;
		onAuctionDrop: () => void;
		onTradePropose: (offer: TradeOffer) => void;
		onTradeAccept: () => void;
		onTradeDecline: () => void;
		tradeComposerOpen: boolean;
		onCloseTradeComposer: () => void;
		onInspect: () => void;
		graphicsMode: "classic-hud" | "enhanced-visuals";
		onToggleGraphics: () => void;
	} = $props();

	type ActionPhase = Extract<
		TurnPhase,
		{ status: "purchase" | "upgrade" | "card" | "takeover" | "liquidation" | "victory" | "auction" | "trade" }
	>;
	type ActionSnapshot = {
		readonly game: GameState;
		readonly phase: ActionPhase;
	};

	let snapshot = $state.raw<ActionSnapshot | null>(null);
	let nextSnapshot = $state.raw<ActionSnapshot | null>(null);
	let dialogOpen = $state(false);
	let transitioning = $state(false);
	let dismissalPending = $state(false);
	const aiTurn = $derived(
		game.phase.status !== "victory" && actingPlayer(game).controller === "ai",
	);
	const locked = $derived(transitioning || humanLocked || aiTurn);
	const dismissable = $derived(
		!locked &&
			!dismissalPending &&
			(tradeComposerOpen ||
				snapshot?.phase.status === "purchase" ||
				snapshot?.phase.status === "upgrade" ||
				snapshot?.phase.status === "takeover"),
	);

	function isActionPhase(phase: TurnPhase): phase is ActionPhase {
		return (
			phase.status === "auction" ||
			phase.status === "trade" ||
			phase.status === "purchase" ||
			phase.status === "upgrade" ||
			phase.status === "card" ||
			phase.status === "takeover" ||
			phase.status === "liquidation" ||
			phase.status === "victory"
		);
	}

	function actionKey(phase: ActionPhase): string {
		switch (phase.status) {
			case "auction":
				return `auction:${phase.spaceIndex}:${phase.actorId}:${phase.highestBid}:${phase.dropped.join("-")}`;
			case "trade":
				return `trade:${phase.offer.proposerId}:${phase.offer.recipientId}`;
			case "purchase":
				return `purchase:${phase.spaceIndex}`;
			case "upgrade":
				return `upgrade:${phase.spaceIndex}:${phase.targetTier}`;
			case "card":
				return `card:${phase.cardId}:${phase.drawId}`;
			case "takeover":
				return `takeover:${phase.spaceIndex}:${phase.sellerId}:${phase.price}`;
			case "liquidation":
				return `liquidation:${phase.spaceIndex}:${phase.continuation.kind}:${phase.continuation.kind === "upgrade" ? phase.continuation.targetTier : phase.continuation.kind === "card" ? phase.continuation.drawId : ""}`;
			case "victory":
				return `victory:${phase.winnerId}`;
		}
	}

	function makeSnapshot(currentGame: GameState): ActionSnapshot | null {
		if (!isActionPhase(currentGame.phase)) return null;
		return { game: currentGame, phase: currentGame.phase };
	}

	function sameAction(first: ActionSnapshot, second: ActionSnapshot): boolean {
		return actionKey(first.phase) === actionKey(second.phase);
	}

	$effect(() => {
		if (!transitioning && snapshot?.game !== game) dismissalPending = false;
		if (humanLocked && !aiTurn) {
			snapshot = null;
			nextSnapshot = null;
			transitioning = false;
			dismissalPending = false;
			dialogOpen = false;
			return;
		}
		const next = makeSnapshot(game);
		if (transitioning) {
			nextSnapshot = next;
			return;
		}
		if (!next) {
			if (snapshot) {
				nextSnapshot = null;
				transitioning = true;
				dismissalPending = false;
				dialogOpen = false;
			}
			return;
		}
		if (!snapshot) {
			snapshot = next;
			dismissalPending = false;
			dialogOpen = true;
			return;
		}
		if (snapshot.game === game && sameAction(snapshot, next)) return;
		if (sameAction(snapshot, next)) {
			snapshot = next;
			return;
		}
		nextSnapshot = next;
		transitioning = true;
		dismissalPending = false;
		dialogOpen = false;
	});

	function handleOpenChange(nextOpen: boolean): void {
		if (!nextOpen && tradeComposerOpen) {
			onCloseTradeComposer();
			return;
		}
		if (nextOpen || locked || humanLocked || !dismissable || dismissalPending) return;
		dismissalPending = true;
		let accepted = false;
		if (snapshot?.phase.status === "purchase") accepted = onPass();
		if (snapshot?.phase.status === "upgrade") accepted = onSkipUpgrade();
		if (snapshot?.phase.status === "takeover") accepted = onPassTakeover();
		if (!accepted) dismissalPending = false;
	}

	function handleOpenChangeComplete(wasOpen: boolean): void {
		if (wasOpen || !transitioning) return;
		const next = nextSnapshot;
		nextSnapshot = null;
		if (next) {
			snapshot = next;
			dialogOpen = true;
		} else {
			snapshot = null;
		}
		transitioning = false;
		dismissalPending = false;
	}
</script>

<Dialog
	open={dialogOpen || tradeComposerOpen}
	onOpenChange={handleOpenChange}
	onOpenChangeComplete={handleOpenChangeComplete}
>
	<DialogContent
		showClose={false}
		class="action-dialog"
		data-testid="action-dialog"
		data-phase={snapshot?.phase.status ?? (tradeComposerOpen ? "trade-composer" : undefined)}
		data-reduced-motion={reducedMotion ? "true" : "false"}
		escapeKeydownBehavior={dismissable ? "close" : "ignore"}
		interactOutsideBehavior={dismissable ? "close" : "ignore"}
	>
		<div class="dialog-inspector-trigger">
			<Button data-testid="inspect-tiles" variant="ghost" onclick={onInspect} disabled={locked}>Inspect any tile</Button>
			<Button
				data-testid="graphics-toggle-dialog"
				variant="ghost"
				onclick={onToggleGraphics}
				disabled={locked}
				aria-pressed={graphicsMode === "enhanced-visuals"}
			>
				Graphics: {graphicsMode === "enhanced-visuals" ? "Enhanced" : "Classic"}
			</Button>
		</div>
		{#if tradeComposerOpen && game.phase.status === "awaiting-roll"}
			<TradingDialogs
				game={game}
				{locked}
				composer
				onBid={onAuctionBid}
				onDrop={onAuctionDrop}
				onPropose={(offer) => {
					onCloseTradeComposer();
					onTradePropose(offer);
				}}
				onAccept={onTradeAccept}
				onDecline={onTradeDecline}
				onCloseComposer={onCloseTradeComposer}
			/>
		{:else if snapshot}
			{@const phase = snapshot.phase}
			{@const currentGame = snapshot.game}
			{@const player = currentGame.players[currentGame.currentPlayerIndex]}
			{#if phase.status === "auction" || phase.status === "trade"}
				{#key actionKey(phase)}
				<TradingDialogs
					game={currentGame}
					{locked}
					onBid={onAuctionBid}
					onDrop={onAuctionDrop}
					onPropose={onTradePropose}
					onAccept={onTradeAccept}
					onDecline={onTradeDecline}
					onCloseComposer={onCloseTradeComposer}
				/>
				{/key}
			{:else if phase.status === "purchase"}
				{@const space = BOARD[phase.spaceIndex]}
				<div data-testid="purchase-dialog">
					<DialogHeader>
						<DialogTitle>Claim {space.name}?</DialogTitle>
						<DialogDescription>
							{player.name} has {player.credits} CR. Acquire this {space.kind === "galaxy" ? "Galaxy" : "property"} for {space.basePrice} CR?
						</DialogDescription>
					</DialogHeader>
					<div class="dialog-facts">
						<span>Purchase price <strong>{space.basePrice} CR</strong></span>
						<span>{space.kind === "galaxy" ? "Galaxy rent scales with ownership" : "Pair ownership unlocks the System Bonus"}</span>
					</div>
					<DialogFooter>
						<Button data-testid="pass-purchase" variant="outline" onclick={onPass} disabled={locked}>
							Pass
						</Button>
						<Button data-testid="buy-property" onclick={onBuy} disabled={locked || !canBuy}>
							Buy · {space.basePrice} CR
						</Button>
					</DialogFooter>
				</div>
			{:else if phase.status === "upgrade"}
				{@const space = BOARD[phase.spaceIndex]}
				{@const asset = currentGame.assets.find((candidate) => candidate.spaceIndex === phase.spaceIndex)}
				<div data-testid="upgrade-dialog">
					<DialogHeader>
						<DialogTitle>Develop {space.name}</DialogTitle>
						<DialogDescription>
							{player.name} can build {tierName(phase.targetTier)} for {upgradeCost(space.basePrice)} CR.
						</DialogDescription>
					</DialogHeader>
					<div class="dialog-facts">
						<span>Current tier <strong>{asset?.tier ?? 0} / 4</strong></span>
						<span>{phase.targetTier === 4 && space.kind === "property" && ownsColorPair(currentGame, player.id, space.group) ? "System Bonus active · Starbase unlocked" : "On-landing construction"}</span>
					</div>
					<DialogFooter>
						<Button
							data-testid="skip-upgrade"
							variant="outline"
							onclick={onSkipUpgrade}
							disabled={locked}
						>
							Skip
						</Button>
						<Button data-testid="build-upgrade" onclick={onBuild} disabled={locked || !canBuild}>
							{canAffordBuild ? `Build · ${upgradeCost(space.basePrice)} CR` : `Liquidate to Build · ${upgradeCost(space.basePrice)} CR`}
						</Button>
					</DialogFooter>
				</div>
			{:else if phase.status === "card"}
				{@const card = cardById(phase.cardId)}
				<div class="card-dialog" data-testid="card-dialog" data-card-id={card.id} data-draw-id={phase.drawId}>
					<DialogHeader>
						<div class="card-dialog-heading">
							<CardGlyph icon={card.icon} />
							<div>
								<p class="dialog-kicker">{card.kind === "cosmic-anomaly" ? "COSMIC ANOMALY" : "SUBSPACE TRANSMISSION"}</p>
								<DialogTitle>{card.name}</DialogTitle>
							</div>
						</div>
						<DialogDescription>{player.name} drew this card. Resolve its effect to continue.</DialogDescription>
					</DialogHeader>
					<p class="card-effect-summary">{cardEffectSummary(card.effect)}</p>
					<div class="dialog-facts"><span>Draw sequence <strong>#{phase.drawId}</strong></span><span>{card.keepable ? "Keepable utility card" : "One-time event"}</span></div>
					<DialogFooter>
						{#if card.keepable}
							<Button data-testid="resolve-card" variant="outline" onclick={onResolveCard} disabled={locked}>Discard</Button>
							<Button data-testid="keep-card" onclick={onKeepCard} disabled={locked}>Keep card</Button>
						{:else}
							<Button data-testid="resolve-card" onclick={onResolveCard} disabled={locked}>Resolve card</Button>
						{/if}
					</DialogFooter>
				</div>
			{:else if phase.status === "takeover"}
				{@const space = BOARD[phase.spaceIndex]}
				{@const seller = currentGame.players.find((candidate) => candidate.id === phase.sellerId)}
				<div data-testid="takeover-dialog">
					<DialogHeader>
						<DialogTitle>Hostile takeover: {space.name}?</DialogTitle>
						<DialogDescription>{player.name} can buy {seller?.name ?? "the owner"}’s unupgraded planet for {phase.price} CR instead of paying rent.</DialogDescription>
					</DialogHeader>
					<div class="dialog-facts"><span>Takeover price <strong>{phase.price} CR</strong></span><span>Passing resolves normal rent</span></div>
					<DialogFooter>
						<Button data-testid="pass-takeover" variant="outline" onclick={onPassTakeover} disabled={locked}>Pass &amp; pay rent</Button>
						<Button data-testid="buy-takeover" onclick={onBuyTakeover} disabled={locked || !canBuyTakeover}>Takeover · {phase.price} CR</Button>
					</DialogFooter>
				</div>
			{:else if phase.status === "liquidation"}
				{@const space = BOARD[phase.spaceIndex]}
				{@const creditor = phase.creditorId === null ? null : currentGame.players.find((candidate) => candidate.id === phase.creditorId)}
				<div data-testid="liquidation-dialog">
					<DialogHeader>
						<DialogTitle>{phase.continuation.kind === "card" ? "Card fee required" : "Liquidation required"}</DialogTitle>
						<DialogDescription>
							{player.name} owes {phase.debt} CR{creditor ? ` to ${creditor.name}` : " to the bank"}. Sell upgrades or mortgage assets to settle the debt.
						</DialogDescription>
					</DialogHeader>
					<p class="dialog-continuation">
						{phase.continuation.kind === "upgrade"
							? `Paying will complete ${tierName(phase.continuation.targetTier)} on ${space.name} exactly once.`
							: phase.continuation.kind === "card"
								? `The ${cardById(phase.continuation.cardId).name} fee remains due until paid.`
								: `Rent for ${space.name} remains due until paid.`}
					</p>
					<div class="liquidation-list" data-testid="liquidation-assets">
						{#each currentGame.assets.filter((asset) => asset.ownerId === player.id) as asset (asset.spaceIndex)}
							{@const assetSpace = BOARD[asset.spaceIndex]}
							<div class="liquidation-row" data-space={asset.spaceIndex}>
								<span><strong>{assetSpace.name}</strong><small>{asset.mortgaged ? "Mortgaged" : asset.tier > 0 ? tierName(asset.tier) : "Unupgraded"}</small></span>
								{#if asset.tier > 0}
									<Button
										data-testid={`sell-${asset.spaceIndex}`}
										variant="outline"
										onclick={() => onSell(asset.spaceIndex)}
										disabled={locked || wouldInvalidateUpgrade(currentGame, asset.spaceIndex)}
									>
										Sell · {upgradeResaleValue(assetSpace.basePrice)} CR
									</Button>
								{:else if !asset.mortgaged}
									<Button
										data-testid={`mortgage-${asset.spaceIndex}`}
										variant="outline"
										onclick={() => onMortgage(asset.spaceIndex)}
										disabled={locked || wouldInvalidateUpgrade(currentGame, asset.spaceIndex)}
									>
										Mortgage · {mortgageValue(assetSpace.basePrice)} CR
									</Button>
								{/if}
							</div>
						{:else}
							<p class="dialog-empty">No assets available to liquidate.</p>
						{/each}
					</div>
					<DialogFooter>
						{#if phase.continuation.kind === "upgrade"}
							<Button
								data-testid="cancel-upgrade"
								variant="outline"
								onclick={onCancelUpgrade}
								disabled={locked || phase.mutated}
							>
								{phase.mutated ? "Cancellation unavailable" : "Cancel upgrade"}
							</Button>
						{/if}
						<Button
							data-testid="declare-bankruptcy"
							variant="destructive"
							onclick={onBankrupt}
							disabled={locked || !canDeclareBankruptcy(currentGame)}
						>
							Declare Bankruptcy
						</Button>
						<Button data-testid="pay-debt" onclick={onPayDebt} disabled={locked || !canPayDebt}>
							Pay {phase.debt} CR
						</Button>
					</DialogFooter>
				</div>
			{:else if phase.status === "victory"}
				{@const winner = currentGame.players.find((candidate) => candidate.id === phase.winnerId)}
				<div class="victory-dialog" data-testid="victory-dialog">
					<DialogHeader>
						<DialogTitle>{winner?.name ?? "Player"} wins!</DialogTitle>
						<DialogDescription>{phase.reason === "turn-limit" ? `Highest net worth after ${TURN_LIMIT_ROUNDS} completed rounds.` : "The last active ship holds the final frontier."}</DialogDescription>
					</DialogHeader>
					<div class="victory-seal" aria-hidden="true">VICTORY</div>
				</div>
			{/if}
		{/if}
	</DialogContent>
</Dialog>
