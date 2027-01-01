<script lang="ts">
	import { Badge } from '$lib/components/ui/badge/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Card } from '$lib/components/ui/card/index.js';
	import DiceTray from '$lib/components/board/DiceTray.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import type { GameState } from '$lib/engine/types.js';

	let {
		game,
		diceValues,
		rolling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		diceValues: readonly [number, number] | null;
		rolling: boolean;
		animating: boolean;
		log: readonly string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const trapped = $derived(active?.inBlackHole ?? false);
	const canPay = $derived(trapped && (active?.credits ?? 0) >= 50 && game.phase === 'awaiting-roll');
</script>

<Card
	class="deck flex min-h-0 flex-col gap-2 overflow-hidden p-3"
	data-testid="command-deck"
	style="grid-row: 2 / 8; grid-column: 2 / 8;"
>
	<header class="flex items-center justify-between gap-2">
		<div class="min-w-0">
			<div class="micro">ACTIVE COMMANDER</div>
			<div class="flex items-center gap-2">
				{#if active}
					<span class="inline-flex h-6 w-6 flex-none">
						<ShipToken hull={active.hull} color={active.color} label={active.callsign} />
					</span>
					<span class="truncate font-display font-semibold tracking-wide">{active.callsign}</span>
				{/if}
				{#if trapped}
					<Badge variant="destructive">EVENT HORIZON</Badge>
				{/if}
			</div>
		</div>
		<Button variant="ghost" class="min-h-11 shrink-0 px-3" data-testid="new-game" onclick={onNewGame}>
			New Game
		</Button>
	</header>

	<ul class="standings flex flex-wrap gap-1" aria-label="Fleet standings">
		{#each game.players as player, i (player.id)}
			<li class="standing {i === game.currentPlayerIndex ? 'standing-active' : ''}">
				<span class="inline-flex h-4 w-4 flex-none">
					<ShipToken hull={player.hull} color={player.color} label={player.callsign} />
				</span>
				<span class="font-mono text-xs">{player.callsign}</span>
				<span class="font-mono text-xs tabular-nums">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}
					<Badge variant="destructive" class="px-1 py-0 text-[10px]">TRAPPED</Badge>
				{/if}
			</li>
		{/each}
	</ul>

	<DiceTray values={diceValues} {rolling} />

	<div class="flex flex-wrap gap-2">
		<Button
			size="lg"
			class="min-h-11 flex-1"
			data-testid="roll-dice"
			disabled={game.phase !== 'awaiting-roll' || animating || rolling}
			onclick={onRoll}
		>
			ROLL DICE
		</Button>
		<Button
			size="lg"
			variant="outline"
			class="min-h-11 flex-1"
			data-testid="end-turn"
			disabled={game.phase !== 'awaiting-end-turn' || animating}
			onclick={onEndTurn}
		>
			END TURN
		</Button>
		{#if trapped}
			<Button
				size="lg"
				variant="secondary"
				class="min-h-11 flex-1"
				data-testid="pay-escape"
				disabled={!canPay || animating}
				onclick={onPayEscape}
			>
				PAY 50 CR ESCAPE
			</Button>
		{/if}
	</div>

	<div class="log flex min-h-0 flex-1 flex-col" role="group" aria-label="Mission dispatch log">
		<div class="micro">MISSION DISPATCH</div>
		<ul class="log-entries min-h-0 flex-1 overflow-y-auto font-mono text-xs leading-relaxed">
			{#each log as entry, idx (idx)}
				<li>{entry}</li>
			{/each}
		</ul>
	</div>
</Card>

<style>
	.micro {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.standing {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.2rem 0.45rem;
		border: 1px solid var(--border);
		border-radius: 0.375rem;
		background: var(--muted);
	}
	.standing-active {
		border-color: var(--signal-ion);
		box-shadow: 0 0 0 1px var(--signal-ion);
	}
	.log-entries {
		color: var(--muted-foreground);
	}
</style>
