<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { HULLS } from "$lib/engine/game";
	import ShipToken from "./board/ShipToken.svelte";

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup flex min-h-dvh flex-col items-center justify-center gap-5 overflow-x-hidden p-4">
	<header class="text-center">
		<p class="font-mono text-[11px] tracking-[0.3em] text-[var(--signal-ion)]">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1 class="font-display text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</h1>
		<p class="mt-1 font-mono text-xs tracking-[0.2em] text-[var(--muted-foreground)]">MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
	</header>

	<Card class="w-full max-w-xl p-4">
		<p class="micro-label">Fleet Size</p>
		<div class="mt-2 flex gap-2" role="group" aria-label="Number of players">
			{#each [2, 3, 4] as count (count)}
				<Button
					variant={playerCount === count ? "default" : "outline"}
					class="min-h-11 flex-1"
					aria-pressed={playerCount === count}
					onclick={() => (playerCount = count as 2 | 3 | 4)}
				>
					{count} PLAYERS
				</Button>
			{/each}
		</div>

		<p class="micro-label mt-4">Assigned Fleet</p>
		<ul class="mt-2 grid gap-2 sm:grid-cols-2">
			{#each HULLS.slice(0, playerCount) as hull (hull.id)}
				<li class="fleet-card">
					<ShipToken player={{ id: HULLS.indexOf(hull), name: hull.name, hull: hull.id, color: hull.color, position: 0, credits: 1500, inBlackHole: false, blackHoleTurns: 0 }} space={0} />
					<span class="font-display text-sm font-semibold">{hull.name}</span>
					<Badge variant="secondary">1,500 CR</Badge>
				</li>
			{/each}
		</ul>

		<p class="mt-4 text-sm leading-relaxed text-[var(--muted-foreground)]">
			Roll the 3D dice, fly your ship sector by sector, warp through Wormholes Alpha &amp; Beta, and
			avoid the Black Hole at Sector 14. Passing Earth credits <span class="font-mono text-[var(--signal-mint)]">+200 CR</span>.
		</p>

		<Button class="mt-4 min-h-12 w-full text-base font-bold tracking-[0.15em]" onclick={() => onLaunch(playerCount)}>
			LAUNCH MISSION
		</Button>
	</Card>
</main>

<style>
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
	.fleet-card {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--muted);
	}
	.setup { background: radial-gradient(ellipse at 50% 20%, #111b2f 0%, var(--background) 65%); }
</style>
