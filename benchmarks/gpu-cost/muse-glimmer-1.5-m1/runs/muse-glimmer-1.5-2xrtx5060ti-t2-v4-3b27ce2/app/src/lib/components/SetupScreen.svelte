<script lang="ts">
	import { PLAYER_LIVERIES } from "$lib/engine/board";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import ShipToken from "./board/ShipToken.svelte";
	import type { Player } from "$lib/engine/types";

	let { onLaunch }: { onLaunch: (count: 2 | 3 | 4) => void } = $props();
	let count: 2 | 3 | 4 = $state(2);
	let showHelp = $state(false);
	const counts: (2 | 3 | 4)[] = [2, 3, 4];
	const preview: Player[] = $derived(
		Array.from({ length: count }, (_, i) => ({
			id: i,
			index: i,
			name: `Player ${i + 1}`,
			livery: i,
			position: 0,
			credits: 1500,
			inBlackHole: false,
			blackHoleTurns: 0,
			hasRolled: false,
		})),
	);
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-5xl flex-col items-center justify-center gap-5 overflow-x-hidden px-4 py-8">
	<header class="text-center">
		<p class="font-mono text-[11px] uppercase tracking-[0.3em] text-[var(--signal-ion)]">Orbital Flight Deck · Cassini Telemetry</p>
		<h1 class="font-display text-4xl font-bold tracking-tight sm:text-6xl">SPACE MONOPOLY</h1>
		<p class="mt-2 font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Mission Briefing &amp; Fleet Configuration</p>
	</header>

	<Card class="w-full max-w-2xl rounded-xl border-border-strong bg-card p-4 sm:p-6">
		<p class="font-mono text-[10px] uppercase tracking-[0.14em] text-micro-foreground">Fleet size</p>
		<div class="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Player count">
			{#each counts as c (c)}
				<Button
					type="button"
					variant={count === c ? "default" : "secondary"}
					class="min-h-12 font-display text-lg font-bold"
					aria-pressed={count === c}
					onclick={() => (count = c)}
				>
					{c} PLAYERS
				</Button>
			{/each}
		</div>

		<div class="mt-5 grid gap-3 sm:grid-cols-2">
			{#each preview as player (player.id)}
				{@const livery = PLAYER_LIVERIES[player.livery]}
				<div class="flex items-center gap-3 rounded-lg border border-border bg-[#111b2f] p-3">
					<span class="h-10 w-10 shrink-0"><ShipToken {player} /></span>
					<div class="min-w-0">
						<p class="font-display font-bold" style="color: {livery?.color}">{livery?.name}</p>
						<p class="font-mono text-[11px] text-micro-foreground">{player.name} · SEAT {player.id + 1}</p>
					</div>
					<Badge variant="outline" class="ml-auto shrink-0 font-mono">1,500 CR</Badge>
				</div>
			{/each}
		</div>

		<Button type="button" class="mt-6 min-h-14 w-full font-display text-lg font-bold tracking-widest" onclick={() => onLaunch(count)}>
			LAUNCH MISSION
		</Button>
	</Card>

	<Button type="button" variant="ghost" class="min-h-11" onclick={() => (showHelp = !showHelp)} aria-expanded={showHelp}>
		{showHelp ? "Hide Flight Manual" : "Flight Manual — How to Play"}
	</Button>
	{#if showHelp}
		<Card class="w-full max-w-2xl rounded-xl p-4 text-sm leading-relaxed text-muted-foreground">
			<p class="font-display font-bold text-foreground">How to play</p>
			<p class="mt-1">Roll the dice and fly clockwise around the 28-sector ring. Passing or landing on Earth credits <strong class="text-foreground">+200 CR</strong>.</p>
			<p class="mt-1">Wormhole Alpha (07) warps to 21; Wormhole Beta (21) warps to 07 and passes Earth. Landing on the Black Hole (14) traps your ship: roll doubles or pay 50 CR to escape — a third failed roll auto-pays 50 CR if you can afford it.</p>
			<p class="mt-1">Roll Dice, then End Turn to hand the deck to the next commander.</p>
		</Card>
	{/if}
</main>
