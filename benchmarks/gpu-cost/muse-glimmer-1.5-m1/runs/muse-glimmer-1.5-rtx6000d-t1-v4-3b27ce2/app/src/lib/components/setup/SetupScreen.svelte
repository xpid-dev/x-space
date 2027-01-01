<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import type { HullId } from '$lib/engine/types';
	import ShipToken from '../board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let count = $state<2 | 3 | 4>(2);

	const ROSTER: Array<{ hull: HullId; color: string; role: string }> = [
		{ hull: 'vanguard', color: '#4be1ff', role: 'Delta-wing interceptor' },
		{ hull: 'cassini', color: '#ffb84d', role: 'Dish-array deep-space probe' },
		{ hull: 'helios', color: '#4fe3a5', role: 'Twin-nacelle solar clipper' },
		{ hull: 'aegis', color: '#ff7a59', role: 'Armored hexagonal cruiser' },
	];
</script>

<main class="flex min-h-dvh items-center justify-center overflow-y-auto p-4 sm:p-6">
	<div class="w-full max-w-3xl">
		<header class="mb-4 text-center sm:mb-6">
			<p class="font-mono text-[11px] tracking-[0.3em] text-[var(--signal-ion)]">
				CASSINI TELEMETRY · HOTSEAT PROTOCOL
			</p>
			<h1 class="mt-1 font-display text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</h1>
			<p class="mt-1 font-mono text-xs text-[var(--muted-foreground)] sm:text-sm">
				Mission Briefing &amp; Fleet Configuration — 28 sectors · 2–4 commanders · first to dominate the
				ring
			</p>
		</header>

		<Card class="border-[var(--border-strong)] bg-[var(--card)] shadow-[0_20px_50px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(233,238,251,0.08)]">
			<CardHeader>
				<CardTitle class="font-display text-lg">Fleet Seats</CardTitle>
				<CardDescription>
					Choose how many commanders take the helm. Each fleet starts at Earth with 1,500 CR.
				</CardDescription>
			</CardHeader>
			<CardContent class="flex flex-col gap-4">
				<div class="flex gap-2" role="group" aria-label="Player count">
					{#each [2, 3, 4] as n (n)}
						<Button
							variant={count === n ? 'default' : 'outline'}
							class="min-h-11 flex-1 {count === n
								? 'bg-[var(--signal-ion)] font-bold text-[var(--primary-foreground)]'
								: ''}"
							aria-pressed={count === n}
							onclick={() => (count = n as 2 | 3 | 4)}
						>
							{n} PLAYERS
						</Button>
					{/each}
				</div>

				<div class="grid gap-2 sm:grid-cols-2">
					{#each ROSTER.slice(0, count) as seat, i (seat.hull)}
						<div
							class="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-3"
						>
							<span class="inline-flex h-10 w-10 shrink-0 overflow-hidden">
								<ShipToken
									id={i}
									hull={seat.hull}
									color={seat.color}
									name="{seat.hull.toUpperCase()}-{i + 1}"
									position={0}
								/>
							</span>
							<div class="min-w-0">
								<p class="font-display text-sm font-semibold" style="color: {seat.color}">
									{seat.hull.toUpperCase()}-{i + 1}
								</p>
								<p class="font-mono text-[11px] text-[var(--muted-foreground)]">{seat.role}</p>
							</div>
							<Badge variant="secondary" class="ml-auto shrink-0">HUMAN</Badge>
						</div>
					{/each}
				</div>

				<p class="font-mono text-[11px] leading-5 text-[var(--muted-foreground)]">
					ROLL to advance clockwise. Pass Earth for +200 CR. Wormholes warp you 14 sectors. Landing
					on the Black Hole traps your ship — escape on doubles or burn 50 CR of fuel.
				</p>

				<Button
					size="lg"
					class="min-h-12 w-full bg-[var(--signal-ion)] text-base font-bold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
					onclick={() => onLaunch(count)}
				>
					LAUNCH MISSION
				</Button>
			</CardContent>
		</Card>
	</div>
</main>
