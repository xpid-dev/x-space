<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card } from "$lib/components/ui/card/index.js";
	import * as ScrollArea from "$lib/components/ui/scroll-area/index.js";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { HULL_COLORS, HULL_LABELS } from "$lib/components/board/hulls.js";
	import DiceTray from "./DiceTray.svelte";
	import type { GameState } from "$lib/engine/types.js";

	let {
		state,
		dice,
		rolling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onEscape,
		onNewGame,
	}: {
		state: GameState;
		dice: [number, number];
		rolling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
</script>

<Card class="command-deck" data-testid="command-deck">
	<header>
		<p class="micro font-mono">COMMAND DECK</p>
		{#if active}
			<h2>{HULL_LABELS[active.hull]} · {active.name}</h2>
			<p class="font-mono" data-testid="active-credits">{active.credits.toLocaleString()} CR</p>
			{#if active.inBlackHole}
				<Badge variant="destructive">BLACK HOLE · {active.blackHoleTurns}/3</Badge>
			{/if}
		{/if}
	</header>
	<div class="standings">
		{#each state.players as player (player.id)}
			<div class="standing" class:active-row={player.id === state.currentPlayerIndex}>
				<span class="token-mini"><ShipToken hull={player.hull} color={HULL_COLORS[player.hull]} playerId={player.id} position={player.position} bare /></span>
				<span>{HULL_LABELS[player.hull]}</span>
				<span class="font-mono">{player.credits.toLocaleString()} CR</span>
				<span class="font-mono micro">S{String(player.position).padStart(2, "0")}</span>
			</div>
		{/each}
	</div>
	<DiceTray values={dice} {rolling} total={rolling ? null : dice[0] + dice[1]} />
	<div class="actions">
		<Button size="lg" disabled={animating} onclick={onRoll} data-testid="roll-dice">ROLL DICE</Button>
		<Button size="lg" variant="outline" disabled={animating} onclick={onEndTurn} data-testid="end-turn">END TURN</Button>
		{#if active?.inBlackHole && active.credits >= 50}
			<Button size="lg" variant="secondary" disabled={animating} onclick={onEscape} data-testid="pay-escape">PAY 50 CR ESCAPE</Button>
		{/if}
	</div>
	<ScrollArea.Root class="log" type="auto">
		<ul class="font-mono" data-testid="dispatch-log">
			{#each log as entry, i (i)}
				<li>{entry}</li>
			{/each}
		</ul>
	</ScrollArea.Root>
	<Button variant="ghost" size="sm" class="new-game" onclick={onNewGame} data-testid="new-game">New Game</Button>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		min-width: 0;
		min-height: 0;
		overflow: auto;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
	}
	header h2 { font-size: 18px; font-weight: 700; }
	.micro { font-size: 10px; letter-spacing: 0.14em; color: var(--micro-foreground); }
	.standings { display: grid; gap: 4px; }
	.standing {
		display: grid;
		grid-template-columns: 22px 1fr auto auto;
		align-items: center;
		gap: 8px;
		padding: 3px 6px;
		border: 1px solid transparent;
		border-radius: 4px;
		font-size: 12px;
	}
	.standing.active-row { border-color: var(--signal-ion); background: rgba(75, 225, 255, 0.08); }
	.token-mini { display: block; width: 20px; height: 20px; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.actions :global(button) { min-height: 44px; }
	:global(.new-game) { min-height: 44px; }
	:global(.log) {
		flex: 1 1 auto;
		min-height: 40px;
		max-height: none;
		overflow: hidden;
		border-top: 1px solid var(--border);
		padding-top: 6px;
	}
	@media (max-width: 560px) {
		:global(.log) { flex: none; max-height: 56px; }
		:global(.command-deck) { gap: 6px; padding: 10px; }
	}
	:global(.log ul) { display: grid; gap: 3px; font-size: 11px; color: var(--muted-foreground); }
</style>
