<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { FUEL_COST } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import { hullFor } from "../board/ship-data";
	import ShipToken from "../board/ShipToken.svelte";
	import Dice from "./Dice.svelte";

	export interface LogEntry {
		id: number;
		text: string;
		tone: "info" | "grant" | "warp" | "danger" | "escape";
	}

	interface Props {
		state: GameState;
		animating: boolean;
		rolling: boolean;
		rollId: number;
		log: LogEntry[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	}

	let { state, animating, rolling, rollId, log, onRoll, onEndTurn, onPayFuel, onNewGame }: Props = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
	const activeHull = $derived(active ? hullFor(active.index) : null);
	const trapped = $derived(active?.inBlackHole ?? false);
	const canPayFuel = $derived(trapped && state.phase === "awaiting-roll" && (active?.credits ?? 0) >= FUEL_COST);
</script>

<Card class="command-deck">
	<CardHeader class="deck-head">
		<CardTitle class="deck-title">COMMAND DECK</CardTitle>
		<span class="mono deck-phase">
			{state.phase === "awaiting-roll" ? "AWAITING ROLL" : "AWAITING END TURN"}
		</span>
	</CardHeader>
	<CardContent class="deck-body">
		{#if active && activeHull}
			<div class="active-row">
				<span class="active-token"><ShipToken playerIndex={active.index} space={active.position} active /></span>
				<div class="active-meta">
					<div class="callsign" style:color={activeHull.livery}>{activeHull.callsign}</div>
					<div class="mono subline">
						{activeHull.name} · SECTOR {String(active.position).padStart(2, "0")}
						{#if trapped}<span class="trapped"> · EVENT HORIZON (TURN {active.blackHoleTurns + 1})</span>{/if}
					</div>
				</div>
				<div class="mono credits">{active.credits.toLocaleString()} CR</div>
			</div>
		{/if}

		<div class="standings">
			{#each state.players as player (player.index)}
				{@const hull = hullFor(player.index)}
				<div class="standing" class:active-standing={player.index === state.currentPlayerIndex}>
					<ShipToken playerIndex={player.index} space={player.position} />
					<span class="mono standing-name">{hull.callsign}</span>
					<span class="mono standing-credits">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}<span class="mono standing-flag">BH</span>{/if}
				</div>
			{/each}
		</div>

		<Dice faces={state.lastRoll ?? [1, 1]} {rolling} {rollId} />

		<div class="actions">
			{#if state.phase === "awaiting-roll"}
				<Button data-testid="roll-dice" size="lg" class="cta min-h-11 flex-1" disabled={animating} onclick={onRoll}>
					{trapped ? "ROLL FOR ESCAPE" : "ROLL DICE"}
				</Button>
				{#if trapped}
					<Button data-testid="pay-fuel" size="lg" variant="secondary" class="min-h-11" disabled={!canPayFuel || animating} onclick={onPayFuel}>
						PAY {FUEL_COST} CR FUEL
					</Button>
				{/if}
			{:else}
				<Button data-testid="end-turn" size="lg" variant="secondary" class="min-h-11 flex-1" disabled={animating} onclick={onEndTurn}>
					END TURN
				</Button>
			{/if}
		</div>

		<div class="log" aria-label="Mission dispatch log">
			<div class="log-head mono">MISSION DISPATCH</div>
			<ul>
				{#each log.slice(-8) as entry (entry.id)}
					<li class="log-{entry.tone}">{entry.text}</li>
				{/each}
				{#if log.length === 0}<li class="log-info">Awaiting first dispatch…</li>{/if}
			</ul>
		</div>

		<div class="utility-bar">
			<Button variant="ghost" size="sm" class="min-h-11" onclick={onNewGame}>New Game</Button>
		</div>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		min-height: 0;
		height: 100%;
		background: #0a101d;
		border-color: #2a3852;
	}
	:global(.deck-head) {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 8px 12px;
	}
	:global(.deck-title) {
		font-family: "Chakra Petch", sans-serif;
		font-size: clamp(12px, 3.8vw, 15px);
		letter-spacing: 0.1em;
		white-space: nowrap;
	}
	.deck-phase {
		font-size: 9px;
		letter-spacing: 0.1em;
		color: #4be1ff;
		white-space: nowrap;
	}
	:global(.deck-body) {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 8px;
		min-height: 0;
		overflow-y: auto;
		padding: 8px 12px 12px;
	}
	.active-row {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.active-token {
		width: 40px;
		height: 40px;
		flex: none;
	}
	.active-meta {
		min-width: 0;
		flex: 1;
	}
	.callsign {
		font-family: "Chakra Petch", sans-serif;
		font-weight: 700;
		font-size: clamp(13px, 4vw, 16px);
		line-height: 1.1;
		white-space: nowrap;
	}
	.subline {
		font-size: 11px;
		color: #9aa7c0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.trapped {
		color: #ff5c77;
	}
	.credits {
		font-size: clamp(13px, 3.6vw, 17px);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: #4fe3a5;
		white-space: nowrap;
	}
	.standings {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 4px;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 3px 6px;
		border: 1px solid #1b2537;
		border-radius: 6px;
		font-size: 10px;
	}
	.standing :global(.ship-token) {
		width: 22px;
		height: 22px;
		flex: none;
	}
	.active-standing {
		border-color: #4be1ff;
	}
	.standing-credits {
		margin-left: auto;
		color: #4fe3a5;
		font-variant-numeric: tabular-nums;
	}
	.standing-flag {
		color: #ff5c77;
		font-weight: 700;
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	.cta {
		background: #4be1ff;
		color: #03121a;
		font-family: "Chakra Petch", sans-serif;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.log {
		border: 1px solid #1b2537;
		border-radius: 6px;
		padding: 6px 8px;
		min-height: 0;
	}
	.log-head {
		font-size: 10px;
		letter-spacing: 0.14em;
		color: #8493ad;
		margin-bottom: 4px;
	}
	.log ul {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 12px;
	}
	.log-info {
		color: #e9eefb;
	}
	.log-grant {
		color: #4fe3a5;
	}
	.log-warp {
		color: #8f7bff;
	}
	.log-danger {
		color: #ff5c77;
	}
	.log-escape {
		color: #4be1ff;
	}
	.utility-bar {
		display: flex;
		justify-content: flex-end;
	}
	@media (max-width: 520px) {
		/* Narrow interior (mobile 5x11): keep actions reachable without scrolling. */
		.log {
			display: none;
		}
		.active-token {
			width: 32px;
			height: 32px;
		}
		.standing-name {
			display: none;
		}
		.deck-phase {
			display: none;
		}
		:global(.deck-title) {
			font-size: 13px;
		}
	}
</style>
