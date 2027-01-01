<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { HULL_LABEL, HULL_ORDER } from "$lib/engine/types";

	import { PLAYER_COLORS } from "$lib/player-colors";

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="flex min-h-dvh items-center justify-center overflow-x-hidden p-4 sm:p-6" style="background:radial-gradient(60rem 30rem at 50% -10%, rgba(75,225,255,.12), transparent 60%), var(--background)">
	<Card class="w-full max-w-2xl" style="box-shadow:0 24px 60px rgba(0,0,0,.6), inset 0 1px 0 rgba(233,238,251,.08)">
		<CardHeader class="space-y-2 text-center">
			<Badge class="mx-auto w-fit font-mono tracking-[0.2em]">MISSION BRIEFING · FLEET CONFIGURATION</Badge>
			<CardTitle class="font-display text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</CardTitle>
			<CardDescription class="font-mono text-xs tracking-[0.18em] sm:text-sm">
				28 SECTORS · WORMHOLES · BLACK HOLE · EARTH GRANT +200 CR
			</CardDescription>
		</CardHeader>
		<CardContent class="space-y-5">
			<div>
				<p class="mb-2 font-mono text-[11px] tracking-[0.18em] text-muted-foreground">COMMANDERS IN THE HOTSEAT</p>
				<div class="grid grid-cols-3 gap-2">
					{#each [2, 3, 4] as n (n)}
						<Button
							class="min-h-11 px-1 font-mono text-sm font-bold sm:text-lg"
							variant={playerCount === n ? "default" : "outline"}
							aria-pressed={playerCount === n}
							onclick={() => (playerCount = n as 2 | 3 | 4)}
						>
							{n} PLAYERS
						</Button>
					{/each}
				</div>
			</div>

			<div class="grid gap-2 sm:grid-cols-2">
				{#each HULL_ORDER.slice(0, playerCount) as hull, i (hull)}
					<div class="flex items-center gap-3 rounded-lg border border-border p-3" style="background:var(--surface-elevated)">
						<ShipToken {hull} color={PLAYER_COLORS[i] ?? "#4be1ff"} size={40} />
						<div>
							<p class="font-display font-bold" style="color:{PLAYER_COLORS[i]}">{HULL_LABEL[hull]}</p>
							<p class="font-mono text-[11px] text-muted-foreground">SEAT {i + 1} · 1,500 CR · EARTH</p>
						</div>
					</div>
				{/each}
			</div>

			<p class="text-center text-sm leading-relaxed text-muted-foreground">
				Roll the 3D dice, fly your ship sector by sector, warp through the wormholes, and avoid the Event Horizon.
				Landing on Earth pays <span class="font-mono font-bold text-signal-mint" style="color:var(--signal-mint)">+200 CR</span>.
			</p>

			<Button class="min-h-14 w-full text-lg font-bold tracking-[0.14em]" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
		</CardContent>
	</Card>
</main>
