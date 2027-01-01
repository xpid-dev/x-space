<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import type { GameState } from "$lib/engine/types";
	import DiceTray from "../board/DiceTray.svelte";
	import { fleetFor } from "../board/fleet";
	import ShipToken from "../board/ShipToken.svelte";

	let {
		game,
		dice,
		rolling,
		busy,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		dice: readonly [number, number] | null;
		rolling: boolean;
		busy: boolean;
		log: readonly string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const activeSpec = $derived(active ? fleetFor(active.id) : null);
	const canPayEscape = $derived(
		active?.inBlackHole === true && active.credits >= 50,
	);
</script>

<Card class="command-deck flex h-full min-h-0 flex-col gap-3 p-4">
	<header class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<p class="micro-label">Active Commander</p>
			{#if active && activeSpec}
				<p class="text-lg font-bold leading-tight" style="color: {activeSpec.color}">
					{active.name}
				</p>
			{/if}
		</div>
		{#if active}
			<Badge variant="secondary" class="font-mono text-sm">
				{active.credits.toLocaleString()} CR
			</Badge>
		{/if}
	</header>

	<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<span
				class="flex min-h-[44px] items-center gap-1.5 rounded-md border px-2 {player.id === game.currentPlayerIndex
					? 'border-primary bg-primary/10'
					: 'border-border'}"
			>
				<span class="inline-grid h-7 w-7 place-items-center">
					<ShipToken playerId={player.id} position={player.position} active={player.id === game.currentPlayerIndex} />
				</span>
				<span class="font-mono text-xs">{player.name}</span>
				<span class="font-mono text-xs text-muted-foreground">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}
					<Badge variant="destructive" class="text-[10px]">BLACK HOLE</Badge>
				{/if}
			</span>
		{/each}
	</div>

	<DiceTray {dice} {rolling} />

	<div class="flex flex-wrap gap-2">
		<Button class="min-h-[44px] flex-1 px-6 text-base font-bold tracking-widest" disabled={busy || !active} onclick={onRoll}>
			{active?.inBlackHole ? "ROLL TO ESCAPE" : "ROLL DICE"}
		</Button>
		<Button class="min-h-[44px] flex-1 px-6" variant="secondary" disabled={busy} onclick={onEndTurn}>
			END TURN
		</Button>
	</div>
	{#if active?.inBlackHole}
		<Button class="min-h-[44px]" variant="outline" disabled={busy || !canPayEscape} onclick={onPayEscape}>
			BURN 50 CR THRUSTER FUEL — ESCAPE BLACK HOLE
		</Button>
	{/if}
	<Button class="min-h-[44px] self-start" variant="ghost" onclick={onNewGame}>
		New Game
	</Button>

	<ScrollArea class="min-h-0 flex-1" type="auto">
		<ul class="space-y-1 pr-3">
			{#each log as entry, i (i)}
				<li class="font-mono text-xs leading-relaxed text-muted-foreground">{entry}</li>
			{/each}
		</ul>
	</ScrollArea>
</Card>

<style>
	.micro-label {
		font-family: "Spline Sans Mono", monospace;
		font-size: 0.65rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #8493ad;
	}
</style>
