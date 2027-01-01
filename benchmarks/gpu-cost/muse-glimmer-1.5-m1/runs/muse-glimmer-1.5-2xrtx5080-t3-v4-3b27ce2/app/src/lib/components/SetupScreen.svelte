<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { FLEET } from "$lib/engine/game";
	import type { Player } from "$lib/engine/types";

	let { onLaunch }: { onLaunch: (playerCount: number) => void } = $props();
	let playerCount = $state(2);

	function previewPlayer(i: number): Player {
		const f = FLEET[i] as (typeof FLEET)[number];
		return { id: i, name: `${f.name}-${i + 1}`, credits: 1500, position: 0, inBlackHole: false, blackHoleTurns: 0, hull: f.hull, color: f.color };
	}
</script>

<main class="setup" aria-label="Mission briefing and fleet configuration">
	<div class="reticle" aria-hidden="true"></div>
	<header class="title-block">
		<p class="micro">Orbital Flight Deck · Cassini Telemetry</p>
		<h1>SPACE MONOPOLY</h1>
		<p class="subtitle">Mission Briefing &amp; Fleet Configuration — 28 sectors. One ring. Last fleet standing.</p>
	</header>

	<Card class="relative w-[min(640px,100%)] border-[var(--border-strong)] bg-[linear-gradient(180deg,var(--surface-elevated),var(--card))] shadow-[0_18px_40px_rgba(0,0,0,0.65)]">
		<CardHeader>
			<CardTitle>Fleet Seats</CardTitle>
		</CardHeader>
		<CardContent class="flex flex-col gap-4">
			<div class="count-row" role="group" aria-label="Player count">
				{#each [2, 3, 4] as n (n)}
					<Button
						variant={playerCount === n ? "default" : "outline"}
						size="lg"
						class="min-h-12 flex-1 basis-28 font-[family-name:var(--font-display)] font-bold"
						aria-pressed={playerCount === n}
						onclick={() => (playerCount = n)}
					>{n} PLAYERS</Button>
				{/each}
			</div>
			<ul class="seats">
				{#each Array.from({ length: playerCount }, (_, i) => i) as i (i)}
					<li class="seat" style="--livery:{FLEET[i]?.color}">
						<span class="seat-token"><ShipToken player={previewPlayer(i)} position={0} /></span>
						<span class="seat-info">
							<span class="seat-name">{FLEET[i]?.name} · Seat {i + 1}</span>
							<span class="seat-meta">{FLEET[i]?.hull.toUpperCase()} HULL · 1,500 CR · HUMAN PILOT</span>
						</span>
						<Badge variant="secondary">READY</Badge>
					</li>
				{/each}
			</ul>
			<p class="brief">
				Roll 2D6, fly the ring, warp through the Wormholes, and do not land on the Black Hole at Sector 14.
				Pass Earth for a <span class="grant">+200 CR</span> Mission Grant. Full rules arrive with the Flight Manual.
			</p>
			<Button size="lg" class="min-h-[52px] w-full font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.12em] bg-[var(--signal-ion)] text-[#03121a]" onclick={() => onLaunch(playerCount)}>LAUNCH MISSION</Button>
		</CardContent>
	</Card>
</main>

<style>
	.setup { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 20px 16px; box-sizing: border-box; background: radial-gradient(circle at 50% 30%, rgba(75, 225, 255, 0.08), transparent 55%), var(--background); position: relative; overflow-x: hidden; }
	.reticle { position: absolute; width: min(70vmin, 520px); aspect-ratio: 1; border: 1px dashed rgba(75, 225, 255, 0.25); border-radius: 50%; pointer-events: none; }
	.title-block { text-align: center; position: relative; }
	.micro { font-family: var(--font-mono); font-size: 0.65rem; letter-spacing: 0.22em; text-transform: uppercase; color: var(--micro-foreground); }
	h1 { font-family: var(--font-display); font-size: clamp(2.2rem, 8vw, 4rem); font-weight: 700; letter-spacing: 0.06em; line-height: 1; margin: 6px 0; text-shadow: 0 0 24px rgba(75, 225, 255, 0.35); }
	.subtitle { color: var(--muted-foreground); font-size: 0.95rem; }
	.count-row { display: flex; gap: 8px; flex-wrap: wrap; }
	.seats { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
	.seat { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border: 1px solid var(--border); border-left: 3px solid var(--livery); border-radius: 8px; background: rgba(6, 10, 19, 0.5); }
	.seat-token { width: 40px; height: 40px; flex: none; }
	.seat-info { display: flex; flex-direction: column; }
	.seat-name { font-family: var(--font-display); font-weight: 600; }
	.seat-meta { font-family: var(--font-mono); font-size: 0.62rem; letter-spacing: 0.1em; color: var(--muted-foreground); }
	.brief { color: var(--muted-foreground); font-size: 0.88rem; line-height: 1.5; }
	.grant { color: var(--signal-mint); font-family: var(--font-mono); }
</style>
