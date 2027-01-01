<script lang="ts">
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card } from "$lib/components/ui/card/index.js";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { HULL_COLORS, HULL_LABELS } from "$lib/components/board/hulls.js";
	import type { HullId } from "$lib/engine/types.js";

	let { onLaunch }: { onLaunch: (playerCount: number) => void } = $props();
	let count = $state(2);
	const hulls: HullId[] = ["vanguard", "cassini", "helios", "aegis"];
</script>

<main class="setup" data-testid="setup-screen">
	<header>
		<p class="font-mono micro">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1>SPACE MONOPOLY</h1>
		<p class="sub">Mission Briefing &amp; Fleet Configuration — 28 sectors, one board, last fleet standing.</p>
	</header>

	<section class="panel" aria-label="Fleet seats">
		<h2 class="micro font-mono">FLEET SEATS</h2>
		<div class="seats">
			{#each hulls as hull, i (hull)}
				<Card class="seat {i < count ? 'selected' : ''}">
					<div class="token"><ShipToken {hull} color={HULL_COLORS[hull]} playerId={i} position={0} /></div>
					<p class="hull-name">{HULL_LABELS[hull]}</p>
					<p class="font-mono micro">{i < count ? `SEAT ${i + 1} · HUMAN` : "UNASSIGNED"}</p>
				</Card>
			{/each}
		</div>
		<div class="count-row" role="radiogroup" aria-label="Player count">
			{#each [2, 3, 4] as n (n)}
				<Button
					variant={count === n ? "default" : "outline"}
					size="lg"
					role="radio"
					aria-checked={count === n}
					data-testid="player-count-{n}"
					onclick={() => (count = n)}
				>{n} PLAYERS</Button>
			{/each}
		</div>
	</section>

	<section class="panel" aria-label="Mission parameters">
		<h2 class="micro font-mono">MISSION PARAMETERS</h2>
		<ul class="font-mono">
			<li>STARTING RESERVE · 1,500 CR</li>
			<li>EARTH MISSION GRANT · +200 CR ON PASS</li>
			<li>WORMHOLES · 07 ↔ 21 (HALF-BOARD WARP)</li>
			<li>BLACK HOLE · DOUBLES OR 50 CR FUEL TO ESCAPE</li>
		</ul>
	</section>

	<Button size="lg" class="launch" data-testid="launch-mission" onclick={() => onLaunch(count)}>
		LAUNCH MISSION
	</Button>
</main>

<style>
	.setup {
		min-height: 100dvh;
		width: 100%;
		max-width: 880px;
		margin: 0 auto;
		padding: 28px 16px;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 18px;
		box-sizing: border-box;
		background: radial-gradient(ellipse at 50% -10%, #12203a 0%, var(--background) 55%);
	}
	header { text-align: center; }
	h1 { font-size: clamp(30px, 7vw, 52px); font-weight: 700; letter-spacing: 0.06em; color: var(--signal-ion); }
	.sub { color: var(--muted-foreground); margin-top: 6px; }
	.micro { font-size: 11px; letter-spacing: 0.14em; color: var(--micro-foreground); }
	.panel { border: 1px solid var(--border); border-radius: 10px; padding: 14px; background: var(--card); }
	.seats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 10px; }
	:global(.seat) { padding: 12px 8px; text-align: center; }
	:global(.seat.selected) { border-color: var(--signal-ion); box-shadow: 0 0 12px rgba(75, 225, 255, 0.25); }
	.token { width: 44px; height: 44px; margin: 0 auto 6px; }
	.hull-name { font-weight: 700; }
	.count-row { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
	.count-row :global(button) { min-height: 48px; flex: 1; }
	.panel ul { display: grid; gap: 6px; font-size: 12px; color: var(--muted-foreground); margin-top: 10px; }
	:global(.launch) { min-height: 52px; font-size: 17px; letter-spacing: 0.1em; }
	@media (max-width: 520px) {
		.seats { grid-template-columns: repeat(2, 1fr); }
	}
</style>
