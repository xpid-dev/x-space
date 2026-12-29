<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardDescription,
		CardFooter,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { BOARD } from "$lib/engine/board";
	import {
		BLACK_HOLE_MAX_TURNS,
		DICE_COUNT,
		FUEL_COST,
		TURN_LIMIT_ROUNDS,
	} from "$lib/engine/rules";
	import ShipGlyph from "$lib/components/board/ShipGlyph.svelte";
	import type { GameState } from "$lib/engine/types";
		import { actingPlayer as interactionPlayer } from "$lib/engine/state";
	import { graphics } from "$lib/stores/graphics.svelte";

	let {
		game,
		onRoll,
		onTrade,
		onEndTurn,
		onPayFuel,
		onHelp,
		onUseThrusters,
		canRoll,
		canPay,
		canUseThrusters,
		diceExhausted,
		error,
		activity,
		muted,
		onToggleMute,
		humanLocked,
	}: {
		game: GameState;
		onRoll: () => void;
		onTrade: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onHelp: () => void;
		onUseThrusters: () => void;
		canRoll: boolean;
		canPay: boolean;
		canUseThrusters: boolean;
		diceExhausted: boolean;
		error: string | null;
		activity: readonly string[];
		muted: boolean;
		onToggleMute: () => void;
		humanLocked: boolean;
	} = $props();

	const activePlayer = $derived(game.players[game.currentPlayerIndex]);
	const actingPlayer = $derived(interactionPlayer(game));
	const activeSpace = $derived(BOARD[activePlayer.position]);
	const diceIndexes = Array.from({ length: DICE_COUNT }, (_, index) => index);
	const dice = $derived(
		game.phase.status === "awaiting-roll" ||
		game.phase.status === "victory" ||
		game.phase.status === "trade"
			? null
			: game.phase.dice,
	);
	const finalBlackHoleRoll = $derived(
		game.phase.status === "black-hole-payment" &&
			activePlayer.blackHoleTurns === BLACK_HOLE_MAX_TURNS,
	);
	const phaseLabel = $derived.by(() => {
		switch (game.phase.status) {
			case "awaiting-roll":
				return "Ready to roll";
			case "awaiting-end":
				return game.phase.outcome === "auto-pay-failed" ? "Fuel unavailable" : "Awaiting end turn";
			case "black-hole-payment":
				return finalBlackHoleRoll ? "Final escape decision" : "Fuel decision";
			case "auction":
				return "Orbital auction";
			case "trade":
				return "Trade review";
			case "purchase":
				return "Purchase decision";
			case "upgrade":
				return "Upgrade decision";
			case "card":
				return "Card draw";
			case "takeover":
				return "Hostile takeover";
			case "liquidation":
				return "Liquidation";
			case "victory":
				return "Match complete";
		}
	});
	const instruction = $derived.by(() => {
		switch (game.phase.status) {
			case "awaiting-roll":
				return activePlayer.inBlackHole
					? "Trapped in the Event Horizon. Roll doubles to escape."
					: `Roll ${DICE_COUNT} dice to move clockwise around the ring.`;
			case "awaiting-end":
				return game.phase.outcome === "auto-pay-failed"
					? "Fuel is unavailable. End turn when ready; no debt was added."
					: "End turn to pass the helm.";
			case "black-hole-payment":
				return finalBlackHoleRoll
					? `Use Escape Thrusters to escape free, or pay ${FUEL_COST} CR fuel.`
					: `Pay ${FUEL_COST} CR to escape, or decline and remain trapped.`;
			case "auction":
				return "Bid or drop out in the orbital auction dialog.";
			case "trade":
				return "Review the proposed asset and credit exchange.";
			case "purchase":
				return "Choose Buy or Pass in the purchase dialog.";
			case "upgrade":
				return "Build an Outpost or Starbase, or skip the upgrade.";
			case "card":
				return "Resolve the drawn card or keep Escape Thrusters.";
			case "takeover":
				return "Buy the planet from its owner or pass and pay normal rent.";
			case "liquidation":
				return `Raise ${game.phase.debt} CR, pay the debt, or declare bankruptcy.`;
			case "victory":
				return game.phase.reason === "turn-limit"
					? `Highest net worth after ${TURN_LIMIT_ROUNDS} completed rounds.`
					: "The last active player holds the final frontier.";
		}
	});
</script>

