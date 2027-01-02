<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { BLACK_HOLE_FUEL_COST, type Player } from "$lib/engine/types";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
import { ScrollArea } from "$lib/components/ui/scroll-area";
import AuctionDialog from "./AuctionDialog.svelte";
import BuyDialog from "./BuyDialog.svelte";
import TradeDialog from "./TradeDialog.svelte";
import UpgradeDialog from "./UpgradeDialog.svelte";
import LiquidationDialog from "./LiquidationDialog.svelte";
import VictoryDialog from "./VictoryDialog.svelte";
import CardDialog from "./CardDialog.svelte";
import TakeoverDialog from "./TakeoverDialog.svelte";
import Standings from "./Standings.svelte";
	import Dice from "$lib/components/board/Dice.svelte";
	import ShipEmblem from "$lib/components/board/ShipEmblem.svelte";

	let { store }: { store: GameStore } = $props();
	let tradeOpen = $state(false);

	const game = $derived(store.game);
	const active: Player | undefined = $derived(
		game?.players[game.currentPlayerIndex],
	);
	const pending = $derived(game?.pendingAction ?? null);
const showDialogs = $derived(!store.animating && !!game && (!store.aiActive || game.phase === "gameOver"));
const canTrade = $derived(
	!!game &&
		(game.phase === "awaitingRoll" || game.phase === "awaitingEndTurn") &&
		!game.pendingAction &&
		!game.pendingTrade &&
		!store.animating &&
		!store.aiActive &&
		active?.controller === "human" &&
		!active.bankrupt &&
		game.players.some((p) => p.id !== active.id && !p.bankrupt),
);
const showPayFuel = $derived(
		!!active?.inBlackHole &&
			game?.phase === "awaitingRoll" &&
			active.credits >= BLACK_HOLE_FUEL_COST &&
			!store.animating,
	);
</script>

