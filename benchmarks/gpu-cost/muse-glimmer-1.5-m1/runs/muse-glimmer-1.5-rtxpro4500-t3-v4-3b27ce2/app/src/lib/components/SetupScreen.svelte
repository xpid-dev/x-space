<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { HULLS } from "./board/ship-data";
	import ShipToken from "./board/ShipToken.svelte";

	interface Props {
		onLaunch: (playerCount: 2 | 3 | 4) => void;
	}

	let { onLaunch }: Props = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup-screen">
	<div class="setup-inner">
		<header class="title-block">
			<div class="mono eyebrow">CASSINI TELEMETRY · MISSION BRIEFING</div>
			<h1>SPACE MONOPOLY</h1>
			<p class="subtitle">28 sectors. Four wormholes of fate. Last fleet standing takes the ring.</p>
		</header>

		<Card class="briefing">
			<CardHeader>
				<CardTitle>FLEET CONFIGURATION</CardTitle>
				<CardDescription>Select the number of commanders. Ships deploy to Earth (Sector 00) with 1,500 CR each.</CardDescription>
			</CardHeader>
			<CardContent class="briefing-body">
				<div class="count-row" role="group" aria-label="Player count">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={playerCount === count ? "default" : "secondary"}
							size="lg"
							class="count-btn min-h-11"
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count as 2 | 3 | 4)}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>

				<div class="fleet-grid">
					{#each HULLS.slice(0, playerCount) as hull, i (hull.id)}
						<div class="seat-card" style:border-top-color={hull.livery}>
							<span class="seat-token"><ShipToken playerIndex={i} space={0} /></span>
							<div class="mono seat-callsign" style:color={hull.livery}>{hull.callsign}</div>
							<div class="seat-hull">{hull.name} hull</div>
							<div class="mono seat-readout">1,500 CR · SECTOR 00</div>
						</div>
					{/each}
				</div>

				<Button size="lg" class="launch min-h-12 w-full" onclick={() => onLaunch(playerCount)}>
					LAUNCH MISSION
				</Button>

				<p class="mono rules-note">
					ROLL 2D6 · WORMHOLES WARP +14 · LAND ON 14 AND THE EVENT HORIZON CLAIMS YOU
				</p>
			</CardContent>
		</Card>
	</div>
</main>

<style>
	.setup-screen {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100dvh;
		padding: 20px 16px;
		background:
			radial-gradient(circle at 20% 15%, rgba(143, 123, 255, 0.12), transparent 45%),
			radial-gradient(circle at 85% 80%, rgba(75, 225, 255, 0.1), transparent 45%),
			#060a13;
	}
	.setup-inner {
		width: min(680px, 100%);
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.title-block {
		text-align: center;
	}
	.eyebrow {
		font-size: 11px;
		letter-spacing: 0.22em;
		color: #4be1ff;
	}
	h1 {
		font-family: "Chakra Petch", sans-serif;
		font-weight: 700;
		font-size: clamp(38px, 9vw, 64px);
		line-height: 1;
		letter-spacing: 0.04em;
		color: #e9eefb;
		margin-top: 8px;
	}
	.subtitle {
		color: #9aa7c0;
		margin-top: 10px;
		font-size: 15px;
	}
	:global(.briefing) {
		background: #0a101d;
		border-color: #2a3852;
	}
	:global(.briefing-body) {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.count-row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	:global(.count-btn) {
		flex: 1;
		min-width: 120px;
		font-family: "Chakra Petch", sans-serif;
		font-weight: 700;
		letter-spacing: 0.06em;
	}
	.fleet-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 10px;
	}
	.seat-card {
		border: 1px solid #1b2537;
		border-top: 3px solid #4be1ff;
		border-radius: 8px;
		padding: 12px;
		background: #111b2f;
		text-align: center;
	}
	.seat-token {
		display: inline-flex;
		width: 44px;
		height: 44px;
	}
	.seat-callsign {
		font-weight: 700;
		font-size: 13px;
		margin-top: 6px;
	}
	.seat-hull {
		font-size: 12px;
		color: #9aa7c0;
	}
	.seat-readout {
		font-size: 10px;
		letter-spacing: 0.1em;
		color: #8493ad;
		margin-top: 4px;
	}
	:global(.launch) {
		background: #4be1ff;
		color: #03121a;
		font-family: "Chakra Petch", sans-serif;
		font-weight: 700;
		font-size: 17px;
		letter-spacing: 0.1em;
	}
	.rules-note {
		text-align: center;
		font-size: 10px;
		letter-spacing: 0.12em;
		color: #8493ad;
	}
</style>
