<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { SEAT_DEFAULTS } from '$lib/engine/game';
	import type { Player } from '$lib/engine/types';
	import ShipToken from './board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (playerCount: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);

	const previewPlayers = $derived(
		SEAT_DEFAULTS.slice(0, playerCount).map((seat, id) => ({
			id,
			name: seat.name,
			hull: seat.hull,
			color: seat.color,
			position: 0,
			credits: 1500,
			inBlackHole: false,
			blackHoleTurns: 0,
		}) satisfies Player),
	);
</script>

<main class="setup" aria-label="Mission Briefing and Fleet Configuration">
	<div class="setup__inner">
		<header class="setup__head">
			<p class="setup__kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1 class="setup__title">SPACE MONOPOLY</h1>
			<p class="setup__sub">
				Hotseat fleet ops across 28 sectors. Roll, warp, and watch the Moon change hands — no
				trading, no downtime.
			</p>
		</header>

		<Card class="setup__panel">
			<div class="setup__field">
				<p class="setup__label" id="fleet-size-label">FLEET SIZE</p>
				<div class="setup__counts" role="group" aria-labelledby="fleet-size-label">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={playerCount === count ? 'default' : 'secondary'}
							aria-pressed={playerCount === count}
							data-testid="player-count-{count}"
							onclick={() => (playerCount = count as 2 | 3 | 4)}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>
			</div>

			<ul class="setup__fleet">
				{#each previewPlayers as player (player.id)}
					<li class="setup__seat" style="--livery: {player.color}">
						<span class="setup__token"><ShipToken {player} /></span>
						<span class="setup__seat-info">
							<span class="setup__hull">{player.hull}</span>
							<span class="setup__name">{player.name} · 1,500 CR</span>
						</span>
					</li>
				{/each}
			</ul>

			<div class="setup__rules">
				<p>Earth grants <strong>+200 CR</strong> when passed or landed on.</p>
				<p>Wormholes warp <strong>14 sectors</strong> — Beta's warp passes Earth.</p>
				<p>Landing on the Black Hole traps your ship: roll doubles or burn <strong>50 CR</strong>.</p>
			</div>

			<Button data-testid="launch-mission" class="launch-btn" size="lg" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
		</Card>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 20px 16px;
		background:
			radial-gradient(60% 40% at 50% 0%, rgba(75, 225, 255, 0.1), transparent 60%),
			radial-gradient(50% 35% at 50% 110%, rgba(143, 123, 255, 0.12), transparent 60%),
			var(--background);
	}
	.setup__inner {
		width: min(680px, 100%);
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.setup__head {
		text-align: center;
	}
	.setup__kicker {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}
	.setup__title {
		font-size: clamp(2.2rem, 8vw, 3.6rem);
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1.05;
	}
	.setup__sub {
		margin-top: 8px;
		color: var(--muted-foreground);
		font-size: 0.95rem;
	}
	:global(.setup__panel) {
		padding: 18px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.setup__label {
		font-family: var(--font-mono);
		font-size: 0.66rem;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
		margin-bottom: 8px;
	}
	.setup__counts {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.setup__counts :global(button) {
		flex: 1 1 120px;
		min-height: 44px;
	}
	.setup__fleet {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 10px;
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.setup__seat {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px;
		border: 1px solid var(--border);
		border-left: 3px solid var(--livery);
		border-radius: 8px;
		background: var(--surface-elevated);
	}
	.setup__token {
		width: 40px;
		height: 40px;
		flex: none;
	}
	.setup__seat-info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.setup__hull {
		font-weight: 700;
		color: var(--livery);
	}
	.setup__name {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		color: var(--muted-foreground);
	}
	.setup__rules {
		font-family: var(--font-mono);
		font-size: 0.72rem;
		line-height: 1.6;
		color: var(--muted-foreground);
	}
	.setup__rules strong {
		color: var(--signal-mint);
	}
	:global(.launch-btn) {
		min-height: 52px;
		font-size: 1.05rem;
		letter-spacing: 0.08em;
	}
</style>
