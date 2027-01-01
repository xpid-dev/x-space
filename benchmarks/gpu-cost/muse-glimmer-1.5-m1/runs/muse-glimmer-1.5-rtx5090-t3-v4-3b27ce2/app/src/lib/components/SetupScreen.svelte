<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { FLEET_ROSTER } from '$lib/engine/game';
	import { gameStore } from '$lib/stores/game.svelte';

	let playerCount = $state(2);
</script>

<main class="setup">
	<div class="setup-frame">
		<p class="eyebrow">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1 class="title">SPACE MONOPOLY</h1>
		<p class="subtitle">Mission Briefing &amp; Fleet Configuration — 28 sectors, one event horizon.</p>

		<Card class="setup-card">
			<CardHeader>
				<CardTitle class="setup-heading">FLEET SEATING</CardTitle>
			</CardHeader>
			<CardContent class="setup-body">
				<p class="field-label" id="count-label">PLAYERS</p>
				<div class="count-row" role="group" aria-labelledby="count-label">
					{#each [2, 3, 4] as count (count)}
						<Button
							type="button"
							variant={playerCount === count ? 'default' : 'outline'}
							class="count-button"
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count)}
						>
							{count} Players
						</Button>
					{/each}
				</div>

				<div class="fleet-grid">
					{#each FLEET_ROSTER.slice(0, playerCount) as fleet (fleet.hull)}
						<div class="fleet-card" style="--livery: {fleet.color}">
							<span class="fleet-dot"></span>
							<span class="fleet-name">{fleet.name}</span>
							<span class="fleet-hull">{fleet.hull.toUpperCase()} · HUMAN PILOT</span>
						</div>
					{/each}
				</div>

				<Button type="button" class="launch" onclick={() => gameStore.startGame(playerCount)}>Launch Mission</Button>
				<p class="hint">Roll dice, warp the wormholes, and avoid the Black Hole at Sector 14.</p>
			</CardContent>
		</Card>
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
			radial-gradient(circle at 50% 30%, rgb(75 225 255 / 0.07), transparent 55%),
			var(--background);
	}
	.setup-frame {
		width: min(640px, 100%);
	}
	.eyebrow {
		font-family: var(--font-mono);
		letter-spacing: 0.22em;
		font-size: 0.65rem;
		color: var(--signal-ion);
		text-align: center;
	}
	.title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(2rem, 8vw, 3.4rem);
		letter-spacing: 0.06em;
		text-align: center;
		margin: 0.25rem 0;
	}
	.subtitle {
		text-align: center;
		color: var(--muted-foreground);
		margin: 0 0 1rem;
	}
	:global(.setup-card) {
		background: rgb(10 16 29 / 0.96);
	}
	:global(.setup-heading) {
		font-family: var(--font-display);
		letter-spacing: 0.18em;
		color: var(--signal-ion);
		font-size: 0.85rem;
	}
	:global(.setup-body) {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.field-label {
		font-family: var(--font-mono);
		letter-spacing: 0.14em;
		font-size: 0.65rem;
		color: var(--micro-foreground);
	}
	.count-row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	:global(.count-button) {
		min-height: 44px;
		min-width: 110px;
	}
	.fleet-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
		gap: 0.5rem;
	}
	.fleet-card {
		border: 1px solid var(--border-strong);
		border-top: 3px solid var(--livery);
		border-radius: 8px;
		padding: 0.6rem;
		background: var(--surface-elevated);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.fleet-dot {
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 50%;
		background: var(--livery);
	}
	.fleet-name {
		font-family: var(--font-display);
		font-weight: 600;
	}
	.fleet-hull {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}
	:global(.launch) {
		min-height: 52px;
		font-family: var(--font-display);
		font-size: 1.05rem;
		letter-spacing: 0.12em;
	}
	.hint {
		text-align: center;
		color: var(--muted-foreground);
		font-size: 0.8rem;
	}
</style>
