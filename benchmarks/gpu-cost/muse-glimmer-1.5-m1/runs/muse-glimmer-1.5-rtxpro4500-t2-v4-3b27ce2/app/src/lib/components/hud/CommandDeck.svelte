<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import type { GameState } from '$lib/engine/types';
	import DiceCube from '../board/DiceCube.svelte';

	interface Props {
		state: GameState;
		dice: readonly [number, number];
		rolling: boolean;
		busy: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	}
	const { state, dice, rolling, busy, log, onRoll, onEndTurn, onPayEscape, onNewGame }: Props = $props();
	const current = $derived(state.players[state.currentPlayerIndex]);
	const last = $derived(state.lastEvent);
	const canPay = $derived(!!current?.inBlackHole && current.credits >= 50);
</script>

<Card class="command-deck flex-1 min-h-0 overflow-hidden">
	<CardHeader class="py-2 px-3">
		<CardTitle class="flex flex-wrap items-baseline justify-between gap-1 text-xs tracking-[0.14em] uppercase">
			<span>Command Deck</span>
			{#if current}
				<Badge variant="secondary" style="color: {current.color}">{current.name}</Badge>
			{/if}
		</CardTitle>
	</CardHeader>
	<CardContent class="flex flex-col gap-2 px-3 pb-3 min-h-0 overflow-y-auto">
		<div class="deck__standings" aria-label="Fleet standings">
			{#each state.players as player (player.id)}
				<div class="deck__standing {player.id === current?.id ? 'deck__standing--active' : ''}" style="--livery: {player.color}">
					<span class="deck__dot" aria-hidden="true"></span>
					<span class="deck__name">{player.name}</span>
					<span class="deck__credits">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}<Badge variant="destructive">TRAPPED</Badge>{/if}
				</div>
			{/each}
		</div>

		<div class="deck__tray" aria-label="Dice tray">
			<DiceCube value={dice[0]} {rolling} />
			<DiceCube value={dice[1]} {rolling} />
			<span class="deck__total" aria-live="polite">
				{last ? `TOTAL ${last.total}` : 'AWAITING ROLL'}
			</span>
		</div>

		{#if current?.inBlackHole}
			<p class="deck__alert" role="status">
				Event Horizon lock — roll doubles or burn 50 CR thruster fuel. Attempt {current.blackHoleTurns + 1}.
			</p>
		{/if}

		<div class="deck__actions flex flex-wrap gap-2">
			<Button class="min-h-11 flex-1 px-4" disabled={busy} onclick={onRoll} data-testid="roll-dice">
				Roll Dice
			</Button>
			<Button class="min-h-11 flex-1 px-4" variant="secondary" disabled={busy} onclick={onEndTurn} data-testid="end-turn">
				End Turn
			</Button>
		</div>
		<div class="deck__actions flex flex-wrap gap-2">
			<Button class="min-h-11 flex-1 px-4" variant="outline" disabled={busy || !canPay} onclick={onPayEscape} data-testid="pay-escape">
				Pay 50 CR Escape
			</Button>
			<Button class="min-h-11 px-4" variant="ghost" onclick={onNewGame} data-testid="new-game">New Game</Button>
		</div>

		<div class="deck__log" aria-label="Mission dispatch log">
			<p class="deck__log-title">Dispatch Log</p>
			{#each [...log].slice(-4).reverse() as entry (entry)}
				<p class="deck__log-entry">{entry}</p>
			{:else}
				<p class="deck__log-entry">Awaiting first launch order…</p>
			{/each}
		</div>
	</CardContent>
</Card>

<style>
	.deck__standings { display: flex; flex-direction: column; gap: 4px; }
	.deck__standing {
		display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 5px;
		border-left: 3px solid var(--livery); background: var(--muted); font-size: 12px; min-height: 28px;
	}
	.deck__standing--active { background: var(--surface-elevated); box-shadow: 0 0 0 1px var(--livery); }
	.deck__dot { width: 9px; height: 9px; border-radius: 50%; background: var(--livery); flex: none; }
	.deck__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
	.deck__credits { font-family: var(--font-mono); font-variant-numeric: tabular-nums; color: var(--muted-foreground); }
	.deck__tray {
		display: flex; align-items: center; justify-content: center; gap: 14px; padding: 10px;
		background: #05080f; border: 1px solid var(--border-strong); border-radius: 8px;
		box-shadow: inset 0 3px 12px rgba(0, 0, 0, 0.8);
	}
	.deck__total { font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.12em; color: var(--signal-ion); font-variant-numeric: tabular-nums; }
	.deck__alert { font-size: 12px; color: var(--signal-amber); line-height: 1.4; }
	.deck__log { border-top: 1px solid var(--border); padding-top: 6px; }
	.deck__log-title { font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.14em; color: var(--micro-foreground); margin-bottom: 4px; }
	.deck__log-entry { font-size: 12px; color: var(--muted-foreground); line-height: 1.4; }
	@media (max-width: 520px) {
		.deck__actions { flex-direction: column; }
		.deck__actions :global(*) { width: 100%; }
		.deck__standing { font-size: 11px; min-height: 26px; }
		.deck__tray { gap: 8px; padding: 8px; }
	}
</style>
