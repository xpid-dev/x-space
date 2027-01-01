<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import { HULLS } from "$lib/fleet.js";
	import ShipToken from "../board/ShipToken.svelte";
	import type { Player } from "$lib/engine/types.js";

	interface Props {
		playerCount: number;
		onLaunch: () => void;
	}
	let { playerCount = $bindable(), onLaunch }: Props = $props();

	function previewPlayer(index: number): Player {
		const hull = HULLS[index];
		if (!hull) throw new RangeError(`No hull for seat ${index}`);
		return { id: index, name: `Player ${index + 1}`, hull: hull.id, color: hull.color, position: 0, credits: 1500, inBlackHole: false, blackHoleTurns: 0 };
	}
</script>

<main class="setup">
	<header class="setup-header">
		<Badge variant="outline" class="font-mono">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</Badge>
		<h1>SPACE MONOPOLY</h1>
		<p>MISSION BRIEFING &amp; FLEET CONFIGURATION — 28 sectors. One Earth. No mercy.</p>
	</header>

	<Card class="setup-card">
		<CardHeader>
			<CardTitle class="tracking-[0.16em]">FLEET SEATS</CardTitle>
		</CardHeader>
		<CardContent>
			<div class="count-row" role="group" aria-label="Number of players">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? "default" : "secondary"}
						class="count-btn"
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count)}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>

			<div class="seats">
				{#each Array.from({ length: playerCount }, (_, i) => i) as index (index)}
					{@const hull = HULLS[index]}
					{#if hull}
						<div class="seat" style="--livery: {hull.color}">
							<div class="seat-token"><ShipToken player={previewPlayer(index)} position={0} active={false} /></div>
							<div>
								<p class="seat-name">SEAT {index + 1} · {hull.name.toUpperCase()}</p>
								<p class="seat-tag">{hull.tagline}</p>
							</div>
							<Badge variant="outline" class="font-mono">1,500 CR</Badge>
						</div>
					{/if}
				{/each}
			</div>

			<p class="brief">
				Roll the dice, fly the ring, warp through both wormholes — and don't stop at the Black Hole.
				Pass Earth for +200 CR. Survive the mission.
			</p>

			<Button class="launch-btn" onclick={onLaunch}>LAUNCH MISSION</Button>
		</CardContent>
	</Card>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 18px;
		padding: 24px 16px;
		background:
			radial-gradient(circle at 30% 20%, rgba(75, 225, 255, 0.09), transparent 45%),
			radial-gradient(circle at 75% 85%, rgba(143, 123, 255, 0.1), transparent 50%),
			var(--background);
	}
	.setup-header {
		text-align: center;
		max-width: 640px;
	}
	.setup-header h1 {
		font-size: clamp(34px, 7vw, 64px);
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1.05;
		margin: 12px 0 8px;
	}
	.setup-header p {
		color: var(--muted-foreground);
		font-family: "Spline Sans Mono", monospace;
		font-size: 13px;
		letter-spacing: 0.08em;
	}
	:global(.setup-card) {
		width: min(720px, 100%);
	}
	.count-row {
		display: flex;
		gap: 8px;
		margin-bottom: 14px;
	}
	:global(.count-btn) {
		flex: 1;
		min-height: 48px;
		font-family: "Spline Sans Mono", monospace;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.seats {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.seat {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px;
		border: 1px solid var(--border);
		border-left: 4px solid var(--livery);
		border-radius: 8px;
		background: rgba(6, 10, 19, 0.5);
	}
	.seat-token {
		width: 40px;
		height: 40px;
		flex: none;
	}
	.seat-name {
		font-weight: 700;
		letter-spacing: 0.08em;
		font-size: 14px;
	}
	.seat-tag {
		font-size: 12px;
		color: var(--muted-foreground);
	}
	.brief {
		margin: 14px 0;
		color: var(--muted-foreground);
		line-height: 1.5;
		font-size: 14px;
	}
	:global(.launch-btn) {
		width: 100%;
		min-height: 52px;
		font-size: 17px;
		font-weight: 700;
		letter-spacing: 0.16em;
	}
</style>
