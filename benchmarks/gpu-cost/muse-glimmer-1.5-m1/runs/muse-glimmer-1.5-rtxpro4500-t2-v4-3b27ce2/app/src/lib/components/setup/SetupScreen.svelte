<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';

	interface Props {
		onLaunch: (count: 2 | 3 | 4) => void;
	}
	const { onLaunch }: Props = $props();
	let count = $state<2 | 3 | 4>(2);

	const fleets = [
		{ name: 'Vanguard', role: 'Delta-wing interceptor', color: '#4be1ff' },
		{ name: 'Cassini', role: 'Dish-array probe', color: '#4fe3a5' },
		{ name: 'Helios', role: 'Twin-nacelle clipper', color: '#ffb84d' },
		{ name: 'Aegis', role: 'Armored hexagonal cruiser', color: '#8f7bff' }
	];
</script>

<main class="setup flex min-h-dvh flex-col items-center justify-center gap-5 overflow-x-hidden p-4">
	<header class="text-center">
		<p class="font-mono text-[11px] tracking-[0.3em] text-[var(--signal-ion)]">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1 class="text-4xl font-bold tracking-tight sm:text-5xl">SPACE MONOPOLY</h1>
		<p class="mt-2 text-sm text-muted-foreground">Mission Briefing &amp; Fleet Configuration — 28 sectors, one Earth grant, no safe wormholes.</p>
	</header>

	<Card class="w-full max-w-2xl">
		<CardHeader>
			<CardTitle>Fleet Seats</CardTitle>
			<CardDescription>Choose how many commanders take the hotseat. Ships start at Earth with 1,500 CR.</CardDescription>
		</CardHeader>
		<CardContent class="flex flex-col gap-4">
			<div class="flex gap-2" role="group" aria-label="Player count">
				{#each [2, 3, 4] as n (n)}
					<Button
						class="min-h-11 flex-1"
						variant={count === n ? 'default' : 'outline'}
						aria-pressed={count === n}
						onclick={() => (count = n as 2 | 3 | 4)}
					>
						{n} Players
					</Button>
				{/each}
			</div>
			<div class="grid gap-2 sm:grid-cols-2">
				{#each fleets.slice(0, count) as fleet (fleet.name)}
					<div class="flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2.5">
						<span class="h-3.5 w-3.5 rounded-full" style="background: {fleet.color}" aria-hidden="true"></span>
						<div>
							<p class="text-sm font-semibold">{fleet.name}</p>
							<p class="text-xs text-muted-foreground">{fleet.role}</p>
						</div>
						<Badge variant="secondary" class="ml-auto">HUMAN</Badge>
					</div>
				{/each}
			</div>
			<Button class="min-h-12 w-full text-base" onclick={() => onLaunch(count)} data-testid="launch-mission">
				LAUNCH MISSION
			</Button>
		</CardContent>
	</Card>
</main>

<style>
	.setup { background: radial-gradient(ellipse at 50% -10%, #12233f 0%, var(--background) 55%); }
</style>
