<script lang="ts">
	import Badge from "$lib/components/ui/badge/badge.svelte";
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import { HULL_ORDER, PLAYER_COLORS, PLAYER_NAMES } from "$lib/engine/game";
	import ShipToken from "./board/ShipToken.svelte";

	let { onLaunch }: { onLaunch: (count: 2 | 3 | 4) => void } = $props();
	let count = $state<2 | 3 | 4>(2);
</script>

<main class="setup" data-testid="setup-screen">
	<div class="setup-inner">
		<header class="title-block">
			<p class="eyebrow font-mono">ORBITAL OPERATIONS · MISSION BRIEFING</p>
			<h1 class="title">SPACE MONOPOLY</h1>
			<p class="subtitle">
				28 sectors. Four wormhole gates. One Event Horizon. Configure your fleet, then launch.
			</p>
		</header>

		<Card.Root class="panel">
			<Card.Header>
				<Card.Title class="uppercase tracking-wider">Fleet Configuration</Card.Title>
				<Card.Description>Select 2–4 commanders. Hulls and liveries are assigned in seat order.</Card.Description>
			</Card.Header>
			<Card.Content>
				<div class="count-row" role="radiogroup" aria-label="Player count">
					{#each [2, 3, 4] as n (n)}
						<Button
							variant={count === n ? "default" : "secondary"}
							class="count-btn"
							data-testid="player-count-{n}"
							aria-pressed={count === n}
							onclick={() => (count = n as 2 | 3 | 4)}
						>
							{n} PLAYERS
						</Button>
					{/each}
				</div>

				<div class="fleet">
					{#each HULL_ORDER.slice(0, count) as hull, i (hull)}
						<div class="seat" style="--livery: {PLAYER_COLORS[i] ?? '#4be1ff'}">
							<div class="seat-ship">
								<ShipToken {hull} color={PLAYER_COLORS[i] ?? "#4be1ff"} name={PLAYER_NAMES[i] ?? `Commander ${i + 1}`} />
							</div>
							<div class="seat-meta">
								<p class="seat-name">{PLAYER_NAMES[i] ?? `Commander ${i + 1}`}</p>
								<p class="seat-hull font-mono">{hull.toUpperCase()} · SEAT {i + 1}</p>
								<Badge variant="secondary" class="font-mono text-[10px]">1,500 CR</Badge>
							</div>
						</div>
					{/each}
				</div>

				<Button size="lg" class="launch" data-testid="launch-mission" onclick={() => onLaunch(count)}>
					LAUNCH MISSION
				</Button>
				<p class="fineprint font-mono">
					ROLL 2D6 · PASS EARTH +200 CR · WORMHOLES WARP 14 · BLACK HOLE TRAPS
				</p>
			</Card.Content>
		</Card.Root>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 20px 14px;
		background:
			radial-gradient(900px 480px at 70% -10%, rgba(143, 123, 255, 0.14), transparent 60%),
			radial-gradient(700px 420px at 15% 110%, rgba(75, 225, 255, 0.1), transparent 60%),
			var(--background);
	}
	.setup-inner {
		width: min(760px, 100%);
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.title-block {
		text-align: center;
	}
	.eyebrow {
		font-size: 11px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}
	.title {
		font-family: var(--font-display);
		font-size: clamp(34px, 8vw, 58px);
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1.05;
		margin-top: 6px;
	}
	.subtitle {
		margin-top: 8px;
		color: var(--muted-foreground);
		font-size: clamp(13px, 2.4vw, 16px);
	}
	:global(.panel) {
		background: rgba(10, 16, 29, 0.92);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 12px 32px rgba(0, 0, 0, 0.6);
	}
	.count-row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	:global(.count-btn) {
		min-height: 44px;
		flex: 1 1 110px;
		font-family: var(--font-display);
		letter-spacing: 0.08em;
	}
	.fleet {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 10px;
		margin-top: 14px;
	}
	.seat {
		display: flex;
		gap: 10px;
		align-items: center;
		padding: 10px;
		border: 1px solid var(--border);
		border-left: 3px solid var(--livery);
		border-radius: 6px;
		background: var(--muted);
	}
	.seat-ship {
		width: 44px;
		height: 44px;
		flex: none;
	}
	.seat-meta {
		min-width: 0;
	}
	.seat-name {
		font-weight: 600;
		font-family: var(--font-display);
		letter-spacing: 0.04em;
	}
	.seat-hull {
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
		margin: 2px 0 6px;
	}
	:global(.launch) {
		width: 100%;
		min-height: 52px;
		margin-top: 18px;
		font-family: var(--font-display);
		font-size: 17px;
		letter-spacing: 0.14em;
	}
	.fineprint {
		margin-top: 10px;
		text-align: center;
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
</style>
