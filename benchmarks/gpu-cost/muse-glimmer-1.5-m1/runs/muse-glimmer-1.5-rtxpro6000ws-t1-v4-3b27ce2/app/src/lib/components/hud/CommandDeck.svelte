<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import type { GameState, Player } from "$lib/engine/types";
	import Dice from "./Dice.svelte";

	let {
		game,
		displayDice,
		tumbling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		displayDice: [number, number] | null;
		tumbling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active: Player | undefined = $derived(game.players[game.currentPlayerIndex]);
	const canRoll = $derived(!animating && !game.hasRolled);
	const canEndTurn = $derived(!animating && game.hasRolled);
	const canPay = $derived(
		!animating && active?.inBlackHole === true && !game.hasRolled && active.credits >= 50,
	);

	function formatCredits(value: number): string {
		return `${value.toLocaleString("en-US")} CR`;
	}
</script>

<Card class="flex h-full min-h-0 flex-col gap-2 bg-[linear-gradient(180deg,var(--surface-elevated),var(--card))] p-3 shadow-[inset_0_1px_0_rgba(233,238,251,0.08),0_4px_14px_rgba(0,0,0,0.55)]" style="border-color: var(--border-strong)">
	<header class="flex items-baseline justify-between gap-2">
		<h2 class="font-display text-sm font-bold tracking-[0.14em]">COMMAND DECK</h2>
		<span class="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
			TURN {game.currentPlayerIndex + 1}/{game.players.length}
		</span>
	</header>

	{#if active}
		<div class="flex items-center gap-2">
			<span class="h-3 w-3 rounded-sm" style="background: {active.color}"></span>
			<span class="font-display text-base font-semibold">{active.name.toUpperCase()}</span>
			<Badge variant="outline" class="font-mono text-[11px]">{formatCredits(active.credits)}</Badge>
			{#if active.inBlackHole}
				<Badge variant="destructive">EVENT HORIZON</Badge>
			{/if}
		</div>
	{/if}

	<ul class="standings flex flex-col gap-1" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<li
				class="flex items-center gap-2 rounded px-1 py-0.5 font-mono text-[11px]"
				class:active-row={player.id === active?.id}
				data-standings-player={player.id}
			>
				<span class="h-2.5 w-2.5 rounded-sm" style="background: {player.color}"></span>
				<span class="font-display font-semibold tracking-wide">{player.name}</span>
				<span class="ml-auto tabular-nums">{formatCredits(player.credits)}</span>
				<span class="text-muted-foreground">#{String(player.position).padStart(2, "0")}</span>
				{#if player.inBlackHole}
					<Badge variant="destructive" class="px-1 py-0 text-[9px]">TRAPPED</Badge>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="dice-row flex items-center justify-center gap-3 rounded-md border border-border bg-background/60 px-2 py-1">
		<Dice value={displayDice?.[0] ?? 1} {tumbling} label="First die" />
		<span class="font-mono text-sm font-bold tabular-nums">
			{displayDice ? displayDice[0] + displayDice[1] : "—"}
		</span>
		<Dice value={displayDice?.[1] ?? 1} {tumbling} label="Second die" />
	</div>

	<div class="flex flex-col gap-2">
		<Button type="button" class="min-h-11 w-full font-display font-bold tracking-[0.14em]" disabled={!canRoll} onclick={onRoll}>
			ROLL DICE
		</Button>
		{#if active?.inBlackHole}
			<Button
				type="button"
				variant="secondary"
				class="min-h-11 w-full font-display font-bold tracking-[0.14em]"
				disabled={!canPay}
				onclick={onPayEscape}
			>
				Pay 50 CR — Escape
			</Button>
		{/if}
		<Button
			type="button"
			variant="secondary"
			class="min-h-11 w-full font-display font-bold tracking-[0.14em]"
			disabled={!canEndTurn}
			onclick={onEndTurn}
		>
			END TURN
		</Button>
		<Button type="button" variant="outline" class="min-h-11 w-full text-xs" onclick={onNewGame}>
			New Game
		</Button>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto rounded border border-border p-2" role="log" aria-label="Mission dispatch log">
		<h3 class="mb-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground">DISPATCH LOG</h3>
		{#if log.length === 0}
			<p class="font-mono text-[11px] text-muted-foreground">Awaiting first roll…</p>
		{:else}
			<ul class="flex flex-col gap-1">
				{#each log as entry, i (i)}
					<li class="font-mono text-[11px] leading-snug">{entry}</li>
				{/each}
			</ul>
		{/if}
	</div>
</Card>

<style>
	.active-row {
		background: var(--accent);
		outline: 1px solid var(--border-strong);
	}
</style>
