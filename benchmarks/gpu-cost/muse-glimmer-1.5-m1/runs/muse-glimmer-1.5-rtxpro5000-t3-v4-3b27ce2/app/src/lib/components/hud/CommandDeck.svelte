<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { HULL_LABEL, type GameState } from "$lib/engine/types";
	import DiceCube from "./DiceCube.svelte";

	let {
		game,
		colors,
		dice,
		rolling,
		busy,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		colors: readonly string[];
		dice: [number, number];
		rolling: boolean;
		busy: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex] as (typeof game.players)[number]);
	const total = $derived(dice[0] + dice[1]);
</script>

<Card class="flex h-full min-h-0 w-full flex-col overflow-hidden p-3 sm:p-4" style="background:var(--card);box-shadow:inset 0 1px 0 rgba(233,238,251,.08), 0 8px 24px rgba(0,0,0,.55)">
	<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
		<div class="flex items-center gap-2">
			<ShipToken hull={active.hull} color={colors[active.id] ?? "#4be1ff"} active size={34} />
			<div>
				<p class="font-mono text-[10px] tracking-[0.18em] text-muted-foreground">ACTIVE COMMANDER</p>
				<p class="font-display text-base font-bold leading-tight sm:text-lg" style="color:{colors[active.id]}">
					{HULL_LABEL[active.hull]} · {active.name}
				</p>
			</div>
		</div>
		<div class="flex items-center gap-2">
			<span class="font-mono text-base font-bold sm:text-lg" style="font-variant-numeric:tabular-nums">
				{active.credits.toLocaleString()} CR
			</span>
			{#if active.inBlackHole}
				<Badge variant="destructive">EVENT HORIZON · {active.blackHoleTurns}/3</Badge>
			{/if}
		</div>
	</div>

	<div class="flex flex-wrap items-center gap-2 py-2" role="group" aria-label="Fleet standings">
		{#each game.players as p (p.id)}
			<div class="flex min-w-0 items-center gap-1.5 rounded border px-1.5 py-1 {game.currentPlayerIndex === p.id ? 'border-primary' : 'border-border'}">
				<ShipToken hull={p.hull} color={colors[p.id] ?? "#4be1ff"} active={game.currentPlayerIndex === p.id} size={26} />
				<span class="font-mono text-[11px] font-bold" style="color:{colors[p.id]};font-variant-numeric:tabular-nums">{p.credits.toLocaleString()}</span>
				<span class="font-mono text-[10px] text-micro-foreground" style="color:var(--micro-foreground)">@{String(p.position).padStart(2, "0")}</span>
			</div>
		{/each}
		<div class="ml-auto">
			<Button variant="secondary" size="sm" class="min-h-11" onclick={onNewGame}>New Game</Button>
		</div>
	</div>

	<div class="flex flex-wrap items-center gap-3">
		<div class="flex items-center gap-2 rounded-lg border border-border p-2" style="background:#05080f;box-shadow:inset 0 2px 8px rgba(0,0,0,.8)">
			<DiceCube value={dice[0]} {rolling} />
			<DiceCube value={dice[1]} {rolling} />
		</div>
		<div class="min-w-[92px]">
			<p class="font-mono text-[10px] tracking-[0.18em] text-muted-foreground">TOTAL</p>
			<p class="font-mono text-3xl font-bold" style="font-variant-numeric:tabular-nums">{game.lastRoll ? total : "—"}</p>
			<p class="font-mono text-[10px] text-muted-foreground">{game.lastRoll ? (game.lastRoll[0] === game.lastRoll[1] ? "DOUBLES" : "FLIGHT") : "AWAITING ROLL"}</p>
		</div>
		<div class="ml-auto flex flex-wrap gap-2">
			{#if !game.hasRolled}
				<Button class="min-h-11 px-5 text-base font-bold tracking-wider" disabled={busy} onclick={onRoll}>ROLL DICE</Button>
				{#if active.inBlackHole && active.credits >= 50}
					<Button variant="secondary" class="min-h-11 px-4" disabled={busy} onclick={onPayEscape}>Pay 50 CR Escape</Button>
				{/if}
			{:else}
				<Button class="min-h-11 px-5 text-base font-bold tracking-wider" disabled={busy} onclick={onEndTurn}>END TURN</Button>
			{/if}
		</div>
	</div>

	<div class="flex flex-1 items-center justify-center py-3" aria-hidden="true">
		<div class="text-center">
			<svg width="64" height="64" viewBox="0 0 48 48" fill="none" class="mx-auto">
				<circle cx="24" cy="24" r="10" stroke="var(--signal-ion)" stroke-width="1.5" />
				<ellipse cx="24" cy="24" rx="21" ry="7" stroke="var(--signal-violet)" stroke-width="1.2" transform="rotate(-20 24 24)" />
				<ellipse cx="24" cy="24" rx="21" ry="7" stroke="var(--signal-mint)" stroke-width="1" transform="rotate(30 24 24)" />
			</svg>
			<p class="mt-1 font-mono text-[10px] tracking-[0.28em]" style="color:var(--micro-foreground)">ORBITAL FLIGHT DECK · 28 SECTORS</p>
		</div>
	</div>

	{#if log.length > 0}
		<div class="mt-2 min-h-0 flex-1 overflow-y-auto border-t border-border pt-2" role="group" aria-label="Mission dispatch log">
			<p class="font-mono text-[10px] tracking-[0.18em] text-muted-foreground">MISSION DISPATCH</p>
			<ul class="space-y-1">
				{#each log.slice(-6).reverse() as entry, entryIndex (entryIndex)}
					<li class="font-mono text-[11px] leading-snug text-muted-foreground">{entry}</li>
				{/each}
			</ul>
		</div>
	{/if}
</Card>
