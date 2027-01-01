<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { PLAYER_DEFS } from "$lib/engine/game";
	import { gameStore } from "$lib/stores/game.svelte";
	import ShipToken from "./board/ShipToken.svelte";

	const counts = [2, 3, 4] as const;
	const previewPlayers = $derived(
		PLAYER_DEFS.slice(0, gameStore.playerCount).map((def, id) => ({
			id,
			name: def.name,
			hull: def.hull,
			livery: def.livery,
			position: 0,
			credits: 1500,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
	);
</script>

<main class="setup" data-testid="setup-screen">
	<header class="setup-header">
		<p class="micro-label">Orbital Flight Deck · Cassini Telemetry</p>
		<h1>SPACE MONOPOLY</h1>
		<p class="subtitle">Mission Briefing &amp; Fleet Configuration</p>
		<p class="brief">
			Command 2–4 ships around a 28-sector ring. Pass Earth for +200 CR, warp through the
			twin wormholes, and avoid the Black Hole at Sector 14.
		</p>
	</header>

	<Card class="w-full max-w-[620px] p-4 sm:p-6">
		<div class="micro-label">Fleet Size</div>
		<div class="count-row" role="group" aria-label="Number of players">
			{#each counts as count (count)}
				<Button
					data-testid="player-count-{count}"
					variant={gameStore.playerCount === count ? "default" : "outline"}
					aria-pressed={gameStore.playerCount === count}
					onclick={() => (gameStore.playerCount = count)}
					class="min-h-11 flex-1 text-base"
				>
					{count} PLAYERS
				</Button>
			{/each}
		</div>

		<div class="micro-label mt-5">Fleet Seats</div>
		<div class="fleet-grid">
			{#each previewPlayers as player (player.id)}
				<div class="fleet-seat" style="border-color: {player.livery}">
					<span class="fleet-icon"><ShipToken {player} withTestId={false} /></span>
					<span class="fleet-name">{player.name}</span>
					<span class="fleet-hull">{player.hull.toUpperCase()} · HUMAN</span>
				</div>
			{/each}
		</div>

		<Button
			data-testid="launch"
			onclick={() => gameStore.startGame(gameStore.playerCount)}
			class="mt-5 min-h-12 w-full text-lg font-bold tracking-widest"
		>
			LAUNCH MISSION
		</Button>
	</Card>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 20px;
		padding: 24px 16px;
		background:
			radial-gradient(ellipse 60% 45% at 50% 0%, rgba(143, 123, 255, 0.14), transparent),
			radial-gradient(ellipse 50% 40% at 50% 100%, rgba(75, 225, 255, 0.1), transparent),
			var(--background);
	}
	.setup-header {
		text-align: center;
		max-width: 560px;
	}
	.setup-header h1 {
		font-size: clamp(34px, 8vw, 56px);
		font-weight: 700;
		letter-spacing: 0.04em;
		line-height: 1.05;
		color: var(--signal-ion);
		text-shadow: 0 0 28px rgba(75, 225, 255, 0.35);
	}
	.subtitle {
		font-weight: 600;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		margin-top: 8px;
	}
	.brief {
		color: var(--muted-foreground);
		margin-top: 10px;
		line-height: 1.55;
	}
	.micro-label {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
	.count-row {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
	.fleet-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 10px;
		margin-top: 10px;
	}
	.fleet-seat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 12px 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-elevated);
	}
	.fleet-icon {
		display: inline-flex;
		width: 44px;
		height: 44px;
	}
	.fleet-name {
		font-weight: 700;
		font-size: 13px;
	}
	.fleet-hull {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.1em;
		color: var(--micro-foreground);
	}
	@media (max-width: 520px) {
		.count-row {
			flex-direction: column;
		}
	}
</style>
