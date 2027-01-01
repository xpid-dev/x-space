<script lang="ts">
	import { BLACK_HOLE_FUEL_COST, type GameState } from '$lib/engine/types';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { hullFor } from '$lib/components/board/fleet';
	import DiceCube from './DiceCube.svelte';

	let {
		game,
		dice,
		rolling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: {
		game: GameState;
		dice: [number, number];
		rolling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
</script>

<Card
	class="flex h-full min-h-0 flex-col overflow-hidden border-[var(--border-strong)] bg-[var(--card)]"
	data-active-player={active?.id ?? ''}
	data-active-credits={active?.credits ?? 0}
>
	<CardContent class="flex min-h-0 flex-1 flex-col gap-2 p-3 sm:gap-3 sm:p-4">
		<div class="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
			<div class="min-w-0">
				<p class="font-mono text-[10px] uppercase tracking-[0.18em] text-micro-foreground">
					Command Deck · Round {game.round}
				</p>
				{#if active}
					<p class="text-sm font-bold leading-tight sm:text-lg">
						{hullFor(active.id).name} — {active.name}
					</p>
					<p class="font-mono text-sm tabular-nums text-[var(--signal-ion)]">
						{active.credits.toLocaleString('en-US')} CR
						<span class="text-micro-foreground">· SECTOR {String(active.position).padStart(2, '0')}</span>
					</p>
				{/if}
			</div>
			{#if active?.inBlackHole}
				<Badge variant="destructive" class="self-start shrink-0">EVENT HORIZON</Badge>
			{:else}
				<Badge class="self-start shrink-0">ONLINE</Badge>
			{/if}
		</div>

		<div class="flex flex-wrap items-center gap-1.5">
			{#each game.players as player (player.id)}
				<Badge
					variant={player.id === active?.id ? 'default' : 'secondary'}
					class="font-mono text-[10px] tabular-nums"
				>
					{hullFor(player.id).name.slice(0, 4).toUpperCase()} {player.credits.toLocaleString('en-US')} CR
					{#if player.inBlackHole}· BH{player.blackHoleTurns + 1}{/if}
				</Badge>
			{/each}
		</div>

		<div
			class="flex items-center justify-center gap-4 rounded-lg border border-dashed border-[var(--border-strong)] bg-black/30 px-3 py-2.5"
			data-dice="{dice[0]}-{dice[1]}"
			aria-label="Dice tray"
		>
			<DiceCube value={dice[0]} {rolling} />
			<DiceCube value={dice[1]} {rolling} delay={90} />
			<span class="font-mono text-xl font-bold tabular-nums text-foreground">
				{rolling ? '—' : dice[0] + dice[1]}
			</span>
		</div>

		<div class="flex flex-col gap-2">
			<Button
				size="lg"
				class="min-h-[44px] w-full text-base font-bold tracking-[0.14em]"
				disabled={animating}
				onclick={onRoll}
			>
				ROLL DICE
			</Button>
			<div class="flex gap-2">
				<Button
					variant="secondary"
					class="min-h-[44px] flex-1"
					disabled={animating}
					onclick={onEndTurn}
				>
					END TURN
				</Button>
				{#if active?.inBlackHole && active.credits >= BLACK_HOLE_FUEL_COST}
					<Button
						variant="outline"
						class="min-h-[44px] flex-1"
						disabled={animating}
						onclick={onPayFuel}
					>
						PAY {BLACK_HOLE_FUEL_COST} CR FUEL
					</Button>
				{/if}
			</div>
			<Button variant="ghost" class="min-h-[44px] w-full text-xs" disabled={animating} onclick={onNewGame}>
				NEW GAME
			</Button>
		</div>

		<div class="min-h-0 flex-1 overflow-y-auto rounded-md border border-[var(--border)] bg-black/20 p-2">
			<p class="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-micro-foreground">
				Mission Dispatch
			</p>
			<ul class="space-y-1">
				{#each log as entry, i (i)}
					<li class="text-xs leading-snug text-muted-foreground">{entry}</li>
				{/each}
			</ul>
		</div>
	</CardContent>
</Card>
