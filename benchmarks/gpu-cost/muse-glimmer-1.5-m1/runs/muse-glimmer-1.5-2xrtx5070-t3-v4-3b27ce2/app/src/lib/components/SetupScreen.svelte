<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card } from "$lib/components/ui/card/index.js";
	import { HULLS } from "$lib/engine/game";
	import type { PlayerCount } from "$lib/engine/types";
	import ShipToken from "./board/ShipToken.svelte";

	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();
	let count: PlayerCount = $state(2);
</script>

<main class="setup" aria-label="Mission Briefing and Fleet Configuration">
	<div class="setup-inner">
		<header class="title-block">
			<p class="micro">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1>SPACE MONOPOLY</h1>
			<p class="subtitle">Mission Briefing &amp; Fleet Configuration</p>
		</header>

		<Card class="panel">
			<p class="micro">FLEET SIZE</p>
			<div class="count-row" role="group" aria-label="Player count">
				{#each [2, 3, 4] as n (n)}
					<Button
						size="lg"
						variant={count === n ? "default" : "secondary"}
						class="count-btn {count === n ? 'selected' : ''}"
						aria-pressed={count === n}
						aria-label="{n} players"
						onclick={() => (count = n as PlayerCount)}
					>{n} PLAYERS</Button>
				{/each}
			</div>
			<p class="brief">
				Hotseat around the 28-sector ring. Roll, fly sector by sector, warp through
				Wormholes Alpha &amp; Beta, and avoid the Black Hole at Sector 14.
				Passing Earth banks <strong>+200 CR</strong>.
			</p>
		</Card>

		<div class="fleet">
			{#each HULLS.slice(0, count) as hull, i (hull.name)}
				<Card class="seat" style="--livery: {hull.color}">
					<span class="seat-token"><ShipToken playerId={i} hull={hull.name} color={hull.color} position={0} /></span>
					<div>
						<h2>{hull.name}-{i + 1}</h2>
						<p class="micro">{hull.name.toUpperCase()} HULL · SEAT {i + 1}</p>
					</div>
					<Badge variant="secondary">HUMAN</Badge>
				</Card>
			{/each}
		</div>

		<Button size="lg" class="launch" onclick={() => onLaunch(count)} aria-label="Launch Mission">LAUNCH MISSION</Button>
		<p class="micro">NO TRADING · 28 SECTORS · STARTING CREDITS 1,500 CR</p>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 20px 16px;
		box-sizing: border-box;
		background:
			radial-gradient(ellipse 55% 40% at 50% 30%, rgba(75, 225, 255, 0.1), transparent 60%),
			radial-gradient(ellipse 45% 35% at 75% 70%, rgba(143, 123, 255, 0.12), transparent 60%),
			var(--background);
	}
	.setup-inner { width: min(880px, 100%); display: grid; gap: 16px; justify-items: center; }
	.title-block { text-align: center; }
	.micro {
		font-family: "Spline Sans Mono", monospace; font-size: 11px; letter-spacing: 0.16em;
		color: var(--muted-foreground); margin: 0; font-variant-numeric: tabular-nums;
	}
	h1 { font-size: clamp(34px, 7vw, 58px); font-weight: 700; letter-spacing: 0.04em; margin: 6px 0 0; line-height: 1; }
	.subtitle { font-size: clamp(14px, 2.4vw, 18px); color: var(--signal-ion); margin: 8px 0 0; }
	:global(.panel) { width: 100%; padding: 16px; box-sizing: border-box; }
	.count-row { display: flex; gap: 10px; margin-top: 10px; flex-wrap: wrap; }
	:global(.count-btn) { flex: 1 1 120px; min-height: 48px; font-weight: 700; }
	.brief { color: var(--muted-foreground); font-size: 14px; line-height: 1.5; margin: 12px 0 0; }
	.fleet { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; width: 100%; }
	:global(.seat) {
		display: flex; align-items: center; gap: 10px; padding: 12px;
		border-left: 4px solid var(--livery); box-sizing: border-box;
	}
	.seat-token { width: 44px; height: 44px; flex: none; }
	:global(.seat) h2 { margin: 0; font-size: 16px; }
	:global(.launch) { min-height: 56px; padding-inline: 36px; font-size: 18px; font-weight: 700; letter-spacing: 0.1em; }
</style>
