<script lang="ts">
	import ShipGlyph from "$lib/components/board/ShipGlyph.svelte";
	import { HULL_IDS, HULL_NAMES } from "$lib/engine/types";
	import { store } from "$lib/stores/game.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";

	const LIVERY: readonly string[] = ["#4be1ff", "#ffb84d", "#4fe3a5", "#ff5c77"];
	const DEFAULT_NAMES: readonly string[] = ["Vanguard-1", "Cassini-2", "Helios-3", "Aegis-4"];
	let playerCount: 2 | 3 | 4 = $state(2);
</script>

<main class="setup flex min-h-dvh items-center justify-center overflow-y-auto p-4 sm:p-6">
	<div class="w-full max-w-3xl">
		<header class="mb-6 text-center">
			<p class="font-mono text-[11px] tracking-[0.35em] text-signal-ion" style="color: var(--signal-ion)">
				ORBITAL FLIGHT DECK · CASSINI TELEMETRY
			</p>
			<h1 class="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</h1>
			<p class="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
				Mission Briefing &amp; Fleet Configuration — command a starship around the 28-sector ring.
				Pass Earth for <span class="text-signal-mint" style="color: var(--signal-mint)">+200 CR</span>,
				ride the wormholes, and don't end up in the Black Hole.
			</p>
		</header>

		<Card.Root class="p-4 sm:p-6">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 class="text-base font-bold tracking-wide">FLEET SIZE</h2>
				<Badge variant="outline" class="font-mono">HOTSEAT · 2–4 COMMANDERS</Badge>
			</div>
			<div class="mt-3 flex w-full min-w-0 gap-2" role="group" aria-label="Number of players">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? "default" : "outline"}
						size="lg"
						class="min-h-11 min-w-0 flex-1 px-2 sm:px-6"
						data-testid="player-count-{count}"
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count as 2 | 3 | 4)}
					>
						{count} Players
					</Button>
				{/each}
			</div>

			<h2 class="mt-6 text-base font-bold tracking-wide">FLEET SEATS</h2>
			<ul class="mt-3 grid gap-3 sm:grid-cols-2">
				{#each HULL_IDS.slice(0, playerCount) as hull, i (hull)}
					<li class="flex items-center gap-3 rounded-lg border border-border bg-secondary/50 p-3">
						<span class="h-11 w-11 flex-none"><ShipGlyph {hull} color={LIVERY[i] ?? '#4be1ff'} /></span>
						<span class="min-w-0">
							<span class="block font-bold" style="color: {LIVERY[i]}">{DEFAULT_NAMES[i]}</span>
							<span class="block font-mono text-xs text-muted-foreground">{HULL_NAMES[hull]} · SEAT {i + 1} · 1,500 CR</span>
						</span>
					</li>
				{/each}
			</ul>

			<Button
				data-testid="launch-mission"
				size="lg"
				class="mt-6 min-h-12 w-full text-base font-bold tracking-[0.15em]"
				onclick={() => store.start(playerCount)}
			>
				LAUNCH MISSION
			</Button>
		</Card.Root>

		<p class="mt-4 text-center font-mono text-[11px] tracking-[0.15em] text-micro-foreground" style="color: var(--micro-foreground)">
			28 SECTORS · WORMHOLES 07 ↔ 21 · BLACK HOLE 14 · EARTH GRANT +200 CR
		</p>
	</div>
</main>

<style>
	.setup {
		background:
			radial-gradient(ellipse 80% 60% at 50% 20%, rgba(143, 123, 255, 0.12), transparent 60%),
			radial-gradient(ellipse 50% 40% at 15% 90%, rgba(75, 225, 255, 0.07), transparent 55%),
			var(--background);
	}
</style>
