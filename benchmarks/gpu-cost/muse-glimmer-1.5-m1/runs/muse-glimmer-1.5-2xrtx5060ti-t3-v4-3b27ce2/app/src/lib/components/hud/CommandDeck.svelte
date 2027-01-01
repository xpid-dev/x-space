<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import { BLACK_HOLE_FUEL_COST } from "$lib/engine/game.js";
	import type { GameState, Player } from "$lib/engine/types.js";
	import Dice from "../board/Dice.svelte";
	import ShipToken from "../board/ShipToken.svelte";

	interface Props {
		state: GameState;
		log: string[];
		rolled: boolean;
		animating: boolean;
		diceValues: readonly [number, number] | null;
		diceAnimating: boolean;
		visualPositions: Record<number, number>;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	}
	let { state, log, rolled, animating, diceValues, diceAnimating, visualPositions, onRoll, onEndTurn, onPayEscape, onNewGame }: Props = $props();

	const active: Player | undefined = $derived(state.players[state.currentPlayerIndex]);
	const canPay = $derived(active?.inBlackHole === true && active.credits >= BLACK_HOLE_FUEL_COST);
</script>

<Card class="command-deck">
	<CardHeader class="deck-header">
		<div class="flex items-center justify-between gap-2">
			<CardTitle class="tracking-[0.18em] text-sm">COMMAND DECK</CardTitle>
			<Badge variant="outline" class="font-mono">ROUND {state.round}</Badge>
		</div>
		{#if active}
			<p class="font-mono text-xs text-muted-foreground">
				<span style="color: {active.color}">●</span> {active.name.toUpperCase()} · {active.hull.toUpperCase()} · SECTOR {String(active.position).padStart(2, "0")}
				{#if active.inBlackHole}<span class="text-destructive"> · EVENT HORIZON LOCK</span>{/if}
			</p>
		{/if}
	</CardHeader>
	<CardContent class="deck-body">
		<div class="standings">
			{#each state.players as player (player.id)}
				<div class="standing" data-active={player.id === state.players[state.currentPlayerIndex]?.id}>
					<div class="mini-token"><ShipToken {player} position={visualPositions[player.id] ?? player.position} active={player.id === state.players[state.currentPlayerIndex]?.id} /></div>
					<div class="standing-meta">
						<span class="standing-name">{player.name}</span>
						<span class="standing-credits">{player.credits.toLocaleString()} CR</span>
					</div>
					{#if player.inBlackHole}<Badge variant="destructive">BH</Badge>{/if}
				</div>
			{/each}
		</div>

		<div class="dice-tray" data-animating={diceAnimating}>
			{#if diceValues}
				<Dice value={diceValues[0]} animating={diceAnimating} />
				<Dice value={diceValues[1]} animating={diceAnimating} />
				<span class="dice-total" aria-live="polite">TOTAL {diceValues[0] + diceValues[1]}</span>
			{:else}
				<span class="tray-empty">DICE STANDBY</span>
			{/if}
		</div>

		<div class="actions">
			<Button class="primary-cta" disabled={rolled || animating} onclick={onRoll}>ROLL DICE</Button>
			<Button class="primary-cta" variant="secondary" disabled={!rolled || animating} onclick={onEndTurn}>END TURN</Button>
		</div>
		{#if active?.inBlackHole}
			<Button class="escape-cta" variant="outline" disabled={!canPay || rolled || animating} onclick={onPayEscape}>
				PAY {BLACK_HOLE_FUEL_COST} CR · THRUSTER ESCAPE
			</Button>
			<p class="hint">Roll doubles to escape free, or pay fuel before rolling.</p>
		{/if}
		<Button variant="ghost" class="new-game" onclick={onNewGame}>NEW GAME</Button>

		<div class="log" aria-label="Mission dispatch log">
			<h4>DISPATCH LOG</h4>
			<ul>
				{#each log as entry, i (i)}
					<li>{entry}</li>
				{:else}
					<li class="text-muted-foreground">Awaiting first roll…</li>
				{/each}
			</ul>
		</div>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
		background: linear-gradient(165deg, #10192b, #0a101d 60%);
	}
	:global(.deck-header) {
		padding: 10px 14px 6px;
	}
	:global(.deck-body) {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 4px 14px 12px;
		overflow: auto;
	}
	.standings {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 6px;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.5);
	}
	.standing[data-active="true"] {
		border-color: var(--signal-ion);
		box-shadow: 0 0 0 1px var(--signal-ion), 0 0 12px rgba(75, 225, 255, 0.25);
	}
	.mini-token {
		width: 26px;
		height: 26px;
		flex: none;
	}
	.standing-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.standing-name {
		font-size: 11px;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.standing-credits {
		font-family: "Spline Sans Mono", monospace;
		font-size: 11px;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
	}
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 18px;
		padding: 12px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: radial-gradient(ellipse at center, #05080f, #0a101d);
		box-shadow: inset 0 4px 14px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(233, 238, 251, 0.06);
		min-height: 84px;
	}
	.tray-empty {
		font-family: "Spline Sans Mono", monospace;
		font-size: 11px;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}
	.dice-total {
		font-family: "Spline Sans Mono", monospace;
		font-weight: 700;
		color: var(--signal-amber);
		font-variant-numeric: tabular-nums;
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	:global(.primary-cta) {
		flex: 1;
		min-height: 48px;
		font-size: 15px;
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	:global(.escape-cta) {
		min-height: 44px;
	}
	:global(.new-game) {
		min-height: 44px;
		align-self: flex-start;
	}
	.hint {
		font-family: "Spline Sans Mono", monospace;
		font-size: 11px;
		color: var(--muted-foreground);
	}
	.log {
		border-top: 1px solid var(--border);
		padding-top: 6px;
		min-height: 0;
	}
	.log h4 {
		font-family: "Spline Sans Mono", monospace;
		font-size: 10px;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
		margin-bottom: 4px;
	}
	.log ul {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 3px;
		max-height: 96px;
		overflow: auto;
	}
	.log li {
		font-family: "Spline Sans Mono", monospace;
		font-size: 11px;
		color: var(--muted-foreground);
	}
</style>
