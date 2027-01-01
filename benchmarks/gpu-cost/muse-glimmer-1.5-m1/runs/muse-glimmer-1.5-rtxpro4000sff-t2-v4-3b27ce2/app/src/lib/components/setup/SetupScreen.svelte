<script lang="ts">
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import { FLEET_SEATS } from "$lib/engine/game.js";
	import { Badge } from "$lib/components/ui/badge/index.js";

	let { onLaunch }: { onLaunch: (playerCount: number) => void } = $props();
	let playerCount = $state(2);
	const counts = [2, 3, 4] as const;
</script>

<main class="setup" data-testid="setup-screen">
	<div class="backdrop" aria-hidden="true"></div>
	<div class="panel">
		<header class="masthead">
			<p class="kicker">ORBITAL OPERATIONS · CASSINI TELEMETRY</p>
			<h1>SPACE MONOPOLY</h1>
			<p class="subtitle">Mission Briefing &amp; Fleet Configuration — 28 sectors, 2–4 commanders, one ring.</p>
		</header>

		<Card class="config-card">
			<CardHeader>
				<CardTitle>FLEET SIZE</CardTitle>
			</CardHeader>
			<CardContent>
				<div class="count-row" role="group" aria-label="Number of players">
					{#each counts as count (count)}
						<Button
							variant={playerCount === count ? "default" : "secondary"}
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count)}
							data-testid="player-count-{count}"
							class="count-btn"
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>

				<ul class="seats">
					{#each FLEET_SEATS.slice(0, playerCount) as seat, i (seat.hull)}
						<li class="seat" style:--livery={seat.livery}>
							<span class="seat-index">P{i + 1}</span>
							<svg viewBox="0 0 32 32" aria-hidden="true" class="seat-icon">
								{#if seat.hull === "Vanguard"}
									<path d="M16 3 L23 24 L16 20 L9 24 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
								{:else if seat.hull === "Cassini"}
									<circle cx="16" cy="12" r="7" fill="none" stroke="var(--livery)" stroke-width="2" />
									<path d="M16 12 L16 22 M11 22 L21 22 M16 22 L16 29" stroke="var(--livery)" stroke-width="2" stroke-linecap="round" />
								{:else if seat.hull === "Helios"}
									<path d="M16 4 L19 16 L16 28 L13 16 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
									<path d="M8 12 L13 15 M24 12 L19 15" stroke="var(--livery)" stroke-width="2.4" stroke-linecap="round" />
								{:else}
									<polygon points="16,4 26,11 24,24 16,29 8,24 6,11" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
								{/if}
							</svg>
							<span class="seat-name">{seat.name}</span>
							<Badge variant="outline" class="hull-badge">{seat.hull}</Badge>
						</li>
					{/each}
				</ul>

				<p class="brief">
					Every commander starts at Earth with 1,500 CR. Pass Earth for a 200 CR Mission Grant, warp
					between the twin Wormholes, and mind the Black Hole at Sector 14 — roll doubles or burn 50 CR
					to escape.
				</p>

				<Button data-testid="launch-button" onclick={() => onLaunch(playerCount)} class="launch">
					LAUNCH MISSION
				</Button>
			</CardContent>
		</Card>
	</div>
</main>

<style>
	.setup {
		position: relative;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		overflow-x: hidden;
	}
	.backdrop {
		position: absolute;
		inset: 0;
		background:
			radial-gradient(ellipse 60% 40% at 20% 15%, rgb(143 123 255 / 0.14), transparent 60%),
			radial-gradient(ellipse 50% 40% at 85% 80%, rgb(75 225 255 / 0.1), transparent 60%),
			repeating-linear-gradient(0deg, transparent 0 39px, rgb(75 225 255 / 0.05) 39px 40px),
			repeating-linear-gradient(90deg, transparent 0 39px, rgb(75 225 255 / 0.05) 39px 40px),
			var(--background);
	}
	.panel {
		position: relative;
		width: min(42rem, 100%);
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.masthead {
		text-align: center;
	}
	.kicker {
		font-family: var(--font-mono);
		font-size: 0.65rem;
		letter-spacing: 0.28em;
		color: var(--signal-ion);
	}
	.masthead h1 {
		font-family: var(--font-display);
		font-size: clamp(2rem, 8vw, 3.4rem);
		font-weight: 700;
		letter-spacing: 0.08em;
		line-height: 1.05;
	}
	.subtitle {
		color: var(--muted-foreground);
		margin-top: 0.35rem;
	}
	:global(.config-card) {
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
	}
	.count-row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	:global(.count-btn) {
		flex: 1 1 8rem;
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.seats {
		list-style: none;
		margin: 1rem 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.seat {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.5rem 0.7rem;
		border: 1px solid var(--border);
		border-left: 3px solid var(--livery);
		background: rgb(6 10 19 / 0.45);
	}
	.seat-index {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.seat-icon {
		width: 30px;
		height: 30px;
	}
	.seat-name {
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	:global(.hull-badge) {
		margin-left: auto;
		font-family: var(--font-mono);
	}
	.brief {
		font-size: 0.85rem;
		color: var(--muted-foreground);
		line-height: 1.5;
	}
	:global(.launch) {
		width: 100%;
		min-height: 52px;
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.18em;
		margin-top: 0.75rem;
	}
</style>
