<script lang="ts">
	import { BLACK_HOLE_ESCAPE_COST, type GameState } from '$lib/engine/types.js';
	import { Badge } from '$lib/components/ui/badge/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Card } from '$lib/components/ui/card/index.js';
	import Dice3D from './Dice3D.svelte';

	let {
		game,
		displayDice,
		rolling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		displayDice: [number, number] | null;
		rolling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
</script>

<Card class="flex h-full min-h-0 flex-col gap-2 overflow-hidden border-border-strong bg-[var(--card)] p-3 sm:gap-3 sm:p-4">
	<header class="flex items-start justify-between gap-2">
		<div class="min-w-0">
			<p class="font-mono text-[10px] tracking-[0.14em] text-[var(--micro-foreground)]">COMMAND DECK</p>
			<h2 class="truncate font-display text-base font-bold sm:text-xl" style="color: {active?.color};">
				{active?.name ?? '—'}
			</h2>
			<p class="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
				{active?.hull} · SECTOR {String(active?.position ?? 0).padStart(2, '0')}
			</p>
		</div>
		{#if active?.inBlackHole}
			<Badge variant="destructive">EVENT HORIZON</Badge>
		{:else}
			<Badge variant="outline" class="font-mono tabular-nums">{active?.credits.toLocaleString()} CR</Badge>
		{/if}
	</header>

	<ul class="grid shrink-0 grid-cols-2 gap-1 sm:grid-cols-4" aria-label="Fleet standings">
		{#each game.players as player, i (player.id)}
			<li
				class="rounded border px-1.5 py-1"
				style="border-color: {i === game.currentPlayerIndex ? player.color : 'var(--border)'}; background: color-mix(in srgb, {player.color} 10%, transparent);"
			>
				<p class="truncate text-[10px] font-semibold" style="color: {player.color};">{player.name}</p>
				<p class="font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
					{player.credits.toLocaleString()} CR · {String(player.position).padStart(2, '0')}
				</p>
				{#if player.inBlackHole}
					<p class="font-mono text-[9px] text-[var(--signal-crimson)]">TRAPPED ×{player.blackHoleTurns}</p>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="flex shrink-0 flex-col items-center gap-1 rounded-lg border border-border bg-black/30 px-2 py-2">
		<Dice3D values={displayDice} {rolling} />
		{#if active?.inBlackHole}
			<p class="text-center font-mono text-[10px] leading-tight text-[var(--signal-amber)]">
				ROLL DOUBLES OR BURN {BLACK_HOLE_ESCAPE_COST} CR THRUSTER FUEL
			</p>
		{/if}
	</div>

	<div class="flex shrink-0 flex-col gap-2">
		<Button class="min-h-11 w-full text-base font-bold tracking-wide sm:min-h-12" disabled={animating} onclick={onRoll}>
			ROLL DICE
		</Button>
		<div class="flex gap-2">
			<Button variant="secondary" class="min-h-11 flex-1" disabled={animating} onclick={onEndTurn}>END TURN</Button>
			{#if active?.inBlackHole && active.credits >= BLACK_HOLE_ESCAPE_COST}
				<Button variant="outline" class="min-h-11 flex-1" disabled={animating} onclick={onPayEscape}>
					PAY {BLACK_HOLE_ESCAPE_COST} CR ESCAPE
				</Button>
			{/if}
		</div>
		<Button variant="ghost" class="min-h-11 w-full text-[var(--muted-foreground)]" onclick={onNewGame}>NEW GAME</Button>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto rounded border border-border p-2">
		<p class="mb-1 font-mono text-[10px] tracking-[0.14em] text-[var(--micro-foreground)]">MISSION DISPATCH</p>
		<ul class="space-y-1">
			{#each log as entry, i (i)}
				<li class="font-mono text-[11px] leading-snug text-[var(--muted-foreground)]">{entry}</li>
			{:else}
				<li class="font-mono text-[11px] text-[var(--muted-foreground)]">Awaiting first launch order…</li>
			{/each}
		</ul>
	</div>
</Card>
