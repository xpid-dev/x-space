<script lang="ts">
	import { PLAYER_LIVERIES } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import DiceTray from "./DiceTray.svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";

	let {
		state,
		rolling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		state: GameState;
		rolling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const current = $derived(state.players[state.currentPlayerIndex]);
	const currentLivery = $derived(current ? PLAYER_LIVERIES[current.livery] : undefined);
</script>

<Card class="flex h-full min-h-0 flex-col gap-2 overflow-auto rounded-lg border-border-strong bg-card/95 p-3 shadow-[0_8px_24px_rgba(0,0,0,0.55)] sm:p-4">
	<header class="flex shrink-0 items-center justify-between gap-2">
		<div class="min-w-0">
			<p class="font-mono text-[10px] uppercase tracking-[0.14em] text-micro-foreground">Command Deck · Round {state.round}</p>
			<p class="font-display text-base font-bold leading-tight sm:text-lg">
				{#if current && currentLivery}<span style="color: {currentLivery.color}">{currentLivery.name}</span> · {current.name}{/if}
			</p>
		</div>
		<Badge variant="outline" class="shrink-0 font-mono tabular-nums">{current?.credits.toLocaleString()} CR</Badge>
	</header>

	{#if current?.inBlackHole}
		<p class="shrink-0 rounded border border-destructive/50 bg-destructive/10 px-2 py-1.5 text-xs text-foreground" role="status">
			Event Horizon lock — roll doubles or burn 50 CR thruster fuel. Failures: {current.blackHoleTurns}/3
		</p>
	{/if}

	<div class="flex shrink-0 flex-wrap gap-1.5" role="group" aria-label="Fleet standings">
		{#each state.players as player (player.id)}
			<span class="flex min-w-0 items-center gap-1.5 rounded border px-1.5 py-1 {player.id === current?.id ? 'border-[var(--signal-ion)]' : 'border-border'}">
				<span class="h-5 w-5 shrink-0"><ShipToken {player} /></span>
				<span class="font-mono text-[11px] tabular-nums">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}<Badge variant="destructive" class="px-1 py-0 text-[9px]">BH</Badge>{/if}
			</span>
		{/each}
	</div>

	<p class="shrink-0 font-mono text-[11px] uppercase tracking-[0.12em] text-micro-foreground">
		Sector {String(current?.position ?? 0).padStart(2, "0")} · {current?.hasRolled ? "End turn when ready" : current?.inBlackHole ? "Trapped — doubles or 50 CR" : "Awaiting roll"}
	</p>
	<div class="shrink-0"><DiceTray dice={state.dice} {rolling} /></div>

	<div class="flex shrink-0 flex-wrap gap-2">
		<Button type="button" class="min-h-11 flex-1 px-4 font-display font-bold tracking-wide sm:min-h-12" disabled={animating || !current || current.hasRolled} onclick={onRoll} data-testid="roll-dice">
			ROLL DICE
		</Button>
		<Button type="button" variant="secondary" class="min-h-11 flex-1 px-4 font-display font-bold tracking-wide sm:min-h-12" disabled={animating || !current?.hasRolled} onclick={onEndTurn} data-testid="end-turn">
			END TURN
		</Button>
		{#if current?.inBlackHole && !current.hasRolled && current.credits >= 50}
			<Button type="button" variant="destructive" class="min-h-11 w-full font-display font-bold" disabled={animating} onclick={onPayEscape} data-testid="pay-escape">
				PAY 50 CR ESCAPE
			</Button>
		{/if}
	</div>

	<div class="min-h-0 flex-1 overflow-auto">
		<p class="font-mono text-[10px] uppercase tracking-[0.14em] text-micro-foreground">Mission Dispatch</p>
		<ul class="mt-1 space-y-1 text-xs leading-snug text-muted-foreground">
			{#each log as entry, entryIndex (entryIndex)}
				<li>{entry}</li>
			{/each}
			{#if log.length === 0}<li>Awaiting first launch order.</li>{/if}
		</ul>
	</div>

	<Button type="button" variant="ghost" class="min-h-11 shrink-0" onclick={onNewGame}>New Game</Button>
</Card>
