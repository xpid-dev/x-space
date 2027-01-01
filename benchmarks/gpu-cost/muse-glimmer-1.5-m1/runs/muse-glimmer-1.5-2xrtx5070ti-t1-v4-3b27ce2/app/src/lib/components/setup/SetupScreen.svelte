<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { FLEET } from '$lib/components/board/fleet';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import type { PlayerCount } from '$lib/engine/types';

	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();
	let playerCount: PlayerCount = $state(2);
</script>

<main class="screen-enter mx-auto flex min-h-dvh w-full max-w-5xl flex-col items-center justify-center gap-5 px-4 py-6 sm:gap-6">
	<header class="text-center">
		<p class="font-mono text-[11px] uppercase tracking-[0.3em] text-[var(--signal-ion)]">
			Orbital Flight Deck · Cassini Telemetry
		</p>
		<h1 class="mt-2 text-4xl font-bold tracking-tight sm:text-6xl">SPACE MONOPOLY</h1>
		<p class="mt-2 max-w-xl text-sm text-muted-foreground sm:text-base">
			Command 2–4 starships around the 28-sector ring. Pass Earth for grants, warp the twin
			wormholes, and don't fall into the Black Hole at Sector 14.
		</p>
	</header>

	<Card class="w-full max-w-2xl border-[var(--border-strong)]">
		<CardHeader>
			<CardTitle class="tracking-wide">MISSION BRIEFING &amp; FLEET CONFIGURATION</CardTitle>
			<CardDescription>Select your fleet size, then launch. Names and hull liveries are fixed for this sortie.</CardDescription>
		</CardHeader>
		<CardContent class="space-y-5">
			<div>
				<p class="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-micro-foreground">
					Fleet Size
				</p>
				<div class="grid grid-cols-3 gap-2">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={playerCount === count ? 'default' : 'outline'}
							class="min-h-[44px] text-base font-bold"
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count as PlayerCount)}
						>
							{count} PILOTS
						</Button>
					{/each}
				</div>
			</div>

			<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
				{#each FLEET as hull, i (hull.name)}
					<div
						class="flex flex-col items-center gap-1 rounded-lg border p-3 {i < playerCount
							? 'border-[var(--border-strong)] bg-[var(--surface-elevated)]'
							: 'border-[var(--border)] bg-black/20'}"
					>
						<div class="h-9 w-9" style="color: {hull.color}">
							<ShipToken playerId={i} />
						</div>
						<p class="text-xs font-semibold {i < playerCount ? '' : 'text-muted-foreground'}">{hull.name}</p>
						<Badge variant={i < playerCount ? 'secondary' : 'outline'} class="font-mono text-[10px]">SEAT {i + 1}</Badge>
					</div>
				{/each}
			</div>

			<div class="grid gap-2 text-sm sm:grid-cols-3">
				<div class="rounded-md border border-[var(--border)] bg-black/20 p-3">
					<p class="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--corner-earth)]">Earth · 00</p>
					<p class="mt-1 text-muted-foreground">Pass or land to collect a +200 CR Mission Grant.</p>
				</div>
				<div class="rounded-md border border-[var(--border)] bg-black/20 p-3">
					<p class="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--signal-violet)]">Wormholes · 07 / 21</p>
					<p class="mt-1 text-muted-foreground">Land to warp 14 sectors forward to the twin portal.</p>
				</div>
				<div class="rounded-md border border-[var(--border)] bg-black/20 p-3">
					<p class="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--signal-crimson)]">Black Hole · 14</p>
					<p class="mt-1 text-muted-foreground">Escape with doubles, 50 CR fuel, or auto-pay on turn 3.</p>
				</div>
			</div>

			<Button
				size="lg"
				class="min-h-[52px] w-full text-lg font-bold tracking-[0.18em]"
				onclick={() => onLaunch(playerCount)}
			>
				LAUNCH MISSION
			</Button>
		</CardContent>
	</Card>
</main>
