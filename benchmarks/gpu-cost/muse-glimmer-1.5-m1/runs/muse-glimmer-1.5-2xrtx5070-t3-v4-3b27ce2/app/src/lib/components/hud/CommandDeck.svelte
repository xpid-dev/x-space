<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card } from "$lib/components/ui/card/index.js";
	import type { GameState } from "$lib/engine/types";
	import Die from "$lib/components/board/Die.svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";

	let {
		gameState,
		dice = [1, 1],
		tumbling = false,
		animating = false,
		log = [],
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		gameState: GameState;
		dice?: [number, number];
		tumbling?: boolean;
		animating?: boolean;
		log?: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const current = $derived(gameState.players[gameState.currentPlayerIndex]);
	const canRoll = $derived(!animating && !gameState.hasRolled);
	const canEnd = $derived(!animating && gameState.hasRolled);
	const trapped = $derived(current?.inBlackHole ?? false);
	const canPay = $derived(!animating && trapped && !gameState.hasRolled && (current?.credits ?? 0) >= 50);
</script>

<Card class="command-deck" role="region" aria-label="Command Deck">
	<header class="deck-head">
		<div>
			<p class="micro">COMMAND DECK · ROUND {gameState.turnCount}</p>
			{#if current}
				<h2 class="commander" style="color: {current.color}">
					{current.name} <span class="micro">· {current.hull}</span>
				</h2>
			{/if}
		</div>
		{#if trapped}
			<Badge variant="destructive">EVENT HORIZON</Badge>
		{:else if gameState.hasRolled}
			<Badge>ROLLED</Badge>
		{:else}
			<Badge variant="secondary">AWAITING ROLL</Badge>
		{/if}
	</header>

	<ul class="standings">
		{#each gameState.players as player, i (player.id)}
			<li class:active={i === gameState.currentPlayerIndex} style="--livery: {player.color}">
				<span class="mini-token"><ShipToken playerId={player.id} hull={player.hull} color={player.color} position={player.position} trapped={player.inBlackHole} /></span>
				<span class="stand-name">{player.name}</span>
				<span class="stand-credits">{player.credits.toLocaleString("en-US")} CR</span>
				{#if player.inBlackHole}<Badge variant="destructive" class="stand-badge">BH {player.blackHoleTurns}/2</Badge>{/if}
				{#if i === gameState.currentPlayerIndex}<Badge class="stand-badge">ACTIVE</Badge>{/if}
			</li>
		{/each}
	</ul>

	<div class="dice-tray">
		<Die value={dice[0]} {tumbling} />
		<Die value={dice[1]} {tumbling} />
		<span class="dice-total">{dice[0] + dice[1]}</span>
	</div>

	<div class="actions">
		<Button size="lg" variant={canRoll ? "default" : "secondary"} class="cta" disabled={!canRoll} onclick={onRoll} aria-label="Roll Dice">ROLL DICE</Button>
		{#if canPay}
			<Button size="lg" variant="secondary" class="cta" onclick={onPayEscape} aria-label="Pay 50 credits to escape Black Hole">PAY 50 CR · ESCAPE</Button>
		{/if}
		<Button size="lg" variant={canEnd ? "default" : "secondary"} class="cta" disabled={!canEnd} onclick={onEndTurn} aria-label="End Turn">END TURN</Button>
	</div>
	{#if trapped && !gameState.hasRolled}
		<p class="hint">Roll doubles to escape free, or burn 50 CR thruster fuel. Auto-pay on the third failed roll.</p>
	{/if}

	<div class="log-wrap">
		<p class="micro">MISSION DISPATCH</p>
		<ul class="log" aria-live="polite">
			{#each log as entry (entry)}
				<li>{entry}</li>
			{/each}
			{#if log.length === 0}<li class="muted">Awaiting first roll…</li>{/if}
		</ul>
	</div>

	<footer class="deck-foot">
		<Button variant="ghost" size="sm" onclick={onNewGame} aria-label="New Game">NEW GAME</Button>
		<span class="micro">HOTSEAT · 28 SECTORS</span>
	</footer>
</Card>

<style>
	:global(.command-deck) {
		width: 100%;
		height: 100%;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: clamp(8px, 1.4vw, 16px);
		overflow: auto;
		background: var(--card);
	}
	.micro {
		font-family: "Spline Sans Mono", monospace;
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
	.deck-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
	.commander { font-size: clamp(16px, 2vw, 22px); font-weight: 700; margin: 2px 0 0; line-height: 1.1; }
	.standings { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
	.standings li {
		display: flex; align-items: center; gap: 8px;
		padding: 4px 6px; border: 1px solid var(--border); border-left: 3px solid var(--livery);
		border-radius: 6px; background: var(--muted);
	}
	.standings li.active { border-color: var(--livery); background: var(--surface-elevated); }
	.mini-token { width: 26px; height: 26px; flex: none; }
	.stand-name { font-weight: 600; font-size: 13px; }
	.stand-credits { margin-left: auto; font-family: "Spline Sans Mono", monospace; font-variant-numeric: tabular-nums; font-size: 13px; }
	:global(.stand-badge) { flex: none; }
	.dice-tray {
		display: flex; align-items: center; justify-content: center; gap: 14px;
		padding: 12px; border-radius: 10px;
		background: linear-gradient(180deg, #04070d, #0a101d);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7);
	}
	.dice-total {
		font-family: "Spline Sans Mono", monospace; font-size: 22px; font-weight: 700;
		color: var(--signal-ion); font-variant-numeric: tabular-nums;
	}
	.actions { display: flex; gap: 8px; flex-wrap: wrap; }
	:global(.cta) { flex: 1 1 120px; min-height: 48px; font-weight: 700; letter-spacing: 0.08em; }
	.hint { font-size: 12px; color: var(--signal-amber); margin: 0; }
	.log-wrap { flex: 1 1 auto; min-height: 40px; display: flex; flex-direction: column; gap: 4px; }
	.log { list-style: none; margin: 0; padding: 0; overflow: auto; font-size: 12px; color: var(--muted-foreground); display: grid; gap: 3px; }
	.log .muted { color: var(--micro-foreground); }
	.deck-foot { display: flex; justify-content: space-between; align-items: center; }
	.deck-foot :global(button) { min-height: 44px; min-width: 44px; }
	@media (max-width: 520px) {
		:global(.command-deck) { gap: 6px; padding: 8px; }
		.commander { font-size: 15px; }
		.stand-name, .stand-credits { font-size: 12px; }
		.mini-token { width: 22px; height: 22px; }
		.dice-tray { padding: 8px; gap: 10px; }
	}
</style>
