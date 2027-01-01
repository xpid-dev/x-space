<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card } from "$lib/components/ui/card/index.js";
	import { HULLS, PLAYER_COLORS } from "$lib/engine/game.js";

	interface Props {
		onLaunch: (playerCount: number) => void;
	}
	let { onLaunch }: Props = $props();
	let playerCount = $state(2);
</script>

<main class="setup">
	<div class="setup-frame">
		<header class="setup-head">
			<p class="setup-kicker font-mono">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-sub">Mission Briefing &amp; Fleet Configuration</p>
		</header>

		<Card class="setup-card">
			<div class="setup-body">
				<section aria-label="Fleet size">
					<h2 class="section-title">COMMANDERS</h2>
					<div class="count-row" role="group" aria-label="Player count">
						{#each [2, 3, 4] as count (count)}
							<Button
								type="button"
								variant={playerCount === count ? "default" : "secondary"}
								size="lg"
								class="count-btn {playerCount === count ? 'count-selected' : ''}"
								aria-pressed={playerCount === count}
								onclick={() => (playerCount = count)}
							>
								{count} PLAYERS
							</Button>
						{/each}
					</div>
					<p class="setup-note font-mono">HOTSEAT · PASS &amp; PLAY · 28 SECTORS · START 1,500 CR</p>
				</section>

				<section aria-label="Fleet preview">
					<h2 class="section-title">FLEET MANIFEST</h2>
					<ul class="fleet">
						{#each Array.from({ length: playerCount }, (_, i) => i) as id (id)}
							<li class="fleet-card">
								<span class="fleet-dot" style="background: {PLAYER_COLORS[id]}"></span>
								<span class="fleet-name">Player {id + 1}</span>
								<Badge variant="outline">{HULLS[id]?.toUpperCase() ?? "VANGUARD"}</Badge>
								<span class="font-mono fleet-credits">1,500 CR</span>
							</li>
						{/each}
					</ul>
				</section>

				<section class="briefing" aria-label="Mission briefing">
					<h2 class="section-title">MISSION BRIEFING</h2>
					<ul>
						<li>Roll 2d6 and fly the ring. Passing Earth credits <strong>+200 CR</strong>.</li>
						<li>Wormholes warp <strong>7 ↔ 21</strong> — Beta's warp crosses Earth.</li>
						<li>Land on the Black Hole (14): escape with doubles or 50 CR fuel.</li>
					</ul>
				</section>

				<Button
					type="button"
					size="lg"
					class="launch-btn"
					onclick={() => onLaunch(playerCount)}
				>
					LAUNCH MISSION
				</Button>
			</div>
		</Card>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 16px;
		background:
			radial-gradient(circle at 50% 20%, rgba(75, 225, 255, 0.08), transparent 55%),
			radial-gradient(circle at 80% 80%, rgba(143, 123, 255, 0.1), transparent 50%),
			#060a13;
	}
	.setup-frame {
		width: min(680px, 100%);
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.setup-head {
		text-align: center;
	}
	.setup-kicker {
		font-size: 11px;
		letter-spacing: 0.18em;
		color: var(--signal-ion);
	}
	.setup-title {
		font-size: clamp(34px, 8vw, 56px);
		font-weight: 700;
		letter-spacing: 0.04em;
		line-height: 1.05;
	}
	.setup-sub {
		color: var(--muted-foreground);
		letter-spacing: 0.08em;
	}
	:global(.setup-card) {
		background: linear-gradient(165deg, #111b2f, #0a101d);
	}
	.setup-body {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 18px;
	}
	.section-title {
		font-size: 12px;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
		margin-bottom: 8px;
	}
	.count-row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	:global(.count-btn) {
		min-height: 44px;
		min-width: 120px;
		flex: 1;
	}
	:global(.count-selected) {
		background: var(--signal-ion);
		color: #03121a;
	}
	.setup-note {
		font-size: 11px;
		letter-spacing: 0.08em;
		color: var(--micro-foreground);
		margin-top: 8px;
	}
	.fleet {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.fleet-card {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: rgba(17, 27, 47, 0.6);
	}
	.fleet-dot {
		width: 12px;
		height: 12px;
		border-radius: 999px;
		flex: none;
	}
	.fleet-name {
		font-weight: 600;
	}
	.fleet-credits {
		margin-left: auto;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.briefing ul {
		margin: 0;
		padding-left: 18px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		color: var(--muted-foreground);
		font-size: 14px;
		line-height: 1.45;
	}
	.briefing strong {
		color: var(--foreground);
	}
	:global(.launch-btn) {
		min-height: 52px;
		width: 100%;
		background: var(--signal-ion);
		color: #03121a;
		font-size: 16px;
		font-weight: 700;
		letter-spacing: 0.12em;
	}
</style>
