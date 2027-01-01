<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { HULL_NAMES, currentPlayer } from '$lib/engine/game';
	import type { DispatchEntry } from '$lib/dispatch';
	import type { GameState, Player } from '$lib/engine/types';
	import DiceTray from './DiceTray.svelte';
	import DispatchLog from './DispatchLog.svelte';
	import PlayerStandings from './PlayerStandings.svelte';

	let {
		state,
		dice,
		tumbling = false,
		reducedMotion = false,
		busy = false,
		canPay = false,
		log,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: {
		state: GameState;
		dice: [number, number] | null;
		tumbling?: boolean;
		reducedMotion?: boolean;
		busy?: boolean;
		canPay?: boolean;
		log: DispatchEntry[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	} = $props();

	const active: Player = $derived(currentPlayer(state));
	const hullName = $derived(HULL_NAMES[active.hullIndex]);
</script>

<Card
	class="flex h-full min-h-0 flex-col gap-2 overflow-hidden border-[var(--border-strong)] bg-[var(--card)] p-3 shadow-2xl sm:p-4"
	data-testid="command-deck"
>
	<header class="flex shrink-0 items-center justify-between gap-2">
		<div class="min-w-0">
			<p class="font-mono text-[10px] tracking-[0.18em] text-[var(--signal-ion)] uppercase">
				Command Deck
			</p>
			<p class="truncate font-display text-base leading-tight font-bold tracking-wide sm:text-lg">
				{active.name} <span class="text-muted-foreground">· {hullName}</span>
			</p>
		</div>
		{#if active.inBlackHole}
			<Badge variant="destructive" class="shrink-0 font-mono">TRAPPED</Badge>
		{:else}
			<Badge variant="outline" class="shrink-0 font-mono text-[var(--signal-mint)]">
				{active.credits.toLocaleString()} CR
			</Badge>
		{/if}
	</header>

	<PlayerStandings players={state.players} currentPlayerIndex={state.currentPlayerIndex} />

	<div class="flex shrink-0 flex-wrap items-center justify-between gap-2">
		<DiceTray {dice} {tumbling} {reducedMotion} />
		<div class="flex flex-col gap-1.5 min-[560px]:flex-row">
			<Button
				type="button"
				size="lg"
				class="min-h-[44px] px-5 font-display font-bold tracking-widest"
				disabled={busy || state.hasRolled}
				onclick={onRoll}
				data-testid="roll-dice"
			>
				ROLL DICE
			</Button>
			<Button
				type="button"
				size="lg"
				variant="outline"
				class="min-h-[44px] px-5 font-display font-bold tracking-widest"
				disabled={busy || !state.hasRolled}
				onclick={onEndTurn}
				data-testid="end-turn"
			>
				END TURN
			</Button>
		</div>
	</div>

	{#if active.inBlackHole && !state.hasRolled}
		<Button
			type="button"
			size="lg"
			variant="secondary"
			class="min-h-[44px] font-display font-bold tracking-widest"
			disabled={busy || !canPay}
			onclick={onPay}
			data-testid="pay-escape"
		>
			{canPay ? 'PAY 50 CR — BREAK ORBIT' : 'INSUFFICIENT CREDITS TO PAY'}
		</Button>
	{/if}

	<DispatchLog entries={log} />

	<footer class="flex shrink-0 items-center justify-between gap-2">
		<span class="font-mono text-[10px] tracking-[0.14em] text-[var(--micro-foreground)] uppercase">
			Sector {String(active.position).padStart(2, '0')} · Ring 28
		</span>
		<Button
			type="button"
			variant="ghost"
			size="sm"
			class="min-h-[44px] px-3"
			onclick={onNewGame}
			data-testid="new-game"
		>
			New Game
		</Button>
	</footer>
</Card>
