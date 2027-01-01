<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { FLEET } from "$lib/engine/game";
	import ShipArt from "./board/ShipArt.svelte";

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup" aria-label="Mission Briefing and Fleet Configuration">
	<div class="setup__frame">
		<header class="setup__header">
			<p class="setup__eyebrow font-mono">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1 class="setup__title">SPACE MONOPOLY</h1>
			<p class="setup__subtitle">Mission Briefing &amp; Fleet Configuration — 28-sector hotseat campaign</p>
		</header>

		<Card class="setup__card">
			<CardHeader>
				<CardTitle>Fleet Seats</CardTitle>
				<CardDescription>Choose 2–4 commanders. Ships start docked at Earth (Sector 00) with 1,500 CR.</CardDescription>
			</CardHeader>
			<CardContent class="setup__content">
				<div class="setup__counts" role="group" aria-label="Number of players">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={playerCount === count ? "default" : "secondary"}
							class="setup__count min-h-11"
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count as 2 | 3 | 4)}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>

				<ul class="setup__seats">
					{#each FLEET.slice(0, playerCount) as fleet, i (fleet.hull)}
						<li class="setup__seat">
							<ShipArt hull={fleet.hull} color={fleet.livery} size={44} />
							<div>
								<p class="setup__callsign" style="color: {fleet.livery}">{fleet.name}</p>
								<p class="setup__hull font-mono">SEAT {i + 1} · {fleet.hull.toUpperCase()} CLASS · HUMAN</p>
							</div>
							<Badge variant="outline" class="font-mono" style="border-color: {fleet.livery}; color: {fleet.livery}">
								1,500 CR
							</Badge>
						</li>
					{/each}
				</ul>

				<section class="setup__brief font-mono" aria-label="Mission briefing">
					<p>ROLL DICE → fly sector by sector. Passing Earth pays <strong>+200 CR</strong>.</p>
					<p>WORMHOLES warp 14 sectors (Beta passes Earth). LAND on Sector 14 and the Black Hole traps you — roll doubles or burn 50 CR fuel.</p>
					<p>Economy, cards and Speed Modifiers arrive in later milestones.</p>
				</section>

				<Button class="setup__launch min-h-12 w-full text-base font-bold tracking-[0.2em]" onclick={() => onLaunch(playerCount)}>
					LAUNCH MISSION
				</Button>
			</CardContent>
		</Card>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
		background:
			radial-gradient(circle at 50% 18%, rgb(75 225 255 / 0.08), transparent 50%),
			radial-gradient(circle at 85% 85%, rgb(143 123 255 / 0.08), transparent 45%),
			var(--background);
	}
	.setup__frame {
		width: min(720px, 100%);
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.setup__header { text-align: center; }
	.setup__eyebrow {
		font-size: 0.68rem;
		letter-spacing: 0.28em;
		color: var(--signal-ion);
	}
	.setup__title {
		font-family: var(--font-display);
		font-size: clamp(2.2rem, 8vw, 3.6rem);
		font-weight: 700;
		letter-spacing: 0.08em;
		line-height: 1.05;
	}
	.setup__subtitle {
		margin-top: 6px;
		color: var(--muted-foreground);
		font-size: 0.9rem;
	}
	:global(.setup__content) {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.setup__counts {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}
	.setup__seats {
		display: grid;
		gap: 8px;
	}
	.setup__seat {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 12px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-elevated);
	}
	.setup__callsign { font-weight: 700; letter-spacing: 0.1em; }
	.setup__hull {
		font-size: 0.64rem;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
	}
	.setup__brief {
		font-size: 0.72rem;
		line-height: 1.7;
		color: var(--muted-foreground);
		border: 1px dashed var(--border-strong);
		border-radius: 8px;
		padding: 10px 12px;
	}
	.setup__brief strong { color: var(--signal-mint); }
	:global(.setup__launch) { background: var(--signal-ion); color: var(--primary-foreground); }
</style>
