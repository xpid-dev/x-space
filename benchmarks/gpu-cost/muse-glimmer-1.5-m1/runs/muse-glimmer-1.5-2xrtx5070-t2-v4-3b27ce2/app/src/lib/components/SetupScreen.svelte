<script lang="ts">
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import { ROSTER } from "$lib/engine/game.js";
	import ShipToken from "./board/ShipToken.svelte";

	interface Props {
		onLaunch: (playerCount: 2 | 3 | 4) => void;
	}

	let { onLaunch }: Props = $props();
	let playerCount: 2 | 3 | 4 = $state(2);
</script>

<main class="setup flex min-h-dvh flex-col items-center justify-center gap-6 overflow-x-hidden p-4 sm:p-8">
	<header class="text-center">
		<p class="font-mono text-xs tracking-[0.3em] text-signal-ion">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1 class="font-display text-4xl font-bold tracking-wide sm:text-6xl">SPACE MONOPOLY</h1>
		<p class="mt-2 font-mono text-xs tracking-widest text-muted-foreground sm:text-sm">
			MISSION BRIEFING &amp; FLEET CONFIGURATION
		</p>
	</header>

	<Card class="w-full max-w-2xl border-border-strong bg-card">
		<CardHeader>
			<CardTitle class="font-display tracking-wide">FLEET SIZE</CardTitle>
		</CardHeader>
		<CardContent class="flex flex-col gap-5">
			<div class="grid grid-cols-3 gap-2" role="group" aria-label="Player count">
				{#each [2, 3, 4] as count (count)}
					<Button
						type="button"
						variant={playerCount === count ? "default" : "outline"}
						class="min-h-11 font-mono"
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count as 2 | 3 | 4)}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>
			<ul class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				{#each ROSTER.slice(0, playerCount) as entry, i (entry.name)}
					<li class="seat" style="--livery: {entry.livery}">
						<div class="seat-token">
							<ShipToken hull={entry.hull} livery={entry.livery} name={entry.name} playerId="preview-{i + 1}" displayPosition={0} active={false} trapped={false} />
						</div>
						<p class="font-display text-sm font-bold">{entry.name}</p>
						<p class="font-mono text-xs text-muted-foreground">{entry.hull.toUpperCase()}</p>
					</li>
				{/each}
			</ul>
			<p class="font-mono text-xs leading-relaxed text-muted-foreground">
				28 SECTORS · EARTH GRANT +200 CR · WORMHOLES WARP +14 · BLACK HOLE TRAPS AT SECTOR 14 — ROLL
				DOUBLES OR BURN 50 CR FUEL TO ESCAPE.
			</p>
			<Button type="button" class="min-h-12 w-full font-display text-base font-bold tracking-widest" onclick={() => onLaunch(playerCount)} data-action="launch">
				LAUNCH MISSION
			</Button>
		</CardContent>
	</Card>
</main>

<style>
	.setup {
		background:
			radial-gradient(ellipse 60% 45% at 50% 0%, rgba(75, 225, 255, 0.09), transparent 70%),
			radial-gradient(ellipse 50% 40% at 85% 90%, rgba(143, 123, 255, 0.08), transparent 70%),
			var(--background);
	}
	.seat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 10px 6px;
		border: 1px solid var(--border);
		border-left: 3px solid var(--livery);
		border-radius: 6px;
		background: var(--surface-elevated);
	}
	.seat-token {
		width: 40px;
		height: 40px;
	}
</style>
