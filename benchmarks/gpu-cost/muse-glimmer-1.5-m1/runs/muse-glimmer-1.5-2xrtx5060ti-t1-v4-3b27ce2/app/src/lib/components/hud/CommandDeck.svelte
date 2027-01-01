<script lang="ts">
	import Dice from "$lib/components/board/Dice.svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import type { GameState } from "$lib/engine/types";

	interface Props {
		game: GameState;
		dice: readonly [number, number] | null;
		diceRolling: boolean;
		busy: boolean;
		log: readonly string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	}

	let { game, dice, diceRolling, busy, log, onRoll, onEndTurn, onPayEscape, onNewGame }: Props = $props();

	const activePlayer = $derived(game.players[game.currentPlayerIndex]);
	const canRoll = $derived(!busy && !game.hasRolled);
	const canEndTurn = $derived(!busy && game.hasRolled);
	const canPayEscape = $derived(!busy && !game.hasRolled && activePlayer?.inBlackHole === true);
	const diceTotal = $derived(dice ? dice[0] + dice[1] : null);
</script>

<Card class="flex h-full min-h-0 flex-col overflow-hidden border-border-strong bg-card p-2 sm:p-3">
	<header class="flex shrink-0 items-center justify-between gap-2 border-b border-border pb-2">
		<div class="flex min-w-0 items-center gap-2">
			{#if activePlayer}
				<ShipToken hull={activePlayer.hull} livery={activePlayer.livery} label={activePlayer.callsign} active size={28} />
			{/if}
			<div class="min-w-0">
				<p class="font-mono text-[9px] uppercase tracking-[0.18em] text-micro-foreground">Command Deck</p>
				<p class="truncate font-display text-sm font-bold tracking-wide sm:text-base">
					{activePlayer?.callsign ?? "—"}
					{#if activePlayer?.inBlackHole}<Badge variant="destructive" class="ml-1 align-middle">Event Horizon</Badge>{/if}
				</p>
			</div>
		</div>
		<div class="shrink-0 text-right">
			<p class="font-mono text-[9px] uppercase tracking-[0.18em] text-micro-foreground">Credits</p>
			<p class="font-mono text-sm font-semibold tabular-nums text-signal-mint sm:text-base">
				{activePlayer?.credits.toLocaleString() ?? 0} CR
			</p>
		</div>
	</header>

	<div class="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border py-2" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<div
				class="flex min-w-0 items-center gap-1.5 rounded border px-1.5 py-1 {player.id === activePlayer?.id
					? 'border-primary bg-primary/10'
					: 'border-border bg-muted/40'}"
			>
				<ShipToken hull={player.hull} livery={player.livery} label={player.callsign} active={player.id === activePlayer?.id} size={20} />
				<span class="max-w-[70px] truncate font-mono text-[9px] tabular-nums sm:text-[10px]">{player.callsign}</span>
				<span class="font-mono text-[10px] tabular-nums text-muted-foreground">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}<span class="font-mono text-[9px] uppercase text-destructive">BH</span>{/if}
			</div>
		{/each}
	</div>

	<div class="dice-tray flex shrink-0 flex-col items-center gap-1 py-2">
		<div class="flex items-center gap-3 sm:gap-4" aria-live="polite">
			<Dice value={dice?.[0] ?? 1} rolling={diceRolling} size={48} />
			<Dice value={dice?.[1] ?? 1} rolling={diceRolling} size={48} />
			{#if diceTotal !== null}
				<p class="font-mono text-2xl font-bold tabular-nums text-signal-ion">= {diceTotal}</p>
			{/if}
		</div>
		<p class="font-mono text-[9px] uppercase tracking-[0.18em] text-micro-foreground">
			{diceRolling ? "Tumbling…" : dice ? "Dice locked" : "Dice tray ready"}
		</p>
	</div>

	<div class="flex shrink-0 flex-wrap gap-2">
		{#if canPayEscape}
			<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="pay-escape" onclick={onPayEscape}>
				Pay 50 CR Thruster Fuel
			</Button>
		{/if}
		{#if !game.hasRolled}
			<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="roll-dice" disabled={!canRoll} onclick={onRoll}>
				Roll Dice
			</Button>
		{:else}
			<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="end-turn" disabled={!canEndTurn} onclick={onEndTurn}>
				End Turn
			</Button>
		{/if}
		<Button variant="outline" class="min-h-11 font-display font-semibold tracking-widest" data-testid="new-game" onclick={onNewGame}>
			New Game
		</Button>
	</div>

	<div class="mt-2 flex min-h-0 flex-1 flex-col">
		<p class="mb-1 shrink-0 font-mono text-[9px] uppercase tracking-[0.18em] text-micro-foreground">Mission Dispatch Log</p>
		<ul class="min-h-0 flex-1 overflow-y-auto pr-1 font-mono text-[11px] leading-relaxed text-muted-foreground" aria-label="Mission dispatch log">
			{#each [...log].reverse() as entry, i (i)}
				<li class="border-b border-border/50 py-1">{entry}</li>
			{/each}
		</ul>
	</div>
</Card>

<style>
	.dice-tray {
		background: linear-gradient(180deg, #060a13 0%, #0a101d 100%);
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: inset 0 3px 10px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(233, 238, 251, 0.06);
	}
</style>
