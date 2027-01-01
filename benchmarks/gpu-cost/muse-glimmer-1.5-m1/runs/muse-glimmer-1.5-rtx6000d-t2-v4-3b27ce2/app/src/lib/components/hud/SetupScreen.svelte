<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import ShipToken from "../board/ShipToken.svelte";
	import { FLEET } from "../board/fleet";

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup">
	<div class="setup-inner">
		<header class="text-center">
			<p class="micro-label">Cassini Telemetry // Orbital Operations</p>
			<h1 class="title">SPACE MONOPOLY</h1>
			<p class="subtitle">Mission Briefing &amp; Fleet Configuration</p>
		</header>

		<div class="setup-card">
		<Card>
			<p class="micro-label mb-2">Fleet Size</p>
			<div class="flex gap-2" role="group" aria-label="Number of players">
				{#each [2, 3, 4] as count (count)}
					<Button
						class="min-h-[44px] flex-1 px-4 font-mono"
						variant={playerCount === count ? "default" : "secondary"}
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count as 2 | 3 | 4)}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>

			<p class="micro-label mt-5 mb-2">Fleet Seats</p>
			<div class="grid gap-2 sm:grid-cols-2">
				{#each FLEET as spec, id (id)}
					<div
						class="seat flex min-h-[44px] items-center gap-3 rounded-md border px-3 py-2 {id < playerCount
							? 'border-primary bg-primary/10'
							: 'border-border'}"
					>
						<span class="inline-grid h-9 w-9 place-items-center">
							<ShipToken playerId={id} position={0} />
						</span>
						<div class="min-w-0">
							<p class="font-bold leading-tight" style="color: {spec.color}">{spec.name}-{id + 1}</p>
							<p class="font-mono text-xs text-muted-foreground">{spec.hull.toUpperCase()} HULL</p>
						</div>
						<Badge variant={id < playerCount ? "secondary" : "outline"} class="ml-auto font-mono">
							{id < playerCount ? "HUMAN" : "STANDBY"}
						</Badge>
					</div>
				{/each}
			</div>

			<Button class="mt-6 min-h-[44px] w-full text-base font-bold tracking-widest" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
		</Card>
		</div>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 1rem;
		box-sizing: border-box;
		background:
			radial-gradient(circle at 20% 15%, rgba(143, 123, 255, 0.14), transparent 40%),
			radial-gradient(circle at 85% 85%, rgba(75, 225, 255, 0.1), transparent 40%),
			#060a13;
	}
	.setup-inner {
		width: min(100%, 42rem);
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}
	.title {
		font-family: "Chakra Petch", sans-serif;
		font-size: clamp(2rem, 8vw, 3.5rem);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: #e9eefb;
		line-height: 1.05;
	}
	.subtitle {
		margin-top: 0.35rem;
		font-family: "Spline Sans Mono", monospace;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #4be1ff;
		font-size: 0.8rem;
	}
	.setup-card :global(.rounded-xl) {
		padding: 1.25rem;
		background: linear-gradient(180deg, #111b2f, #0a101d);
	}
	.micro-label {
		font-family: "Spline Sans Mono", monospace;
		font-size: 0.65rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #8493ad;
	}
</style>
