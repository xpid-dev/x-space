<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import Dice from "$lib/components/board/Dice.svelte";
	import ShipArt from "$lib/components/board/ShipArt.svelte";
	import type { GameState } from "$lib/engine/types";

	let {
		game,
		animating,
		diceValues,
		diceRolling,
		diceSpin,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: {
		game: GameState;
		animating: boolean;
		diceValues: readonly [number, number];
		diceRolling: boolean;
		diceSpin: number;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canRoll = $derived(!animating && game.phase === "awaiting-roll");
	const canEnd = $derived(!animating && game.phase === "awaiting-end-turn");
	const trapped = $derived(active?.inBlackHole ?? false);
	const visibleLog = $derived(game.log.slice(-6));
</script>

<Card class="command-deck" aria-label="Command Deck">
	<CardHeader class="command-deck__header">
		<CardTitle class="font-display text-sm tracking-[0.18em]">COMMAND DECK</CardTitle>
		{#if active}
			<Badge variant="outline" class="font-mono" style="border-color: {active.livery}; color: {active.livery}">
				{active.name}
			</Badge>
		{/if}
	</CardHeader>
	<CardContent class="command-deck__body">
		{#if active}
			<div class="command-deck__status" aria-live="polite">
				<ShipArt hull={active.hull} color={active.livery} size={36} />
				<div>
					<p class="command-deck__name" style="color: {active.livery}">{active.name}</p>
					<p class="command-deck__meta font-mono">
						SECTOR {String(active.position).padStart(2, "0")} · {active.credits.toLocaleString()} CR
					</p>
				</div>
				{#if trapped}
					<Badge variant="destructive" class="font-mono">EVENT HORIZON</Badge>
				{/if}
			</div>
		{/if}

		<div class="command-deck__standings" aria-label="Fleet standings">
			{#each game.players as player (player.id)}
				<div class="standing {player.id === game.currentPlayerIndex ? 'standing--active' : ''}">
					<ShipArt hull={player.hull} color={player.livery} size={22} />
					<span class="standing__name">{player.name}</span>
					<span class="standing__credits font-mono">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}
						<span class="standing__trap" title="Trapped in the Black Hole">TRAP</span>
					{/if}
				</div>
			{/each}
		</div>

		<div class="command-deck__tray" aria-label="Dice tray">
			<Dice value={diceValues[0]} rolling={diceRolling} spin={diceSpin} />
			<Dice value={diceValues[1]} rolling={diceRolling} spin={diceSpin + 1} />
			<div class="command-deck__total font-mono" aria-live="polite">
				{#if diceValues[0] + diceValues[1] > 0 && (diceRolling || game.phase === "awaiting-end-turn")}
					{diceValues[0]} + {diceValues[1]} = {diceValues[0] + diceValues[1]}
				{:else}
					-- + -- = --
				{/if}
			</div>
		</div>

		<div class="command-deck__actions">
			{#if trapped && canRoll}
				<Button class="min-h-11 flex-1" onclick={onPayFuel} disabled={animating}>
					BURN 50 CR FUEL
				</Button>
			{/if}
			<Button class="min-h-11 flex-1" onclick={onRoll} disabled={!canRoll} data-testid="roll-dice">
				ROLL DICE
			</Button>
			<Button class="min-h-11 flex-1" variant="secondary" onclick={onEndTurn} disabled={!canEnd} data-testid="end-turn">
				END TURN
			</Button>
			<Button class="min-h-11 px-3" variant="ghost" onclick={onNewGame} aria-label="New game">NEW GAME</Button>
		</div>

		<ul class="command-deck__log font-mono" aria-live="polite" aria-label="Mission dispatch log">
			{#each visibleLog as entry, i (i)}
				<li class={i === visibleLog.length - 1 ? 'log--latest' : ''}>{entry}</li>
			{/each}
		</ul>
	</CardContent>
</Card>

<style>
	:global(.command-deck ) {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		min-height: 0;
		background: color-mix(in srgb, var(--card) 94%, transparent);
	}
	:global(.command-deck__header ) {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 10px 12px;
	}
	:global(.command-deck__body ) {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 0 12px 12px;
		min-height: 0;
		flex: 1;
	}
	.command-deck__status {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.command-deck__name {
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.command-deck__meta {
		font-size: 0.72rem;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.command-deck__standings {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 4px;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-radius: 6px;
		font-size: 0.68rem;
		min-width: 0;
	}
	.standing--active {
		border-color: var(--signal-ion);
	}
	.standing__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.standing__credits { margin-left: auto; color: var(--muted-foreground); font-size: 0.62rem; }
	.standing__trap { color: var(--signal-crimson); font-weight: 700; font-size: 0.58rem; }
	.command-deck__tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 12px;
		background: #05080f;
		border: 1px inset var(--border-strong);
		border-radius: 8px;
	}
	.command-deck__total {
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
		min-width: 92px;
		text-align: center;
	}
	.command-deck__actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.command-deck__log {
		overflow-y: auto;
		flex: 1;
		min-height: 44px;
		font-size: 0.66rem;
		line-height: 1.5;
		color: var(--muted-foreground);
		border-top: 1px solid var(--border);
		padding-top: 8px;
	}
	.log--latest { color: var(--foreground); }
	@media (max-width: 520px) {
		.command-deck__standings { grid-template-columns: 1fr; }
		.standing__name { overflow: visible; text-overflow: clip; white-space: normal; }
	}
</style>
