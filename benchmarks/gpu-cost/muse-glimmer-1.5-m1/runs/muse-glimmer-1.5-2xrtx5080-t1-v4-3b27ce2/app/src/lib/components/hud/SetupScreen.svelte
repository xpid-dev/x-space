<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { HULLS } from "$lib/engine/game";
	import ShipToken from "$lib/components/board/ShipToken.svelte";

	let { onLaunch }: { onLaunch: (playerCount: number) => void } = $props();
	let playerCount = $state(2);
</script>

<main class="setup">
	<header class="briefing">
		<div class="micro">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</div>
		<h1>SPACE MONOPOLY</h1>
		<p class="sub">Mission Briefing &amp; Fleet Configuration — 28 sectors. One ring. Last hull standing.</p>
	</header>

	<Card class="setup-panel">
		<div class="micro">CREW SEATS · 2–4 COMMANDERS</div>
		<div class="seat-picker" role="radiogroup" aria-label="Number of players">
			{#each [2, 3, 4] as count (count)}
				<button
					type="button"
					role="radio"
					aria-checked={playerCount === count}
					class="seat"
					class:selected={playerCount === count}
					onclick={() => (playerCount = count)}
				>
					<span class="mono">{count}</span>
					<span>PLAYER{count > 2 ? "S" : ""}</span>
				</button>
			{/each}
		</div>
		<ul class="fleet">
			{#each HULLS.slice(0, playerCount) as hull, i (hull.hull)}
				<li style="--livery: {hull.color}">
					<span class="token"><ShipToken hull={hull.hull} color={hull.color} playerId={i} position={0} /></span>
					<span>
						<strong>{hull.hull}-{i + 1}</strong>
						<small class="mono">SEAT {i + 1} · HUMAN PILOT</small>
					</span>
				</li>
			{/each}
		</ul>
		<p class="brief mono">
			ALL HULLS DEPLOY AT EARTH (00) WITH 1,500 CR. WORMHOLES WARP 14 SECTORS. THE BLACK HOLE TRAPS — ROLL
			DOUBLES OR BURN 50 CR FUEL.
		</p>
		<Button size="lg" class="cta setup-launch" onclick={() => onLaunch(playerCount)}>LAUNCH MISSION</Button>
	</Card>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: clamp(16px, 3vh, 28px);
		padding: clamp(14px, 3vw, 36px);
		background:
			radial-gradient(ellipse 60% 40% at 50% -10%, rgba(75, 225, 255, 0.12), transparent 60%),
			radial-gradient(ellipse 50% 35% at 85% 110%, rgba(143, 123, 255, 0.14), transparent 60%),
			var(--background);
	}
	.briefing {
		text-align: center;
	}
	.briefing h1 {
		font-size: clamp(34px, 7vw, 64px);
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1;
	}
	.sub {
		color: var(--muted-foreground);
		margin-top: 8px;
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		text-transform: uppercase;
	}
	.seat-picker {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}
	.seat {
		min-height: 64px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		border: 1px solid var(--border);
		background: var(--muted);
		color: var(--foreground);
		cursor: pointer;
		font-family: var(--font-sans);
	}
	.seat .mono {
		font-size: 22px;
		font-weight: 700;
	}
	.seat.selected {
		border-color: var(--signal-ion);
		box-shadow: inset 0 0 0 1px var(--signal-ion);
		background: var(--surface-elevated);
	}
	.fleet {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.fleet li {
		display: flex;
		align-items: center;
		gap: 12px;
		border: 1px solid var(--border);
		border-left: 4px solid var(--livery);
		padding: 8px 12px;
	}
	.fleet .token {
		width: 36px;
		height: 36px;
		flex: none;
	}
	.fleet small {
		display: block;
		color: var(--micro-foreground);
		font-size: 10px;
	}
	.brief {
		font-size: 11px;
		line-height: 1.6;
		color: var(--muted-foreground);
	}
</style>
