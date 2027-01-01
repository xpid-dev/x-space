<script lang="ts">
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "$lib/components/ui/card";
	import type { HullClass } from "$lib/engine/types";

	interface Props {
		onLaunch: (playerCount: number) => void;
	}

	let { onLaunch }: Props = $props();

	const SEATS: { hull: HullClass; callsign: string; livery: string; blurb: string }[] = [
		{ hull: "vanguard", callsign: "VANGUARD-1", livery: "#4be1ff", blurb: "Delta-wing interceptor" },
		{ hull: "cassini", callsign: "CASSINI-2", livery: "#ffb84d", blurb: "Dish-array deep-space probe" },
		{ hull: "helios", callsign: "HELIOS-3", livery: "#4fe3a5", blurb: "Twin-nacelle solar clipper" },
		{ hull: "aegis", callsign: "AEGIS-4", livery: "#c59bff", blurb: "Armored hexagonal cruiser" },
	];

	let playerCount = $state(2);
</script>

<main class="setup flex h-[100dvh] flex-col items-center justify-center gap-5 overflow-y-auto p-4 sm:p-8">
	<header class="text-center">
		<p class="font-mono text-[11px] uppercase tracking-[0.3em] text-signal-ion">Cassini Telemetry // Orbital Flight Deck</p>
		<h1 class="font-display text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</h1>
		<p class="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
			Mission Briefing &amp; Fleet Configuration
		</p>
	</header>

	<Card class="w-full max-w-3xl border-border-strong bg-card">
		<CardHeader>
			<CardTitle class="font-display">Select Fleet Size</CardTitle>
			<CardDescription>2–4 commanders, hotseat. Every ship starts at Earth with 1,500 CR.</CardDescription>
		</CardHeader>
		<CardContent class="flex flex-col gap-5">
			<div class="flex flex-wrap gap-2" role="group" aria-label="Player count">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? "default" : "outline"}
						class="min-h-11 flex-1 font-display font-bold tracking-widest sm:flex-none sm:px-8"
						aria-pressed={playerCount === count}
						data-testid="player-count-{count}"
						onclick={() => (playerCount = count)}
					>
						{count} Players
					</Button>
				{/each}
			</div>

			<ul class="grid gap-3 sm:grid-cols-2" aria-label="Fleet seats">
				{#each SEATS.slice(0, playerCount) as seat (seat.hull)}
					<li class="flex items-center gap-3 rounded-lg border border-border bg-surface-elevated p-3">
						<ShipToken hull={seat.hull} livery={seat.livery} label={seat.callsign} size={40} />
						<div class="min-w-0">
							<p class="font-display font-bold tracking-wide">{seat.callsign}</p>
							<p class="font-mono text-[11px] text-muted-foreground">{seat.blurb}</p>
						<p class="mt-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-micro-foreground">
							<span class="inline-block h-2.5 w-2.5 rounded-full border border-black/40" style="background:{seat.livery}" aria-hidden="true"></span>
							Livery {seat.livery}
						</p>
						</div>
						<Badge variant="secondary" class="ml-auto shrink-0 font-mono text-[10px]">Human</Badge>
					</li>
				{/each}
			</ul>

			<p class="font-mono text-[11px] leading-relaxed text-muted-foreground">
				Roll the 3D dice, fly the 28-sector ring, warp through the twin wormholes, and avoid the Black Hole at Sector 14.
				Passing Earth grants +200 CR. Roll doubles — or burn 50 CR of thruster fuel — to escape the Event Horizon.
			</p>

			<Button
				class="min-h-12 w-full font-display text-base font-bold tracking-[0.2em]"
				data-testid="launch-mission"
				onclick={() => onLaunch(playerCount)}
			>
				LAUNCH MISSION
			</Button>
		</CardContent>
	</Card>
</main>

<style>
	.setup {
		background:
			radial-gradient(circle at 20% 20%, rgba(75, 225, 255, 0.07), transparent 45%),
			radial-gradient(circle at 80% 80%, rgba(143, 123, 255, 0.07), transparent 45%),
			var(--background);
	}
</style>
