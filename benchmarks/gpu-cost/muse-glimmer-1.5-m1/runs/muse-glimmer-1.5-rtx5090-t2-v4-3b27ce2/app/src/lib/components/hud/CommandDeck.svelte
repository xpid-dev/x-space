<script lang="ts">
	import DiceCube from '$lib/components/board/DiceCube.svelte';
	import { BLACK_HOLE_ESCAPE_COST } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';

	let {
		game,
		dice,
		rolling,
		animating,
		grantNotice,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		dice: [number, number] | null;
		rolling: boolean;
		animating: boolean;
		grantNotice: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canPay = $derived(
		!!active && active.inBlackHole && !game.hasRolled && active.credits >= BLACK_HOLE_ESCAPE_COST,
	);
</script>

<Card class="flex h-full min-h-0 flex-col overflow-hidden border-border-strong bg-card/95">
	<CardHeader class="shrink-0 px-3 pb-1 pt-2">
		<div class="flex items-center justify-between gap-2">
			<CardTitle class="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
				Command Deck
			</CardTitle>
			{#if active}
				<Badge variant="outline" style="border-color:{active.color}; color:{active.color}">{active.callsign}</Badge>
			{/if}
		</div>
		{#if active}
			<p class="font-mono text-lg leading-tight tabular-nums" aria-live="polite">
				{active.credits.toLocaleString()} CR
				<span class="text-xs text-muted-foreground"> · SPACE {String(active.position).padStart(2, '0')}</span>
			</p>
		{/if}
	</CardHeader>
	<CardContent class="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto px-3 pb-3">
		{#if grantNotice}
			<Badge class="bg-transparent text-signal-mint" style="color:#4fe3a5; border-color:#4fe3a5">
				+200 CR MISSION GRANT
			</Badge>
		{/if}
		{#if active?.inBlackHole}
			<p class="text-center text-xs font-semibold uppercase tracking-wider text-destructive">
				Trapped in Black Hole · turn {active.blackHoleTurns}
			</p>
		{/if}
		<div class="flex items-center justify-center gap-4 rounded-lg border border-border bg-background/70 px-4 py-2.5">
			<DiceCube value={dice?.[0] ?? 1} {rolling} />
			<DiceCube value={dice?.[1] ?? 2} {rolling} />
			{#if dice && !rolling}
				<Badge variant="secondary" class="font-mono tabular-nums">= {dice[0] + dice[1]}</Badge>
			{/if}
		</div>
		<div class="flex w-full flex-col gap-2">
			<Button size="lg" class="min-h-11 w-full text-base" disabled={animating || game.hasRolled || !active} onclick={onRoll}>
				Roll Dice
			</Button>
			{#if canPay}
				<Button size="lg" variant="secondary" class="min-h-11 w-full" disabled={animating} onclick={onPayEscape}>
					Pay {BLACK_HOLE_ESCAPE_COST} CR to Escape
				</Button>
			{/if}
			<Button size="lg" variant="outline" class="min-h-11 w-full" disabled={animating} onclick={onEndTurn}>
				End Turn
			</Button>
			<Button variant="ghost" class="min-h-11 w-full" onclick={onNewGame}>New Game</Button>
		</div>
		<ul class="w-full space-y-1 text-xs">
			{#each game.players as player (player.id)}
				<li
					class="flex items-center justify-between rounded px-2 py-1 font-mono tabular-nums {player.id ===
					game.currentPlayerIndex
						? 'bg-accent'
						: ''}"
				>
					<span class="flex items-center gap-1.5">
						<span class="inline-block h-2 w-2 rounded-full" style="background:{player.color}"></span>
						{player.callsign}{player.inBlackHole ? ' · TRAPPED' : ''}
					</span>
					<span class="text-muted-foreground">{player.credits.toLocaleString()} CR · {String(player.position).padStart(2, '0')}</span>
				</li>
			{/each}
		</ul>
	</CardContent>
</Card>
