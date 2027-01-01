<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import type { PlayerCount } from "$lib/engine/types";

	let { playerCount, onPlayerCount, onLaunch }: {
		playerCount: PlayerCount;
		onPlayerCount: (count: PlayerCount) => void;
		onLaunch: () => void;
	} = $props();

	const FLEET = [
		{ name: "Vanguard", hull: "vanguard" as const, color: "#4be1ff" },
		{ name: "Cassini", hull: "cassini" as const, color: "#4fe3a5" },
		{ name: "Helios", hull: "helios" as const, color: "#ffb84d" },
		{ name: "Aegis", hull: "aegis" as const, color: "#8f7bff" },
	];
</script>

<main class="flex min-h-dvh items-center justify-center overflow-x-hidden p-4 sm:p-6">
	<div class="w-full max-w-3xl">
		<header class="mb-5 text-center">
			<p class="font-mono text-[11px] tracking-[0.3em] text-muted-foreground">
				CASSINI TELEMETRY · SECTOR RING 28
			</p>
			<h1 class="font-display text-4xl font-bold tracking-[0.08em] sm:text-5xl">SPACE MONOPOLY</h1>
			<p class="mt-2 font-mono text-xs tracking-[0.14em] text-muted-foreground">
				MISSION BRIEFING &amp; FLEET CONFIGURATION
			</p>
		</header>

		<Card class="p-4 sm:p-6">
			<h2 class="font-display text-sm font-bold tracking-[0.14em]">FLEET SIZE</h2>
			<div class="mt-3 flex flex-wrap gap-2" role="group" aria-label="Number of players">
				{#each [2, 3, 4] as count (count)}
					<Button
						type="button"
						variant={playerCount === count ? "default" : "secondary"}
						class="min-h-11 min-w-11 flex-1 px-4 font-display font-bold"
						aria-pressed={playerCount === count}
						onclick={() => onPlayerCount(count as PlayerCount)}
					>
						{count} Players
					</Button>
				{/each}
			</div>

			<h2 class="mt-6 font-display text-sm font-bold tracking-[0.14em]">DEPLOYED FLEET</h2>
			<ul class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
				{#each FLEET.slice(0, playerCount) as ship (ship.hull)}
					<li class="flex flex-col items-center gap-2 rounded-md border border-border bg-background/50 px-2 py-3">
						<div class="h-9 w-9"><ShipToken hull={ship.hull} color={ship.color} size={36} /></div>
						<span class="font-display text-xs font-semibold tracking-wide">{ship.name}</span>
						<span class="h-1.5 w-8 rounded-full" style="background: {ship.color}"></span>
					</li>
				{/each}
			</ul>

			<p class="mt-5 font-mono text-[11px] leading-relaxed text-muted-foreground">
				Loop the 28-sector ring from Earth. Warp through Wormhole Alpha and Beta, dodge the Black
				Hole at Sector 14, and collect the +200 CR Mission Grant every time you pass Earth.
			</p>

			<Button
				type="button"
				class="mt-5 min-h-12 w-full font-display text-base font-bold tracking-[0.2em]"
				onclick={onLaunch}
			>
				LAUNCH MISSION
			</Button>
		</Card>
	</div>
</main>
