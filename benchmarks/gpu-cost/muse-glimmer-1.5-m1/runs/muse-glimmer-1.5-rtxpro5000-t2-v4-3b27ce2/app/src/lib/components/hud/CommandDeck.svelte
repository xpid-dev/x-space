<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import type { GameState } from "$lib/engine/types";
	import Dice from "./Dice.svelte";
	import ShipToken from "../board/ShipToken.svelte";

	let {
		game,
		diceValues,
		rolling,
		animating,
		reducedMotion,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		diceValues: [number, number];
		rolling: boolean;
		animating: boolean;
		reducedMotion: boolean;
		log: { id: number; text: string }[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const activeTrapped = $derived(active?.inBlackHole ?? false);
</script>

<Card class="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-3">
	<header class="flex items-center justify-between gap-2">
		<div>
			<p class="micro-label">Active Commander</p>
			<h2 class="font-display text-lg font-bold leading-tight" style="color: {active?.color ?? 'var(--signal-ion)'}">
				{active?.name ?? "—"}
			</h2>
		</div>
		<div class="text-right">
			<p class="micro-label">Credits</p>
			<p class="font-mono text-lg font-bold tabular-nums">{active?.credits.toLocaleString() ?? 0} CR</p>
		</div>
	</header>

	<ul class="standings flex flex-wrap gap-1.5" aria-label="Fleet standings">
		{#each game.players as player, i (player.id)}
			<li
				class="standing"
				data-player-id={player.id}
				data-player-position={player.position}
				class:is-active={i === game.currentPlayerIndex}
			>
				<ShipToken {player} space={player.position} compact />
				<span class="font-display text-xs font-semibold">{player.name}</span>
				<span class="font-mono text-xs tabular-nums">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}
					<Badge variant="destructive" class="text-[10px]">BLACK HOLE</Badge>
				{/if}
			</li>
		{/each}
	</ul>

	<Dice values={diceValues} {rolling} {reducedMotion} />

	<div class="flex flex-wrap gap-2">
		<Button class="min-h-11 flex-1 px-4 text-base font-bold tracking-wide" disabled={animating} onclick={onRoll}>
			ROLL DICE
		</Button>
		<Button variant="outline" class="min-h-11 flex-1 px-4" disabled={animating} onclick={onEndTurn}>
			END TURN
		</Button>
	</div>
	{#if activeTrapped}
		<Button variant="secondary" class="min-h-11 w-full" disabled={animating} onclick={onPayEscape}>
			PAY 50 CR — THRUSTER ESCAPE
		</Button>
	{/if}
	<Button variant="ghost" class="min-h-11 w-full" disabled={animating} onclick={onNewGame}>
		New Game
	</Button>

	<div class="log-wrap min-h-0 flex-1">
		<p class="micro-label">Mission Dispatch Log</p>
		<ul class="log" aria-live="polite">
			{#each log as entry (entry.id)}
				<li>{entry.text}</li>
			{/each}
		</ul>
	</div>
</Card>

<style>
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
	.standing {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 7px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--muted);
	}
	.standing.is-active {
		border-color: var(--signal-ion);
		box-shadow: 0 0 0 1px var(--signal-ion), 0 0 12px rgba(75, 225, 255, 0.35);
	}
	.log-wrap { min-height: 56px; }
	.log {
		margin-top: 4px;
		max-height: 140px;
		overflow-y: auto;
		font-family: var(--font-mono);
		font-size: 11px;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
</style>
