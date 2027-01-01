<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import { DEFAULT_FLEET } from "$lib/engine/types";

	let { onLaunch }: { onLaunch: (count: 2 | 3 | 4) => void } = $props();
	let count = $state<2 | 3 | 4>(2);
</script>

<main class="setup" aria-labelledby="setup-title">
	<div class="frame">
		<p class="kicker">ORBITAL OPERATIONS · MISSION BRIEFING</p>
		<h1 id="setup-title">SPACE MONOPOLY</h1>
		<p class="sub">28 sectors. Four hulls. One Event Horizon. Configure your fleet and launch.</p>

		<Card.Root class="panel">
			<Card.Header>
				<Card.Title>Fleet Configuration</Card.Title>
				<Card.Description>Choose 2–4 commanders. Ships start at Earth (00) with 1,500 CR.</Card.Description>
			</Card.Header>
			<Card.Content class="flex flex-col gap-4">
				<div class="counts" role="group" aria-label="Number of players">
					{#each [2, 3, 4] as n (n)}
						<Button
							variant={count === n ? "default" : "outline"}
							aria-pressed={count === n}
							class="count-btn"
							onclick={() => (count = n as 2 | 3 | 4)}
						>{n} PLAYERS</Button>
					{/each}
				</div>
				<div class="seats">
					{#each DEFAULT_FLEET.slice(0, count) as fleet, i (fleet.hull)}
						<div class="seat" style="--livery: {fleet.color}">
							<span class="seat-num">{String(i + 1).padStart(2, "0")}</span>
							<span class="seat-name">{fleet.name}</span>
							<span class="seat-hull">{fleet.hull.toUpperCase()}</span>
							<span class="seat-cr">1,500 CR</span>
						</div>
					{/each}
				</div>
				<p class="brief">
					Roll doubles or burn 50 CR to escape the Black Hole (14). Wormholes warp ±14 sectors.
					Passing Earth credits +200 CR.
				</p>
				<Button class="launch-btn" onclick={() => onLaunch(count)} data-testid="launch-mission">
					LAUNCH MISSION
				</Button>
			</Card.Content>
		</Card.Root>
	</div>
</main>

<style>
	.setup { min-height: 100dvh; display: grid; place-items: center; padding: 20px 14px; background: radial-gradient(ellipse 70% 50% at 50% -10%, #10203c 0%, var(--background) 65%); overflow-x: hidden; }
	.frame { width: min(560px, 100%); text-align: center; }
	.kicker { font-family: var(--font-mono); font-size: 11px; letter-spacing: .22em; color: var(--signal-ion); margin: 0 0 8px; }
	h1 { font-family: var(--font-display); font-size: clamp(34px, 8vw, 52px); font-weight: 700; letter-spacing: .04em; margin: 0; }
	.sub { color: var(--muted-foreground); margin: 8px 0 22px; }
	:global(.panel) { text-align: left; }
	.counts { display: flex; gap: 8px; }
	:global(.count-btn) { flex: 1; min-height: 44px; }
	.seats { display: grid; gap: 6px; }
	.seat { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border: 1px solid var(--border); border-left: 4px solid var(--livery); border-radius: 8px; background: var(--surface-elevated); font-family: var(--font-mono); font-size: 12px; }
	.seat-num { color: var(--micro-foreground); }
	.seat-name { font-weight: 700; flex: 1; }
	.seat-hull { color: var(--livery); letter-spacing: .08em; }
	.brief { color: var(--muted-foreground); font-size: 13px; line-height: 1.55; margin: 0; }
	:global(.launch-btn) { min-height: 52px; width: 100%; font-family: var(--font-display); font-size: 17px; letter-spacing: .12em; }
	@media (max-width: 640px) {
		.seat-hull { display: none; }
	}
</style>
