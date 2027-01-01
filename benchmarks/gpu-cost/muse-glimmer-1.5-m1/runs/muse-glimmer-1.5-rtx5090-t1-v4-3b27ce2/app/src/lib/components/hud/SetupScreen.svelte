<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { Badge } from '$lib/components/ui/badge/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Card } from '$lib/components/ui/card/index.js';
	import { FLEET_ROSTER, STARTING_CREDITS } from '$lib/engine/types';

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup">
	<div class="setup-frame">
		<p class="setup-kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1 class="setup-title">SPACE MONOPOLY</h1>
		<p class="setup-sub">
			Mission Briefing &amp; Fleet Configuration — 28 sectors, 2–4 commanders, one Event Horizon.
		</p>

		<Card class="setup-panel">
			<p class="panel-label">FLEET SIZE</p>
			<div class="count-row" role="group" aria-label="Number of players">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? 'default' : 'outline'}
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count as 2 | 3 | 4)}
						data-player-count={count}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>

			<p class="panel-label">FLEET MANIFEST</p>
			<ul class="fleet">
				{#each FLEET_ROSTER.slice(0, playerCount) as seat, i (seat.name)}
					<li class="fleet-card">
						<span class="fleet-token">
							<ShipToken hull={seat.hull} livery={seat.livery} playerId={i} space={0} />
						</span>
						<span class="fleet-meta">
							<span class="fleet-name" style="color: {seat.livery}">{seat.name}</span>
							<span class="fleet-hull">{seat.hull.toUpperCase()}</span>
						</span>
						<Badge variant="secondary">{STARTING_CREDITS.toLocaleString()} CR</Badge>
					</li>
				{/each}
			</ul>

			<p class="brief">
				Roll 2d6 and race the ring from Earth. Wormholes jump ±14 sectors, the Black Hole traps
				the unwary, and every pass of Earth banks +200 CR.
			</p>

			<Button size="lg" class="launch-cta" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
		</Card>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px 16px;
		background:
			radial-gradient(circle at 50% 0%, rgba(75, 225, 255, 0.08), transparent 55%),
			radial-gradient(circle at 80% 100%, rgba(143, 123, 255, 0.1), transparent 50%),
			var(--background);
	}
	.setup-frame {
		width: min(720px, 100%);
		text-align: center;
	}
	.setup-kicker {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}
	.setup-title {
		font-family: var(--font-display);
		font-size: clamp(40px, 9vw, 68px);
		font-weight: 700;
		line-height: 1.02;
		letter-spacing: 0.04em;
		margin: 8px 0;
	}
	.setup-sub {
		color: var(--muted-foreground);
		font-size: 15px;
		margin: 0 auto 20px;
		max-width: 52ch;
	}
	:global(.setup-panel) {
		padding: 20px;
		text-align: left;
		background: linear-gradient(170deg, #0e1628, #0a101d);
	}
	.panel-label {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		margin: 14px 0 8px;
	}
	.panel-label:first-child {
		margin-top: 0;
	}
	.count-row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.count-row :global(button) {
		flex: 1;
		min-height: 48px;
		font-family: var(--font-mono);
	}
	.fleet {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 8px;
	}
	.fleet-card {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: rgba(255, 255, 255, 0.02);
	}
	.fleet-token {
		display: block;
		width: 36px;
		height: 36px;
		flex: none;
	}
	.fleet-meta {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.fleet-name {
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	.fleet-hull {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.brief {
		font-family: var(--font-mono);
		font-size: 12px;
		line-height: 1.6;
		color: var(--muted-foreground);
	}
	:global(.launch-cta) {
		width: 100%;
		min-height: 56px;
		font-family: var(--font-display);
		font-size: 18px;
		letter-spacing: 0.12em;
	}
</style>