<div class="command-deck flex min-h-0 flex-1 flex-col">
	<Card class="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden p-2 lg:p-1.5" data-testid="command-deck">
	<div class="flex items-center justify-between gap-2">
		<p class="micro-label">Command Deck</p>
		{#if game}
			<p class="micro-label" aria-live="polite">
				Round {game.round}
			</p>
		{/if}
	</div>

	{#if active}
		<div class="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-0.5">
			<ShipEmblem hull={active.hull} color={active.color} size={26} />
			<div class="min-w-0 flex-1">
				<p class="truncate font-display text-sm font-semibold tracking-wide" style="color: {active.color}">
					{active.name}
				</p>
				<p class="font-mono text-xs tabular-nums text-muted-foreground">
					{active.credits.toLocaleString()} CR · Sector {String(active.position).padStart(2, "0")}
				</p>
			</div>
			{#if active.controller === "ai"}
				<span class="badge-ai">AI · {active.aiProfile === "aggressive" ? "AGGRESSIVE" : "CONSERVATIVE"}</span>
			{:else if active.bankrupt}
				<span class="badge-trap">ELIMINATED</span>
			{:else if active.inBlackHole}
				<span class="badge-trap">Black Hole</span>
			{:else if active.hasEscapeThrusters}
				<span class="badge-thrusters">THRUSTERS</span>
			{/if}
		</div>
	{/if}

	{#if game}
		<Standings {game} {active} hide={!!store.handoff} />
	{/if}

	<div class="flex shrink-0 flex-col">
		<Dice faces={store.diceFace ?? [1, 1]} rolling={store.animating} rollKey={store.diceKey} />
		{#if store.diceFace}
			<p class="dice-total mt-1 min-h-4 text-center font-mono text-xs tabular-nums text-muted-foreground" aria-live="polite">
				{store.diceFace[0]} + {store.diceFace[1]} = {store.diceFace[0] + store.diceFace[1]}
			</p>
		{/if}
	</div>

	<div class="flex flex-col gap-1">
		{#if game?.phase === "awaitingRoll"}
			<Button
				class="min-h-11 w-full font-display text-base font-bold tracking-widest"
				disabled={store.animating || store.aiActive}
				onclick={() => store.roll()}
			>
				ROLL DICE
			</Button>
		{:else if game?.phase === "awaitingEndTurn"}
			<Button
				class="min-h-11 w-full font-display text-base font-bold tracking-widest"
				disabled={store.animating || store.aiActive}
				onclick={() => store.endTurn()}
			>
				END TURN
			</Button>
		{/if}
		{#if canTrade}
			<Button
				variant="secondary"
				class="min-h-11 w-full font-display text-sm font-bold tracking-widest"
				data-testid="trade-button"
				onclick={() => (tradeOpen = true)}
			>
				TRADE
			</Button>
		{/if}
		{#if showPayFuel && !store.aiActive}
			<Button
				variant="secondary"
				class="min-h-11 w-full font-display text-sm font-bold tracking-widest"
				data-testid="pay-fuel"
				onclick={() => store.payFuel()}
			>
				PAY FUEL · {BLACK_HOLE_FUEL_COST} CR
			</Button>
		{/if}
		<!-- Below lg the center cell is ~190px: the Button base's px-4 +
		     tracking-widest makes "AI: NORMAL" overflow half the row and
		     clip. Compact padding/type under lg keeps both labels fully
		     visible without stacking (which pushed NEW GAME out of the
		     fixed-height deck). -->
		<div class="flex gap-2">
			<Button
				variant="ghost"
				class="min-h-11 min-w-0 flex-1 px-1.5 text-[11px] tracking-normal lg:min-h-9 lg:px-4 lg:text-xs lg:tracking-widest"
				onclick={() => store.showHelp()}
			>
				HELP
			</Button>
			<Button
				variant="ghost"
				class="min-h-11 min-w-0 flex-1 px-1.5 text-[11px] tracking-normal lg:min-h-9 lg:px-4 lg:text-xs lg:tracking-widest"
				data-testid="mute-toggle"
				aria-pressed={store.muted}
				onclick={() => store.toggleMute()}
			>
				{store.muted ? "UNMUTE" : "MUTE"}
			</Button>
		</div>
		<div class="flex gap-2">
			<Button
				variant="ghost"
				class="min-h-11 min-w-0 flex-1 px-1.5 text-[11px] tracking-normal lg:min-h-9 lg:px-4 lg:text-xs lg:tracking-widest"
				data-testid="graphics-toggle"
				aria-pressed={store.enhancedVisuals}
				onclick={() => store.toggleGraphics()}
			>
				{store.enhancedVisuals ? "ENHANCED" : "CLASSIC"}
			</Button>
			<Button
				variant="ghost"
				class="min-h-11 min-w-0 flex-1 px-1.5 text-[11px] tracking-normal lg:min-h-9 lg:px-4 lg:text-xs lg:tracking-widest"
				data-testid="ai-speed-toggle"
				aria-pressed={store.aiSpeed === "fast"}
				onclick={() => store.toggleAiSpeed()}
			>
				AI: {store.aiSpeed === "fast" ? "FAST" : "NORMAL"}
			</Button>
		</div>
		<Button
			variant="ghost"
			class="min-h-11 w-full text-xs tracking-widest lg:min-h-9"
			onclick={() => store.reset()}
		>
			NEW GAME
		</Button>
	</div>

	<!-- Reserved area: the log must never collapse to 0 while the deck
	     fits (QA-2). It is the flex shrink target, so if the deck is ever
	     short it gives up height first — but never below this floor. -->
	<ScrollArea class="dispatch-log min-h-10 flex-1 overflow-hidden rounded-md border border-border" data-testid="dispatch-log" aria-label="Mission Dispatch Log">
		<div class="flex min-h-0 flex-col">
			<p class="micro-label shrink-0 border-b border-border px-2 py-1">Mission Dispatch Log</p>
			<ul class="px-2 py-1 font-mono text-[11px] leading-5 text-muted-foreground" aria-live="polite">
				{#each [...store.log].reverse() as entry, i (i)}
					<li>{entry}</li>
				{/each}
			</ul>
		</div>
	</ScrollArea>
	</Card>
{#if !store.animating && game?.phase === "awaitingAuction"}
	<AuctionDialog {store} />
{:else if !store.animating && game?.pendingTrade}
	<TradeDialog {store} />
{:else if tradeOpen && !game?.pendingTrade}
	<TradeDialog {store} onClose={() => (tradeOpen = false)} />
{:else if showDialogs && game?.phase === "awaitingCard"}
	<!-- First: an unaffordable card queues a liquidation while still
	     awaitingCard; its actions are no-ops until acknowledgeCard routes
	     the phase to awaitingLiquidation, so CardDialog must win here. -->
	<CardDialog {store} />
{:else if showDialogs && pending?.kind === "buy"}
	<BuyDialog {store} spaceIndex={pending.spaceIndex} />
{:else if showDialogs && pending?.kind === "upgrade"}
	<UpgradeDialog {store} spaceIndex={pending.spaceIndex} />
{:else if showDialogs && pending?.kind === "takeover"}
	<TakeoverDialog {store} />
{:else if showDialogs && pending?.kind === "liquidation" && game?.phase === "awaitingLiquidation"}
	<LiquidationDialog {store} />
{:else if showDialogs && game?.phase === "gameOver"}
	<VictoryDialog {store} />
{/if}
</div>

<style>
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
	.badge-thrusters {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-mint);
		color: var(--signal-mint);
		white-space: nowrap;
	}
	.badge-ai {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-ion);
		color: var(--signal-ion);
		white-space: nowrap;
	}
	.badge-trap {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-crimson);
		color: var(--signal-crimson);
		white-space: nowrap;
	}
	@media (max-width: 639px) {
		:global(.dispatch-log) {
			min-height: 48px;
		}
		:global([data-testid="command-deck"]) {
			padding: 6px;
		}
	}
	.command-deck {
		position: relative;
	}
	.command-deck::before,
	.command-deck::after {
		content: "";
		position: absolute;
		width: 14px;
		height: 14px;
		border-color: var(--signal-ion);
		border-style: solid;
		pointer-events: none;
	}
	.command-deck::before {
		top: 4px;
		left: 4px;
		border-width: 1px 0 0 1px;
	}
	.command-deck::after {
		right: 4px;
		bottom: 4px;
		border-width: 0 1px 1px 0;
	}
</style>
