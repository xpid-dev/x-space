<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { BLACK_HOLE_FUEL_COST } from "$lib/engine/game";
	import type { GameEvent, GameState } from "$lib/engine/types";
	import DiceTray from "./DiceTray.svelte";

	let {
		game,
		rolling = false,
		animating = false,
		rollToken = 0,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: {
		game: GameState;
		rolling?: boolean;
		animating?: boolean;
		rollToken?: number;
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canRoll = $derived(!game.hasRolled && !animating);
	const canPay = $derived(
		!!active?.inBlackHole && game.hasRolled && !animating && active.credits >= BLACK_HOLE_FUEL_COST,
	);
	const log = $derived(game.events.slice(-6).reverse());

	function describe(event: GameEvent): string {
		const player = "playerId" in event ? game.players.find((p) => p.id === event.playerId) : undefined;
		const label = player ? `${player.hull}-${player.id + 1}` : "Player";
		switch (event.type) {
			case "roll": {
				let text = `${label} rolled ${event.dice[0]}+${event.dice[1]} → Sector ${String(event.finalPosition).padStart(2, "0")}`;
				if (event.warpedFrom !== null) text += ` · warped ${String(event.warpedFrom).padStart(2, "0")} → ${String(event.finalPosition).padStart(2, "0")}`;
				if (event.earthGrants > 0) text += ` · Earth flyby +${event.earthGrants * 200} CR`;
				if (event.trapped) text += " · Event Horizon lock";
				if (event.escapedByDoubles) text += " · doubles escape";
				if (event.autoPaidEscape) text += ` · auto-paid ${BLACK_HOLE_FUEL_COST} CR fuel`;
				return text;
			}
			case "pay-escape":
				return `${label} burned ${event.cost} CR thruster fuel to escape`;
			case "turn-ended":
				return `Turn handed to Commander ${event.nextPlayerIndex + 1}`;
		}
	}
</script>

<Card class="command-deck">
	<header class="deck-header">
		<div>
			<div class="micro">COMMAND DECK · TURN HANDOFF</div>
			<h2>
				{#if active}
					<span style="color: {active.color}">{active.hull}</span> · {active.name}
				{/if}
			</h2>
		</div>
		{#if active}
			<div class="credits" role="group" aria-label="Credits">
				<span class="mono">{active.credits.toLocaleString()} CR</span>
				{#if active.inBlackHole}
					<Badge variant="destructive">BLACK HOLE · {active.blackHoleTurns}/3</Badge>
				{/if}
			</div>
		{/if}
	</header>

	<ul class="standings" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<li class:active={player.id === active?.id} style="--livery: {player.color}">
				<span class="dot"></span>
				<span class="stand-name">{player.hull}-{player.id + 1}</span>
				<span class="mono">SEC {String(player.position).padStart(2, "0")}</span>
				<span class="mono">{player.credits.toLocaleString()} CR</span>
			</li>
		{/each}
	</ul>

	<DiceTray values={game.lastDice} {rolling} {rollToken} />

	<div class="actions">
		{#if !game.hasRolled}
			<Button size="lg" class="cta min-h-12 px-6 text-base" onclick={onRoll} disabled={!canRoll}>
				ROLL DICE
			</Button>
		{:else}
			<Button size="lg" class="cta min-h-12 px-6 text-base" onclick={onEndTurn} disabled={animating}>
				END TURN
			</Button>
		{/if}
		{#if canPay}
			<Button size="lg" variant="secondary" class="min-h-12 px-5" onclick={onPay}>
				PAY {BLACK_HOLE_FUEL_COST} CR · ESCAPE
			</Button>
		{/if}
		<Button size="lg" variant="ghost" class="min-h-12 px-4" onclick={onNewGame}>
			NEW GAME
		</Button>
	</div>

	<section class="log" aria-label="Mission dispatch log">
		<div class="micro">MISSION DISPATCH</div>
		{#if log.length === 0}
			<p class="log-empty mono">Awaiting first launch. Roll dice to begin.</p>
		{:else}
			<ul>
				{#each log as event, i (i)}
					<li class="mono">{describe(event)}</li>
				{/each}
			</ul>
		{/if}
	</section>
</Card>

<style>
	.deck-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}
	.deck-header h2 {
		font-size: clamp(16px, 2vw, 24px);
		font-weight: 700;
		line-height: 1.1;
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		text-transform: uppercase;
	}
	.credits {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
	}
	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.standings {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.standings li {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 1px solid var(--border);
		padding: 4px 8px;
		font-size: 12px;
	}
	.standings li.active {
		border-color: var(--livery);
		box-shadow: inset 0 0 0 1px var(--livery);
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--livery);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
	.log {
		border-top: 1px solid var(--border);
		padding-top: 6px;
	}
	.log ul {
		list-style: none;
		padding: 0;
		margin: 4px 0 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.log li {
		font-size: 11px;
		color: var(--muted-foreground);
	}
	.log-empty {
		font-size: 11px;
		color: var(--micro-foreground);
	}
</style>
