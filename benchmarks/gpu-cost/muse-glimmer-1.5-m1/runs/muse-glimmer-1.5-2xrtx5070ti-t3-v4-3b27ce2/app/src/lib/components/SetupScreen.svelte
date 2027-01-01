<script lang="ts">
	import { FLEETS } from '$lib/engine/types.js';
	import { Badge } from '$lib/components/ui/badge/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Card } from '$lib/components/ui/card/index.js';
	import ShipToken from './board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
	const counts = [2, 3, 4] as const;
</script>

<main class="flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-[var(--background)] p-4 sm:p-6">
	<div class="w-full max-w-4xl">
		<header class="mb-5 text-center">
			<p class="font-mono text-xs tracking-[0.3em] text-[var(--signal-ion)]">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1 class="mt-2 font-display text-4xl font-bold tracking-tight sm:text-6xl">SPACE MONOPOLY</h1>
			<p class="mt-2 font-mono text-sm text-[var(--muted-foreground)]">
				MISSION BRIEFING &amp; FLEET CONFIGURATION — 28 SECTORS · 2D6 · WORMHOLES · EVENT HORIZON
			</p>
		</header>

		<Card class="p-4 sm:p-6">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 class="font-display text-lg font-semibold">Fleet Seats</h2>
				<div class="flex gap-2" role="group" aria-label="Player count">
					{#each counts as n (n)}
						<Button
							variant={playerCount === n ? 'default' : 'secondary'}
							class="min-h-11 min-w-11"
							aria-pressed={playerCount === n}
							onclick={() => (playerCount = n)}
						>
							{n}
						</Button>
					{/each}
				</div>
			</div>

			<ul class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Fleet configuration">
				{#each FLEETS.slice(0, playerCount) as fleet, i (fleet.id)}
					<li
						class="rounded-lg border p-3"
						style="border-color: {fleet.color}; background: color-mix(in srgb, {fleet.color} 8%, var(--surface-elevated));"
					>
						<ShipToken player={{ id: fleet.id, name: fleet.name, hull: fleet.hull, color: fleet.color, position: 0, credits: 1500, inBlackHole: false, blackHoleTurns: 0 }} space={0} active={i === 0} />
						<p class="mt-2 font-display font-bold" style="color: {fleet.color};">{fleet.name}</p>
						<p class="font-mono text-[11px] text-[var(--muted-foreground)]">{fleet.hull}</p>
						<p class="mt-1 font-mono text-xs tabular-nums">1,500 CR · HUMAN PILOT</p>
					</li>
				{/each}
			</ul>

			<div class="mt-5 grid gap-3 text-sm text-[var(--muted-foreground)] sm:grid-cols-3">
				<p><Badge variant="outline" class="mb-1">EARTH 00</Badge><br />Pass or land to collect +200 CR.</p>
				<p><Badge variant="outline" class="mb-1">WORMHOLES 07 / 21</Badge><br />Landing warps ±14 sectors.</p>
				<p><Badge variant="outline" class="mb-1">BLACK HOLE 14</Badge><br />Escape with doubles or 50 CR fuel.</p>
			</div>

			<Button class="mt-6 min-h-12 w-full text-lg font-bold tracking-widest sm:min-h-14" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
			<p class="mt-2 text-center font-mono text-[11px] text-[var(--micro-foreground)]">
				HOTSEAT · 2–4 COMMANDERS · ALL FLEETS START AT EARTH
			</p>
		</Card>
	</div>
</main>
