<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { HULL_CATALOG } from "$lib/hullCatalog";
	import ShipToken from "./board/ShipToken.svelte";

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();

	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup">
	<div class="frame">
		<header class="title-block">
			<div class="micro">Orbital Flight Deck · Cassini Telemetry</div>
			<h1>SPACE MONOPOLY</h1>
			<p class="subtitle">Mission Briefing &amp; Fleet Configuration</p>
		</header>

		<section class="panel" aria-labelledby="fleet-heading">
			<h2 id="fleet-heading" class="micro">Fleet Seats</h2>
			<div class="count-row" role="group" aria-label="Player count">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? "default" : "outline"}
						class="count-btn h-11 min-h-11 w-20"
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count as 2 | 3 | 4)}
					>
						{count}P
					</Button>
				{/each}
			</div>
			<div class="fleet-grid">
				{#each HULL_CATALOG.slice(0, playerCount) as entry (entry.hull)}
					<Card class="seat">
						<div class="seat-token">
							<ShipToken
								hull={entry.hull}
								livery={entry.livery}
								playerIndex={HULL_CATALOG.indexOf(entry)}
								position={0}
							/>
						</div>
						<div class="seat-name">{entry.hull}</div>
						<Badge variant="secondary">SEAT {HULL_CATALOG.indexOf(entry) + 1}</Badge>
					</Card>
				{/each}
			</div>
		</section>

		<section class="panel briefing" aria-label="Mission briefing">
			<p>
				Loop the 28-sector ring, warp through Wormholes Alpha &amp; Beta, and escape the
				Event Horizon. Earth grants <strong>+200 CR</strong> every pass. Trapped ships roll
				doubles or burn <strong>50 CR</strong> of thruster fuel.
			</p>
		</section>

		<Button class="launch h-12 min-h-12 w-full text-lg" onclick={() => onLaunch(playerCount)}>
			LAUNCH MISSION
		</Button>
	</div>
</main>

<style>
	.setup {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100dvh;
		padding: 1rem;
		background:
			radial-gradient(circle at 50% 20%, rgba(143, 123, 255, 0.12), transparent 55%),
			var(--background);
	}
	.frame {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: min(40rem, 100%);
	}
	.title-block {
		text-align: center;
	}
	h1 {
		margin: 0.25rem 0;
		font-family: var(--font-display);
		font-size: clamp(2rem, 8vw, 3.5rem);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}
	.subtitle {
		margin: 0;
		color: var(--signal-ion);
		letter-spacing: 0.06em;
	}
	.panel {
		border: 1px solid var(--border-strong);
		border-radius: 0.5rem;
		background: var(--card);
		padding: 1rem;
	}
	.count-row {
		display: flex;
		gap: 0.5rem;
		margin: 0.75rem 0 1rem;
	}
	.fleet-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 0.75rem;
	}
	:global(.seat) {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.4rem;
		padding: 0.75rem;
	}
	.seat-token {
		width: 48px;
		height: 48px;
	}
	.seat-name {
		font-weight: 700;
	}
	.briefing p {
		margin: 0;
		line-height: 1.55;
		color: var(--muted-foreground);
	}
	.briefing strong {
		color: var(--signal-mint);
	}
	:global(.launch) {
		background: var(--signal-ion);
		color: #03121a;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
</style>
