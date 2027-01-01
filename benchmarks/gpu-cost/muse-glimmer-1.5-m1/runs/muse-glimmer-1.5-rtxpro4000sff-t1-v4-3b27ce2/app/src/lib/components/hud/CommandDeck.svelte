<script lang="ts">
	import { BLACK_HOLE_ESCAPE_COST, HULLS } from '$lib/engine/types';
	import type { GameState } from '$lib/engine/types';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import DiceCube from '$lib/components/board/DiceCube.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';

	let {
		game,
		diceDisplay,
		rolling,
		busy,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		diceDisplay: readonly [number, number] | null;
		rolling: boolean;
		busy: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canRoll = $derived(!busy && game.turnPhase === 'awaitingRoll');
	const canEnd = $derived(!busy && game.turnPhase === 'awaitingEndTurn');
	const canPay = $derived(!busy && game.turnPhase === 'awaitingRoll' && !!active?.inBlackHole);
	const total = $derived(diceDisplay ? diceDisplay[0] + diceDisplay[1] : null);
</script>

<section class="flex h-full min-h-0 w-full flex-col gap-2" aria-label="Command Deck">
	<header class="flex shrink-0 flex-wrap items-center gap-2">
		<div class="flex items-center gap-2">
			<div class="h-8 w-8 shrink-0">
				{#if active}
					<ShipToken
						playerId={active.id}
						hull={active.hull}
						color={active.color}
						space={active.position}
						active
					/>
				{/if}
			</div>
			<div>
				<p class="font-mono text-[10px] tracking-[0.14em] text-[var(--muted-foreground)]">
					ACTIVE COMMANDER
				</p>
				<p class="font-display text-sm font-bold leading-tight sm:text-base">
					{active?.name ?? '—'}
				</p>
			</div>
		</div>
		<Badge variant="outline" class="font-mono">{active?.credits.toLocaleString()} CR</Badge>
		{#if active?.inBlackHole}
			<Badge variant="destructive">EVENT HORIZON</Badge>
		{/if}
		<div class="ml-auto">
			<Button variant="ghost" size="sm" class="h-11 px-3" onclick={onNewGame}>New Game</Button>
		</div>
	</header>

	<ul class="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<li
				class="flex items-center gap-1.5 rounded border px-1.5 py-1 {player.id === game.currentPlayerIndex
					? 'border-[var(--signal-ion)] bg-[var(--accent)]'
					: 'border-border bg-[var(--muted)]'}"
			>
				<span class="h-6 w-6 shrink-0">
					<ShipToken
						playerId={player.id}
						hull={player.hull}
						color={player.color}
						space={player.position}
					/>
				</span>
				<span class="min-w-0">
					<span class="block truncate font-display text-[11px] font-bold leading-tight">{HULLS.find((h) => h.id === player.hull)?.label ?? player.hull}</span>
					<span class="block font-mono text-[11px] leading-tight">{player.credits.toLocaleString()} CR</span>
				</span>
			</li>
		{/each}
	</ul>

	<div
		class="flex shrink-0 items-center justify-center gap-4 rounded-lg border border-border bg-black/40 px-3 py-2 sm:py-3"
		style="perspective: 400px"

	>
		<div style="--dice-size: clamp(36px, 9vw, 52px)">
			<DiceCube value={diceDisplay?.[0] ?? null} {rolling} />
		</div>
		<div style="--dice-size: clamp(36px, 9vw, 52px)">
			<DiceCube value={diceDisplay?.[1] ?? null} {rolling} />
		</div>
		{#if total !== null}
			<span class="font-mono text-2xl font-bold tabular-nums text-[var(--signal-ion)]">
				{total}
			</span>
		{/if}
	</div>

	<div class="flex shrink-0 flex-col gap-2 sm:flex-row">
		<Button
			size="lg"
			class="h-12 text-base font-bold tracking-widest sm:flex-1"
			disabled={!canRoll}
			onclick={onRoll}
		>
			ROLL DICE
		</Button>
		<Button
			size="lg"
			variant="secondary"
			class="h-12 text-base font-bold tracking-widest sm:flex-1"
			disabled={!canEnd}
			onclick={onEndTurn}
		>
			END TURN
		</Button>
	</div>
	{#if canPay}
		<Button
			size="lg"
			variant="destructive"
			class="h-12 w-full shrink-0 text-base font-bold tracking-widest"
			disabled={busy}
			onclick={onPayEscape}
		>
			PAY {BLACK_HOLE_ESCAPE_COST} CR THRUSTER FUEL
		</Button>
	{/if}

	<div
		class="min-h-0 flex-1 overflow-y-auto rounded border border-border bg-black/30 p-2"
		aria-label="Mission dispatch log"
	>
		<p class="mb-1 font-mono text-[10px] tracking-[0.14em] text-[var(--muted-foreground)]">
			DISPATCH LOG
		</p>
		<ul class="space-y-1 font-mono text-[11px] leading-snug">
			{#each log as entry, i (i)}
				<li class="text-[var(--muted-foreground)]">&gt; {entry}</li>
			{:else}
			<li class="text-[var(--muted-foreground)]">&gt; Awaiting first launch directive.</li>
			{/each}
		</ul>
	</div>
</section>