<Card
	class="hud-card"
	data-testid="game-hud"
	data-active-player={activePlayer.id}
	data-acting-player={actingPlayer.id}
	data-credits={activePlayer.credits}
	data-position={activePlayer.position}
	data-phase={game.phase.status}
	data-player-color={activePlayer.color}
	data-controller={activePlayer.controller}
>
	<CardHeader class="hud-header">
		<div class="hud-title-row">
			<div class="hud-identity">
				<ShipGlyph icon={activePlayer.icon} />
				<div>
					<CardTitle>{activePlayer.name}’s turn</CardTitle>
					<CardDescription>{activeSpace.name} · {activePlayer.credits} CR</CardDescription>
				</div>
			</div>
			<div class="hud-header-actions">
				<Button
					data-testid="graphics-toggle"
					data-graphics-mode={graphics.mode}
					variant="ghost"
					size="sm"
					onclick={() => graphics.toggle()}
					aria-pressed={graphics.enhanced}
					aria-label={`Graphics Mode: ${graphics.mode === "enhanced-visuals" ? "Enhanced Visuals" : "Classic HUD"}`}
					class="h-11 min-w-11 graphics-toggle"
				>
					{graphics.enhanced ? "Enhanced" : "Classic"}
				</Button>
				<Button
					data-testid="mute-toggle"
					variant="ghost"
					size="sm"
					onclick={onToggleMute}
					aria-pressed={muted}
					aria-label={muted ? "Unmute sound" : "Mute sound"}
					class="h-11 min-w-11"
				>
					{muted ? "Unmute" : "Mute"}
				</Button>
				<Button data-testid="hud-help" variant="ghost" size="sm" onclick={onHelp} aria-label="How to play" class="h-11 min-w-11">Help</Button>
				<Badge variant={activePlayer.inBlackHole ? "destructive" : "secondary"}>{phaseLabel}</Badge>
			</div>
		</div>
	</CardHeader>
	<CardContent class="hud-content">
		<div class="hud-status">
			<div class="dice-pair" data-testid="dice" data-values={dice ? dice.join("-") : "pending"}>
				{#each diceIndexes as index (index)}
					<span class="die">{dice?.[index] ?? "?"}</span>
				{/each}
			</div>
			<p class="hud-instruction">{instruction}</p>
		</div>
		{#if error || diceExhausted}
			<p class="hud-error" role="alert">
				{error ?? "No deterministic dice remaining. Reload with a longer ?rolls= queue."}
			</p>
		{/if}
		<div class="hud-log">
			<h4>Mission log</h4>
			{#if activity.length === 0}
				<p>Awaiting the first roll.</p>
			{:else}
				<ScrollArea class="hud-log-scroll" data-testid="activity-log" aria-label="Mission activity log">
					<ol class="hud-log-list">
						{#each activity as message, index (index)}<li>{message}</li>{/each}
					</ol>
				</ScrollArea>
			{/if}
		</div>
	</CardContent>
	<CardFooter class="hud-actions">
		{#if game.phase.status === "black-hole-payment"}
			<Button data-testid="pay-fuel" onclick={onPayFuel} disabled={humanLocked || !canPay} class="h-11 min-w-0 flex-1">
				Pay Fuel · {FUEL_COST} CR
			</Button>
			{#if canUseThrusters}
				<Button data-testid="use-thrusters" variant="secondary" onclick={onUseThrusters} disabled={humanLocked} class="h-11 min-w-0 flex-1">
					Use Thrusters
				</Button>
			{/if}
			{#if !finalBlackHoleRoll}
				<Button
					data-testid="decline-fuel"
					variant="outline"
					onclick={onEndTurn}
					disabled={humanLocked}
					class="h-11 min-w-0 flex-1"
				>
					Decline &amp; End Turn
				</Button>
			{/if}
		{:else if game.phase.status === "awaiting-end"}
			<Button data-testid="end-turn" onclick={onEndTurn} disabled={humanLocked} class="h-11 w-full">End Turn</Button>
		{:else if game.phase.status === "awaiting-roll"}
			<div class="hud-roll-actions">
				<Button data-testid="roll-dice" onclick={onRoll} disabled={humanLocked || !canRoll} class="h-11 flex-1">
					Roll Dice
				</Button>
				<Button data-testid="open-trade" variant="outline" onclick={onTrade} disabled={humanLocked} class="h-11 flex-1">
					Trade
				</Button>
			</div>
		{:else}
			<span class="hud-resolution">
				{game.phase.status === "victory"
					? `Match complete — ${activePlayer.name} wins.`
					: "Resolve the dialog to continue."}
			</span>
		{/if}
	</CardFooter>
</Card>
