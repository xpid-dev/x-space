<script lang="ts">
	import Dices from '@lucide/svelte/icons/dices';
	import Flame from '@lucide/svelte/icons/flame';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { getSpace } from '$lib/engine/board';
	import { ESCAPE_THRUSTERS_CARD, FUEL_COST, TURN_LIMIT_ROUNDS } from '$lib/engine/game';
	import type { PlayerColor } from '$lib/engine/types';
	import {
		endTurnAction,
		gameState,
		payFuel,
		rollDice,
		useThrustersAction,
	} from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';
	import ActivityLog from './ActivityLog.svelte';
	import ShipGlyph from './ShipGlyph.svelte';

	const state = $derived(gameState());
	const active = $derived(state.players[state.currentPlayerIndex]);
	const activeSpace = $derived(getSpace(active.position));
	const gameOver = $derived(state.winner !== null);
	const liquidating = $derived(state.pending?.kind === 'liquidation');
	const canPayFuel = $derived(active.inBlackHole && state.phase === 'roll' && !liquidating);

	const TOKEN_DOT: Record<PlayerColor, string> = {
		cyan: 'bg-cyan-400',
		amber: 'bg-amber-400',
		fuchsia: 'bg-fuchsia-400',
		emerald: 'bg-emerald-400',
	};
	const hasThrusters = $derived(active.cards.includes(ESCAPE_THRUSTERS_CARD));
</script>

<Card
	class="w-full max-w-md shadow-lg shadow-black/30"
	data-testid="hud"
	data-active-player={active.id}
	data-phase={state.phase}
	data-dice={state.dice ? `${state.dice.die1}-${state.dice.die2}` : ''}
	data-winner={state.winner ?? ''}
>
	<CardContent class="flex flex-col gap-3 p-3 sm:p-4">
		<!-- Active player + status -->
		<div class="flex items-center justify-between gap-2">
			<div class="flex min-w-0 items-center gap-2">
				<span class={cn('size-3 shrink-0 rounded-full', TOKEN_DOT[active.color])}></span>
				<ShipGlyph icon={active.icon} class="size-3.5 shrink-0 text-foreground/70" />
				<span class="truncate text-sm font-semibold tracking-tight">{active.name}</span>
				{#if active.inBlackHole}
					<Badge variant="destructive" class="shrink-0">Event Horizon</Badge>
				{/if}
				{#if active.cards.length > 0}
					<Badge class="shrink-0" data-testid="held-cards-badge">
						{active.cards.length} card{active.cards.length === 1 ? '' : 's'}
					</Badge>
				{/if}
			</div>
			<span class="shrink-0 text-sm font-semibold text-primary tabular-nums" data-testid="active-credits">
				{active.credits}¢
			</span>
		</div>

		<p class="text-xs text-muted-foreground" data-testid="hud-status">
			{#if active.inBlackHole}
				Trapped at {activeSpace.name} — roll doubles to escape, pay {FUEL_COST}¢ fuel, or fire
				Escape Thrusters ({active.blackHoleTurns}/3 attempts used).
			{:else}
				Ship at <span class="font-medium text-foreground/90">{activeSpace.name}</span> · Turn
				{state.turnNumber}{state.speed.turnLimit ? `/${TURN_LIMIT_ROUNDS}` : ''}
			{/if}
		</p>

		<!-- Dice result -->
		<div class="flex items-center justify-center gap-3" data-testid="dice-display">
			<span
				class={cn(
					'flex size-11 items-center justify-center rounded-lg border bg-background text-xl font-bold tabular-nums',
					state.dice ? 'border-ring/60 text-foreground' : 'border-border text-muted-foreground'
				)}
			>
				{state.dice?.die1 ?? '–'}
			</span>
			<span
				class={cn(
					'flex size-11 items-center justify-center rounded-lg border bg-background text-xl font-bold tabular-nums',
					state.dice ? 'border-ring/60 text-foreground' : 'border-border text-muted-foreground'
				)}
			>
				{state.dice?.die2 ?? '–'}
			</span>
			{#if state.dice}
				<div class="flex flex-col gap-1">
					<span class="text-xs text-muted-foreground tabular-nums">Total {state.dice.total}</span>
					{#if state.dice.isDoubles}
						<Badge class="w-fit">Doubles!</Badge>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Controls -->
		<div class="flex flex-wrap items-center justify-center gap-2">
			{#if !gameOver && !liquidating}
				{#if state.phase === 'roll'}
					<Button onclick={rollDice} data-testid="roll-button">
						<Dices class="size-4" />
						Roll Dice
					</Button>
					{#if canPayFuel}
						<Button variant="outline" onclick={payFuel} data-testid="pay-fuel-button">
							Pay Fuel ({FUEL_COST}¢)
						</Button>
					{/if}
					{#if canPayFuel && hasThrusters}
						<Button variant="outline" onclick={useThrustersAction} data-testid="use-thrusters-button">
							<Flame class="size-4" />
							Escape Thrusters (free)
						</Button>
					{/if}
				{:else}
					<Button onclick={endTurnAction} data-testid="end-turn-button">End Turn</Button>
				{/if}
			{/if}
		</div>

		<!-- Player roster -->
		<ul class="grid grid-cols-2 gap-1.5" data-testid="player-roster">
			{#each state.players as player (player.id)}
				<li
					class={cn(
						'flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]',
						player.id === active.id && !player.bankrupt
							? 'border-ring/60 bg-accent/60 text-foreground'
							: 'border-border/60 bg-background/40 text-muted-foreground',
						player.bankrupt && 'opacity-40'
					)}
					data-roster-player={player.id}
					data-bankrupt={player.bankrupt ? 'true' : 'false'}
				>
					<span class={cn('size-2 shrink-0 rounded-full', TOKEN_DOT[player.color])}></span>
					<ShipGlyph icon={player.icon} class="size-3 shrink-0 opacity-70" />
					<span class="truncate font-medium">{player.name}</span>
					<span class="ml-auto tabular-nums">
						{#if player.bankrupt}
							<span class="text-destructive">Bankrupt</span>
						{:else}
							{player.credits}¢
						{/if}
					</span>
					{#if player.inBlackHole}
						<span class="text-destructive" title="Trapped in the Black Hole">◉</span>
					{/if}
				</li>
			{/each}
		</ul>

		<!-- Scrollable turn activity log -->
		<ActivityLog />
	</CardContent>
</Card>