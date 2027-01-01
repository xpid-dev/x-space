<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import type { GameState, Player } from "$lib/engine/types.js";
	import Dice from "./Dice.svelte";

	interface Props {
		game: GameState;
		busy: boolean;
		rolling: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	}

	let { game, busy, rolling, log, onRoll, onEndTurn, onPayEscape, onNewGame }: Props = $props();
	const active: Player | undefined = $derived(game.players[game.currentPlayerIndex]);
</script>

<Card class="flex h-full w-full flex-col overflow-hidden border-border-strong bg-card">
	<CardHeader class="pb-1">
		<CardTitle class="flex items-center justify-between font-display text-base tracking-wide">
			<span>COMMAND DECK</span>
			<Badge variant="outline" class="font-mono">ROUND {game.round}</Badge>
		</CardTitle>
	</CardHeader>
	<CardContent class="flex h-full min-h-0 flex-col gap-2">
		{#if active}
			<div class="active-row" style="--livery: {active.livery}">
				<span class="dot" aria-hidden="true"></span>
				<span class="min-w-0 truncate font-display font-bold">{active.name}</span>
				<Badge variant="secondary">{active.hull}</Badge>
				<span class="ml-auto shrink-0 whitespace-nowrap font-mono text-sm" data-active-credits>{active.credits.toLocaleString()} CR</span>
			</div>
		{/if}
		<ul class="standings">
			{#each game.players as player (player.id)}
				<li data-standing-id={player.id} data-player-position={player.position} class:active={player.id === active?.id}>
					<span class="font-mono text-xs font-bold" style="color: {player.livery}">{player.hull.slice(0, 4).toUpperCase()}</span>
					<span class="font-mono text-xs">{player.credits.toLocaleString()} CR</span>
					<span class="font-mono text-xs text-muted-foreground">S{String(player.position).padStart(2, "0")}</span>
					{#if player.inBlackHole}
						<Badge variant="destructive" class="font-mono text-[10px]">EVENT HORIZON</Badge>
					{/if}
				</li>
			{/each}
		</ul>
		<Dice dice={game.lastRoll?.dice ?? null} rolling={rolling} />
		<div class="flex flex-wrap gap-2">
			{#if active?.inBlackHole && !game.hasRolled}
				<Button type="button" variant="outline" class="min-h-11 flex-1" disabled={busy} onclick={onPayEscape}>
					PAY 50 CR THRUSTER FUEL
				</Button>
			{/if}
			<Button type="button" class="min-h-11 flex-1" disabled={busy || game.hasRolled} onclick={onRoll} data-action="roll">
				{game.hasRolled ? "DICE LOCKED" : "ROLL DICE"}
			</Button>
			<Button type="button" variant="secondary" class="min-h-11 flex-1" disabled={busy} onclick={onEndTurn} data-action="end-turn">
				END TURN
			</Button>
			<Button type="button" variant="ghost" class="min-h-11" onclick={onNewGame}>NEW GAME</Button>
		</div>
		<div class="log-wrap">
			<p class="log-label">MISSION DISPATCH</p>
			<ul class="log" aria-live="polite">
				{#each log as entry, i (i)}
					<li>{entry}</li>
				{/each}
			</ul>
		</div>
	</CardContent>
</Card>

<style>
	.active-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		min-width: 0;
		gap: 8px;
		padding: 6px 8px;
		border-left: 3px solid var(--livery);
		background: var(--surface-elevated);
		border-radius: 4px;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--livery);
		box-shadow: 0 0 8px var(--livery);
	}
	.standings {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.standings li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 3px 6px;
		border-radius: 4px;
	}
	.standings li.active {
		background: var(--accent);
	}
	.log-wrap {
		min-height: 0;
		flex: 1;
		display: flex;
		flex-direction: column;
	}
	.log-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.log {
		overflow-y: auto;
		font-family: var(--font-mono);
		font-size: 11px;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
</style>
