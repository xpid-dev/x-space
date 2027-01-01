<script lang="ts">
	import { BLACK_HOLE_FUEL_COST } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import Dice from "$lib/components/board/Dice.svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";

	interface Props {
		state: GameState;
		animating: boolean;
		rolling: boolean;
		reducedMotion: boolean;
		diceFaces: readonly [number, number];
		rollId: number;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	}
	let { state, animating, rolling, reducedMotion, diceFaces, rollId, onRoll, onEndTurn, onPayFuel, onNewGame }: Props =
		$props();

	const active = $derived(state.players[state.currentPlayerIndex]);
	const total = $derived(diceFaces[0] + diceFaces[1]);
	const canRoll = $derived(state.phase === "awaiting-roll" && !animating);
	const canEndTurn = $derived(state.phase === "awaiting-end-turn" && !animating);
	const canPayFuel = $derived(
		state.phase === "awaiting-roll" && !animating && !!active?.inBlackHole && active.credits >= BLACK_HOLE_FUEL_COST,
	);
</script>

<Card
	data-testid="command-deck"
	class="flex h-full min-h-0 flex-col overflow-hidden border-[var(--border-strong)] bg-[var(--card)] shadow-[0_8px_32px_rgba(0,0,0,.6)]"
>
	<header class="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
		<div class="flex min-w-0 items-center gap-2">
			{#if active}
				<div class="h-8 w-8 shrink-0" style="color: {active.color}">
					<ShipToken player={active} slot={active.id} active testId="active-hull" />
				</div>
			{/if}
			<div class="min-w-0">
				<p class="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--micro-foreground)]">Command Deck</p>
				<p class="truncate font-display text-sm font-bold leading-tight text-[var(--signal-ion)]">{active?.name ?? "—"}</p>
				<p class="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--muted-foreground)]">{active?.hull ?? ""} · helm</p>
			</div>
		</div>
		<span class="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-[var(--signal-mint)]" data-testid="active-credits">
			{active ? active.credits.toLocaleString("en-US") : 0} CR
		</span>
	</header>

	<ul class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-1.5" aria-label="Fleet standings">
		{#each state.players as player (player.id)}
			<li
				class="flex items-center gap-1.5 text-[11px] {player.id === active?.id ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}"
			>
				<span class="inline-block h-2 w-2 shrink-0 rounded-full" style="background: {player.color}"></span>
				<span class="font-mono tabular-nums">{player.credits.toLocaleString("en-US")} CR</span>
				<span class="font-mono tabular-nums">· S{String(player.position).padStart(2, "0")}</span>
				{#if player.inBlackHole}<Badge variant="destructive" class="px-1 py-0 text-[9px]">BLACK HOLE</Badge>{/if}
			</li>
		{/each}
	</ul>

	<div class="flex items-center justify-center gap-3 border-b border-[var(--border)] px-3 py-2">
		<Dice face={diceFaces[0]} {rolling} {reducedMotion} {rollId} />
		<div class="flex flex-col items-center">
			<span class="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--micro-foreground)]">Total</span>
			<span class="font-mono text-2xl font-bold tabular-nums text-[var(--signal-amber)]" data-testid="dice-total">{total}</span>
		</div>
		<Dice face={diceFaces[1]} {rolling} {reducedMotion} {rollId} />
	</div>

	<div class="flex flex-col gap-2 px-3 py-2">
		{#if state.phase === "awaiting-roll"}
			<Button data-testid="roll-dice" class="min-h-11 w-full text-base font-bold tracking-wider" disabled={!canRoll} onclick={onRoll}>
				ROLL DICE
			</Button>
		{:else}
			<Button data-testid="end-turn" class="min-h-11 w-full text-base font-bold tracking-wider" disabled={!canEndTurn} onclick={onEndTurn}>
				END TURN
			</Button>
		{/if}
		{#if active?.inBlackHole && state.phase === "awaiting-roll"}
			<Button data-testid="pay-fuel" variant="secondary" class="min-h-11 w-full" disabled={!canPayFuel} onclick={onPayFuel}>
				PAY FUEL · {BLACK_HOLE_FUEL_COST} CR ESCAPE
			</Button>
		{/if}
		<Button data-testid="new-game" variant="outline" class="min-h-11 w-full" onclick={onNewGame}>NEW GAME</Button>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto border-t border-[var(--border)] px-3 py-2" data-testid="dispatch-log" aria-label="Mission dispatch log">
		<p class="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--micro-foreground)]">Dispatch Log</p>
		<ul class="space-y-1">
			{#each [...state.log].slice(-40) as entry, i (i)}
				<li class="font-mono text-[11px] leading-snug text-[var(--muted-foreground)]">{entry}</li>
			{/each}
		</ul>
	</div>
</Card>
