<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import type { HullId } from "$lib/engine/types";
	import ShipToken from "./board/ShipToken.svelte";

	interface Props {
		onLaunch: (playerCount: 2 | 3 | 4) => void;
	}
	let { onLaunch }: Props = $props();

	let playerCount = $state<2 | 3 | 4>(2);

	const FLEET: { name: string; color: string; hull: HullId }[] = [
		{ name: "Vanguard-1", color: "#4be1ff", hull: "vanguard" },
		{ name: "Cassini-2", color: "#ffb84d", hull: "cassini" },
		{ name: "Helios-3", color: "#4fe3a5", hull: "helios" },
		{ name: "Aegis-4", color: "#ff5c77", hull: "aegis" },
	];
</script>

<main class="setup" data-testid="setup-screen">
	<div class="panel">
		<header class="head">
			<p class="micro">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1>SPACE MONOPOLY</h1>
			<p class="sub">Mission Briefing &amp; Fleet Configuration — 28-sector ring, hotseat 2–4 commanders.</p>
		</header>

		<Card.Root class="brief">
			<div class="count-row">
				<span class="label" id="count-label">COMMANDERS</span>
				<div class="counts" role="group" aria-labelledby="count-label">
					{#each [2, 3, 4] as n (n)}
						<Button
							variant={playerCount === n ? "default" : "secondary"}
							size="lg"
							class="count-btn"
							aria-pressed={playerCount === n}
							onclick={() => (playerCount = n as 2 | 3 | 4)}
						>
							{n} PLAYERS
						</Button>
					{/each}
				</div>
			</div>

			<ul class="fleet">
				{#each FLEET.slice(0, playerCount) as ship (ship.name)}
					<li class="seat">
						<span class="token"><ShipToken hull={ship.hull} color={ship.color} name={ship.name} /></span>
						<span class="callsign">{ship.name}</span>
						<Badge variant="outline">{ship.hull.toUpperCase()}</Badge>
					</li>
				{/each}
			</ul>

			<p class="notes">
				Start with 1,500 CR at Earth. Roll to advance, warp through Wormholes Alpha &amp; Beta,
				avoid the Black Hole at Sector 14 — escape with doubles or 50 CR fuel.
			</p>

			<Button class="launch" size="lg" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION
			</Button>
		</Card.Root>
	</div>
</main>

<style>
	.setup {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		padding: 1rem;
		background:
			radial-gradient(ellipse at 50% -10%, rgba(75, 225, 255, 0.12), transparent 55%),
			#060a13;
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: min(42rem, 100%);
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 0.65rem;
		letter-spacing: 0.16em;
		color: var(--signal-ion);
		text-align: center;
	}
	h1 {
		text-align: center;
		font-size: clamp(2rem, 8vw, 3.25rem);
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1.05;
	}
	.sub {
		margin-top: 0.4rem;
		text-align: center;
		color: var(--muted-foreground);
		font-size: 0.9rem;
	}
	:global(.brief) {
		padding: 1.1rem;
	}
	.count-row {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.label {
		font-family: var(--font-mono);
		font-size: 0.65rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.counts {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	:global(.count-btn) {
		min-height: 44px;
		flex: 1;
		min-width: 7.5rem;
	}
	.fleet {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 0.5rem;
		margin-top: 1rem;
	}
	.seat {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem;
		border: 1px solid var(--border);
		border-radius: 0.5rem;
		background: var(--surface-elevated);
	}
	.token {
		display: block;
		width: 2rem;
		height: 2rem;
		flex: none;
	}
	.callsign {
		font-weight: 600;
		font-size: 0.85rem;
	}
	.notes {
		margin-top: 1rem;
		font-size: 0.85rem;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
	@media (max-width: 480px) {
		.fleet {
			grid-template-columns: 1fr;
		}
		.seat {
			flex-wrap: wrap;
		}
		.counts {
			flex-direction: column;
		}
		:global(.count-btn) {
			width: 100%;
		}
	}
	:global(.launch) {
		width: 100%;
		min-height: 52px;
		margin-top: 1rem;
		font-size: 1.05rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
</style>
