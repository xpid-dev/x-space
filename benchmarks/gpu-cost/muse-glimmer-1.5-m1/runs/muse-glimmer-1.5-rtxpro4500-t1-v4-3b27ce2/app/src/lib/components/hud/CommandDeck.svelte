<script lang="ts">
	import ShipGlyph from "$lib/components/board/ShipGlyph.svelte";
	import { store } from "$lib/stores/game.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import DiceCube from "./DiceCube.svelte";

	const LIVERY: readonly string[] = ["#4be1ff", "#ffb84d", "#4fe3a5", "#ff5c77"];
	const active = $derived(store.currentPlayer);
	const total = $derived(store.diceFaces[0] + store.diceFaces[1]);
</script>

<Card.Root
	data-testid="command-deck"
	class="flex h-full min-h-0 flex-col gap-3 overflow-hidden border-border-strong bg-card/95 p-3 shadow-2xl sm:gap-4 sm:p-4"
>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<p class="font-mono text-[10px] tracking-[0.2em] text-muted-foreground">COMMAND DECK</p>
			{#if active}
				<p class="text-sm font-bold leading-tight sm:text-lg" data-testid="active-player">
					<span style="color: {LIVERY[active.id]}">{active.name}</span>
					<span class="font-mono text-xs font-medium text-muted-foreground sm:text-sm">
						· {active.credits.toLocaleString()} CR · SECTOR {String(active.position).padStart(2, "0")}
					</span>
				</p>
			{/if}
		</div>
		<div class="flex items-center gap-2">
			<Badge variant="outline" class="font-mono">ROUND {store.state ? store.state.turnNumber + 1 : 1}</Badge>
			<Button variant="ghost" size="sm" class="min-h-11 px-4" data-testid="new-game" onclick={() => store.newGame()}>New Game</Button>
		</div>
	</div>

	<!-- Fleet standings -->
	<ul class="flex flex-wrap gap-2" aria-label="Fleet standings">
		{#if store.state}
			{#each store.state.players as p (p.id)}
				<li
					class="flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 {p.id === active?.id
						? 'border-[var(--ring)] bg-accent'
						: 'border-border bg-secondary/50'}"
				>
					<span class="h-5 w-5 flex-none"><ShipGlyph hull={p.hull} color={LIVERY[p.id] ?? '#4be1ff'} /></span>
					<span class="truncate font-mono text-xs">{p.name}</span>
					<span class="font-mono text-xs tabular-nums">{p.credits.toLocaleString()} CR</span>
					{#if p.inBlackHole}
						<Badge variant="destructive" class="px-1 py-0 text-[10px]">BLACK HOLE</Badge>
					{/if}
				</li>
			{/each}
		{/if}
	</ul>

	{#if active?.inBlackHole}
		<p class="rounded-md border border-destructive/60 bg-destructive/10 px-3 py-2 text-xs leading-relaxed">
			Event Horizon lock — roll doubles to escape free, or burn <strong>50 CR</strong> thruster fuel.
			{#if active.blackHoleTurns > 0}
				Failed attempts: <span class="font-mono">{active.blackHoleTurns}/3</span> (3rd attempt auto-pays).
			{/if}
		</p>
	{/if}

	<!-- Dice tray -->
	<div class="dice-tray flex items-center justify-center gap-4 rounded-lg border border-border bg-black/40 px-4 py-3">
		<DiceCube value={store.diceFaces[0]} tumbling={store.dicePhase === "tumbling"} />
		<DiceCube value={store.diceFaces[1]} tumbling={store.dicePhase === "tumbling"} />
		<span class="font-mono text-xl font-bold tabular-nums" data-testid="dice-total">
			{store.dicePhase === "settled" ? total : "—"}
		</span>
	</div>

	<div class="flex flex-wrap items-center gap-2">
		<Button
			data-testid="roll-dice"
			size="lg"
			class="min-h-11 flex-1 px-6 text-base font-bold tracking-wider sm:flex-none"
			disabled={store.busy || !store.state}
			onclick={() => store.roll()}
		>
			{active?.inBlackHole ? "ROLL FOR ESCAPE" : "ROLL DICE"}
		</Button>
		{#if active?.inBlackHole}
			<Button
				data-testid="pay-escape"
				variant={store.payEscapeArmed ? "default" : "outline"}
				size="lg"
				class="min-h-11 px-4"
				aria-pressed={store.payEscapeArmed}
				disabled={store.busy || active.credits < 50}
				onclick={() => store.togglePayEscape()}
			>
				Pay 50 CR Escape
			</Button>
		{/if}
		<Button
			data-testid="end-turn"
			variant="outline"
			size="lg"
			class="min-h-11 px-6"
			disabled={store.busy || !store.state}
			onclick={() => store.endTurn()}
		>
			End Turn
		</Button>
	</div>

	<!-- Dispatch log -->
	<div class="min-h-0 flex-1 overflow-hidden">
		<p class="mb-1 font-mono text-[10px] tracking-[0.2em] text-muted-foreground">MISSION DISPATCH</p>
		<ul class="h-24 space-y-1 overflow-y-auto pr-1 font-mono text-xs leading-relaxed text-muted-foreground sm:h-28" aria-live="polite">
			{#each [...store.log].reverse() as line, i (i)}
				<li>{line}</li>
			{/each}
			{#if store.log.length === 0}
				<li>Awaiting launch…</li>
			{/if}
		</ul>
	</div>
</Card.Root>

<style>
	.dice-tray {
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(233, 238, 251, 0.06);
		perspective: 400px;
	}
</style>
