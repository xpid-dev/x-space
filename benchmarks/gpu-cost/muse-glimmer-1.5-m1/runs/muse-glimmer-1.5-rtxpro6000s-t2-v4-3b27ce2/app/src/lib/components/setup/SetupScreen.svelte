<script lang="ts">
	import { Badge } from '$lib/components/ui/badge/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Card } from '$lib/components/ui/card/index.js';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import type { HullId } from '$lib/engine/types.js';

	let { onLaunch }: { onLaunch: (count: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);

	const FLEET: readonly { hull: HullId; callsign: string; color: string; blurb: string }[] = [
		{ hull: 'vanguard', callsign: 'VANGUARD-1', color: '#4be1ff', blurb: 'Delta-wing interceptor' },
		{ hull: 'cassini', callsign: 'CASSINI-2', color: '#ffb84d', blurb: 'Dish-array probe' },
		{ hull: 'helios', callsign: 'HELIOS-3', color: '#ff8a5c', blurb: 'Twin-nacelle clipper' },
		{ hull: 'aegis', callsign: 'AEGIS-4', color: '#4fe3a5', blurb: 'Armored hex cruiser' },
	];
</script>

<main class="setup flex min-h-dvh items-center justify-center overflow-x-hidden p-4">
	<Card class="w-full max-w-3xl p-5 sm:p-8">
		<header class="text-center">
			<Badge variant="outline" class="font-mono tracking-[0.14em]">MISSION BRIEFING</Badge>
			<h1 class="mt-3 font-display text-4xl font-bold tracking-wide sm:text-5xl">SPACE MONOPOLY</h1>
			<p class="mt-2 font-mono text-xs tracking-[0.14em] text-muted-foreground">
				ORBITAL FLIGHT DECK · CASSINI TELEMETRY · 28-SECTOR RING
			</p>
		</header>

		<section class="mt-6" aria-label="Fleet size">
			<p class="micro mb-2">FLEET SIZE</p>
			<div class="flex flex-wrap gap-2" role="group" aria-label="Number of players">
				{#each [2, 3, 4] as n (n)}
					<Button
						variant={playerCount === n ? 'default' : 'outline'}
						class="min-h-11 flex-1"
						aria-pressed={playerCount === n}
						data-testid="player-count-{n}"
						onclick={() => (playerCount = n as 2 | 3 | 4)}
					>
						{n} PLAYERS
					</Button>
				{/each}
			</div>
		</section>

		<section class="mt-6" aria-label="Fleet configuration">
			<p class="micro mb-2">FLEET CONFIGURATION</p>
			<ul class="grid grid-cols-2 gap-2 sm:grid-cols-4">
				{#each FLEET.slice(0, playerCount) as ship (ship.hull)}
					<li class="seat flex flex-col items-center gap-1 border border-border rounded-md p-3 text-center">
						<span class="inline-flex h-10 w-10"><ShipToken hull={ship.hull} color={ship.color} label={ship.callsign} /></span>
						<span class="font-display text-xs font-semibold">{ship.callsign}</span>
						<span class="font-mono text-[10px] text-muted-foreground">{ship.blurb}</span>
					</li>
				{/each}
			</ul>
		</section>

		<p class="mt-5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
			Roll 2d6, loop the 28-sector ring, warp through Wormhole Alpha and Beta, and survive the Black Hole.
			Earth pays +200 CR every pass.
		</p>

		<Button size="lg" class="mt-6 min-h-12 w-full text-base" data-testid="launch-mission" onclick={() => onLaunch(playerCount)}>
			LAUNCH MISSION
		</Button>
	</Card>
</main>

<style>
	.setup {
		background:
			radial-gradient(ellipse 60% 45% at 50% -10%, rgba(143, 123, 255, 0.18), transparent 60%),
			radial-gradient(ellipse 50% 40% at 50% 115%, rgba(75, 225, 255, 0.12), transparent 60%),
			var(--background);
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 0.65rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
</style>
