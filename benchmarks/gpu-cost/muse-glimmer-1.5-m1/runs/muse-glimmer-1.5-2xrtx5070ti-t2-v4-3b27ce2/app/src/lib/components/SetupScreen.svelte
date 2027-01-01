<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { HULLS } from "$lib/engine/types";
	import ShipToken from "./board/ShipToken.svelte";

	let { onLaunch }: { onLaunch: (count: number) => void } = $props();
	let playerCount = $state(2);
</script>

<main class="setup-screen" data-testid="setup-screen">
	<header class="setup-header">
		<p class="setup-kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1 class="setup-title">SPACE MONOPOLY</h1>
		<p class="setup-subtitle">MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
	</header>

	<Card class="setup-card">
		<CardHeader>
			<CardTitle>FLEET SEATS</CardTitle>
		</CardHeader>
		<CardContent class="setup-body">
			<p class="setup-label" id="seat-count-label">COMMANDERS</p>
			<div class="seat-selector" role="group" aria-labelledby="seat-count-label">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? "default" : "outline"}
						class="seat-button"
						aria-pressed={playerCount === count}
						data-testid="seat-count-{count}"
						onclick={() => (playerCount = count)}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>

			<ul class="fleet-preview">
				{#each HULLS.slice(0, playerCount) as hull, i (hull.id)}
					<li class="fleet-preview__item">
						<span class="fleet-preview__token" style="color: {hull.color}">
							<ShipToken player={{ id: i, name: hull.label, hull: hull.id, color: hull.color, position: 0, credits: 1500, inBlackHole: false, blackHoleTurns: 0 }} />
						</span>
						<span class="fleet-preview__name">{hull.label}</span>
						<span class="fleet-preview__meta">1,500 CR · SECTOR 00</span>
					</li>
				{/each}
			</ul>

			<Button class="launch-button" data-testid="launch-mission" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
			<p class="setup-footnote">
				28-sector ring · Wormholes at 07 &amp; 21 · Black Hole at 14 · Earth grant +200 CR
			</p>
		</CardContent>
	</Card>
</main>
