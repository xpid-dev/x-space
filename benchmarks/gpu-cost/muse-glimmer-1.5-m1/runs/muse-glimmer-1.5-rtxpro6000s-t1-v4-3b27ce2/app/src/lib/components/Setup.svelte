<script lang="ts">
	import { DEFAULT_ROSTER } from "$lib/engine/board";
	import type { PlayerCount } from "$lib/engine/types";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import type { Player } from "$lib/engine/types";

	interface Props {
		onStart: (count: PlayerCount) => void;
	}
	let { onStart }: Props = $props();

	let count = $state<PlayerCount>(2);
	const counts: PlayerCount[] = [2, 3, 4];

	function previewPlayer(entry: (typeof DEFAULT_ROSTER)[number], id: number): Player {
		return { id, name: entry.name, hull: entry.hull, color: entry.color, position: 0, credits: 1500, inBlackHole: false, blackHoleTurns: 0 };
	}
</script>

<main class="relative flex h-dvh w-full flex-col items-center justify-center overflow-hidden px-4 py-6" data-testid="setup-screen">
	<div class="pointer-events-none absolute inset-0 opacity-40" aria-hidden="true">
		<div
			class="absolute inset-0"
			style="background-image: radial-gradient(circle at 20% 20%, rgba(75,225,255,.12), transparent 45%), radial-gradient(circle at 80% 75%, rgba(143,123,255,.12), transparent 45%), linear-gradient(rgba(75,225,255,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(75,225,255,.05) 1px, transparent 1px); background-size: 100% 100%, 100% 100%, 48px 48px, 48px 48px;"
		></div>
	</div>

	<div class="relative w-full max-w-3xl">
		<p class="text-center font-mono text-[11px] uppercase tracking-[0.3em] text-[var(--signal-ion)]">Cassini Telemetry · Orbital Flight Deck</p>
		<h1 class="mt-2 text-center font-display text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</h1>
		<p class="mt-2 text-center text-sm text-[var(--muted-foreground)]">
			Mission Briefing &amp; Fleet Configuration — a 28-sector hotseat campaign around the ring.
		</p>

		<Card class="mt-6 border-[var(--border-strong)] bg-[var(--card)] shadow-[0_16px_48px_rgba(0,0,0,.65)]">
			<CardHeader>
				<CardTitle class="font-display text-base tracking-wide">FLEET SEATS</CardTitle>
			</CardHeader>
			<CardContent class="space-y-5">
				<div>
					<p class="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--micro-foreground)]">Commanders</p>
					<div class="grid grid-cols-3 gap-2" role="group" aria-label="Player count">
						{#each counts as n (n)}
							<Button
								data-testid="player-count-{n}"
								variant={count === n ? "default" : "outline"}
								class="min-h-11 text-base font-bold"
								aria-pressed={count === n}
								onclick={() => (count = n)}
							>
								{n} PLAYER{n > 2 ? "S" : ""}
							</Button>
						{/each}
					</div>
				</div>

				<ul class="grid gap-2 sm:grid-cols-2">
					{#each DEFAULT_ROSTER.slice(0, count) as entry, id (entry.hull)}
						<li class="flex items-center gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2">
							<div class="h-9 w-9 shrink-0"><ShipToken player={previewPlayer(entry, id)} slot={id} /></div>
							<div class="min-w-0">
								<p class="truncate font-display text-sm font-semibold">{entry.name}</p>
								<p class="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--muted-foreground)]">{entry.hull} · 1,500 CR</p>
							</div>
							<span class="ml-auto h-3 w-3 shrink-0 rounded-full ring-1 ring-black/50" style="background: {entry.color}" aria-hidden="true"></span>
						</li>
					{/each}
				</ul>

				<Button data-testid="launch-mission" class="min-h-11 w-full text-base font-bold tracking-widest" onclick={() => onStart(count)}>
					LAUNCH MISSION
				</Button>
				<p class="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--micro-foreground)]">
					Earth grant +200 CR · Wormholes warp +14 · Black Hole trap at Sector 14
				</p>
			</CardContent>
		</Card>
	</div>
</main>
