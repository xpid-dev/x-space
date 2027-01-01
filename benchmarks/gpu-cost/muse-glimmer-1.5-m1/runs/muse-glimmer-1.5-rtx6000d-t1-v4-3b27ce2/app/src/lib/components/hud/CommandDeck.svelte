<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import type { GameState } from '$lib/engine/types';
	import ShipToken from '../board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	let {
		state,
		busy,
		diceValues,
		rolling,
		log,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: {
		state: GameState;
		busy: boolean;
		diceValues: readonly [number, number] | null;
		rolling: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
</script>

<div class="deck w-full">
<Card
	class="flex w-full max-w-3xl flex-col gap-2 p-3 sm:gap-3 sm:p-4"
	data-testid="command-deck"
>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<p class="font-mono text-[10px] tracking-[0.14em] text-[var(--micro-foreground)]">
				COMMAND DECK · ROUND {state.round}
			</p>
			{#if active}
				<p class="font-display text-base font-bold sm:text-lg" style="color: {active.color}">
					{active.name} <span class="text-[var(--muted-foreground)]">· SECTOR {String(active.position).padStart(2, '0')}</span>
				</p>
			{/if}
		</div>
		<div class="flex gap-1">
			<Button variant="ghost" size="sm" onclick={onNewGame} class="h-12 min-h-12 px-4">New Game</Button>
		</div>
	</div>

	<div class="flex flex-nowrap gap-1.5 overflow-x-auto sm:flex-wrap" aria-label="Fleet standings">
		{#each state.players as player (player.id)}
			<span
				class="inline-flex items-center gap-1.5 rounded border px-1.5 py-1"
				class:border-[var(--signal-ion)]={player.id === active?.id}
				class:border-[var(--border)]={player.id !== active?.id}
				data-player-id={player.id}
				data-credits={player.credits}
			>
				<span class="inline-flex h-4 w-4 shrink-0 overflow-hidden">
					<ShipToken
						id={player.id}
						hull={player.hull}
						color={player.color}
						name={player.name}
						position={player.position}
						trapped={player.inBlackHole}
					/>
				</span>
				<span class="font-mono text-[10px] tabular-nums sm:text-xs">
					{player.name} · {player.credits.toLocaleString()} CR
				</span>
				{#if player.inBlackHole}
					<Badge variant="destructive" class="px-1 py-0 text-[9px]">BLACK HOLE</Badge>
				{/if}
			</span>
		{/each}
	</div>

	<DiceTray values={diceValues} {rolling} />

	<div class="flex flex-wrap items-center gap-2">
		{#if active?.inBlackHole && !state.hasRolled && !busy}
			<Button
				variant="destructive"
				size="lg"
				class="min-h-11 flex-1 sm:flex-none"
				disabled={active.credits < 50}
				onclick={onPayFuel}
			>
				PAY FUEL · 50 CR
			</Button>
		{/if}
		<Button
			size="lg"
			class="min-h-11 flex-1 bg-[var(--signal-ion)] font-bold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] sm:flex-none"
			disabled={busy || state.hasRolled}
			onclick={onRoll}
		>
			{active?.inBlackHole ? 'ROLL FOR ESCAPE' : 'ROLL DICE'}
		</Button>
		<Button
			variant="outline"
			size="lg"
			class="min-h-11 flex-1 sm:flex-none"
			disabled={busy || !state.hasRolled}
			onclick={onEndTurn}
		>
			END TURN
		</Button>
	</div>

	<div
		class="hidden max-h-16 overflow-y-auto rounded border border-[var(--border)] bg-[var(--background)]/60 px-2 py-1 sm:block sm:max-h-20"
		aria-label="Mission dispatch log"
	>
		{#each [...log].reverse() as entry, i (i)}
			<p class="font-mono text-[10px] leading-4 text-[var(--muted-foreground)] sm:text-[11px]">
				{entry}
			</p>
		{/each}
		{#if log.length === 0}
			<p class="font-mono text-[10px] text-[var(--micro-foreground)]">
				Dispatch channel open. Awaiting first roll.
			</p>
		{/if}
	</div>
</Card>
</div>

<style>
	.deck {
		animation: deck-in 320ms ease-out;
	}
	@keyframes deck-in {
		from {
			transform: perspective(900px) rotateX(8deg) translateY(8px);
			opacity: 0.4;
		}
		to {
			transform: perspective(900px) rotateX(0deg) translateY(0);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.deck {
			animation: none;
		}
	}
</style>
