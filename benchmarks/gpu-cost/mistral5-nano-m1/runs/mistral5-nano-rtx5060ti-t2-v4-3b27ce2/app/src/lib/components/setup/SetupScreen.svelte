<script lang="ts">
	import { createGame, STARTING_CREDITS } from "$lib/engine/game";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import FleetToken from "$lib/components/board/FleetToken.svelte";

	type PlayerCount = 2 | 3 | 4;
	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();
	let playerCount = $state<PlayerCount>(2);
	const fleet = createGame(4).players;
	const counts = [2, 3, 4] as const;
</script>

<main class="setup-screen">
	<div class="setup-atmosphere" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-lockup">
			<span class="brand-mark" aria-hidden="true"></span>
			<div><strong>SPACE MONOPOLY</strong><span>CASSINI TELEMETRY / MISSION CONTROL</span></div>
		</div>
		<span class="setup-version">POC · FLIGHT SYSTEMS ONLINE</span>
	</header>

	<div class="setup-content">
		<section class="briefing-panel">
			<span class="eyebrow">MISSION BRIEFING / 001</span>
			<h1>Own the orbit.<br /><span>Outfly the fleet.</span></h1>
			<p>
				A fast-paced hotseat star-chart table. Configure your flight seats, launch from Earth,
				and chart a clockwise course through twenty-eight orbital sectors.
			</p>
			<div class="briefing-rule"></div>
			<div class="mission-facts">
				<div><span>FLIGHT FORMAT</span><strong>2–4 HOTSEAT</strong></div>
				<div><span>SECTOR RING</span><strong>28 SPACES</strong></div>
				<div><span>MISSION GRANT</span><strong>+200 CR</strong></div>
			</div>
		</section>

		<Card class="setup-card">
			<div class="setup-card-heading">
				<div><span class="eyebrow">FLEET CONFIGURATION</span><h2>Mission Briefing</h2></div>
				<span class="telemetry-chip">READY</span>
			</div>

			<div class="seat-selector" role="group" aria-label="Number of players">
				<span class="field-label">FLIGHT SEATS</span>
				<div class="seat-count-buttons">
					{#each counts as count (count)}
						<Button
							class="seat-count-button"
							variant={playerCount === count ? "default" : "outline"}
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count)}
						>
							{count} Pilots
						</Button>
					{/each}
				</div>
			</div>

			<div class="fleet-seat-grid">
				{#each fleet.slice(0, playerCount) as player (player.id)}
					<div class="fleet-seat-card" style={`--livery: ${player.color}`}>
						<div class="seat-number">0{player.id}</div>
						<FleetToken player={player} position={0} track={false} />
						<div class="seat-identity"><strong>{player.name}</strong><span>{player.hull} class</span></div>
						<span class="seat-status">HUMAN</span>
					</div>
				{/each}
			</div>

			<div class="mission-parameters">
				<span class="field-label">MISSION PARAMETERS</span>
				<div><span>STARTING RESERVE</span><strong>{STARTING_CREDITS.toLocaleString()} CR</strong></div>
				<div><span>EVENT HORIZON FUEL</span><strong>50 CR</strong></div>
				<div><span>FLIGHT PROFILE</span><strong>STANDARD</strong></div>
			</div>

			<Button class="flight-button launch-button" size="lg" onclick={() => onLaunch(playerCount)}>
				Launch Mission
			</Button>
			<p class="launch-note">Setup required · local hotseat · no server connection</p>
		</Card>
	</div>
	<footer class="setup-footer"><span>ORBITAL OPERATIONS DISPATCH</span><span>EARTH → THE MOON → EARTH</span></footer>
</main>
