<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { createGame } from '$lib/engine/game';

	let { onStart }: { onStart: (playerCount: number) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
	const players = $derived(createGame(playerCount).players);
	const counts = [2, 3, 4] as const;
</script>

<main class="setup-screen" data-testid="setup-screen">
	<section class="setup-console">
		<header class="setup-header">
			<div class="mission-mark" aria-hidden="true"><span></span><span></span><span></span></div>
			<div>
				<p class="setup-kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
				<h1>SPACE <span>MONOPOLY</span></h1>
				<p class="setup-subtitle">Mission Briefing &amp; Fleet Configuration</p>
			</div>
			<div class="header-code">SM–01<br /><span>HOTSEAT LINK</span></div>
		</header>

		<div class="setup-grid">
			<Card class="briefing-card">
				<CardHeader class="briefing-header">
					<span class="panel-kicker">01 / MISSION BRIEFING</span>
					<CardTitle>Chart a course through the 28-sector ring.</CardTitle>
				</CardHeader>
				<CardContent class="briefing-copy">
					<p>Two to four commanders. One shared tactical table. Roll, fly, and outmaneuver the orbital hazards.</p>
					<div class="briefing-stats">
						<div><span>STARTING RESERVE</span><strong>1,500 CR</strong></div>
						<div><span>EARTH GRANT</span><strong>+200 CR</strong></div>
						<div><span>ESCAPE FUEL</span><strong>50 CR</strong></div>
					</div>
					<div class="mission-parameters">
						<span class="panel-kicker">MISSION PARAMETERS</span>
						<p><b>MODE</b> Standard hotseat</p>
						<p><b>RING</b> 28 sectors · clockwise</p>
						<p><b>HAZARDS</b> Wormholes + Event Horizon</p>
					</div>
				</CardContent>
			</Card>

			<Card class="fleet-card">
				<CardHeader class="fleet-header">
					<span class="panel-kicker">02 / FLEET CONFIGURATION</span>
					<CardTitle>Select command complement</CardTitle>
				</CardHeader>
				<CardContent class="fleet-config">
					<div class="count-label"><span>PLAYERS</span><span>2–4 HUMAN PILOTS</span></div>
					<div class="count-picker" role="group" aria-label="Player count">
						{#each counts as count (count)}
							<Button
								variant={playerCount === count ? 'default' : 'outline'}
								class="count-button"
								aria-pressed={playerCount === count}
								onclick={() => (playerCount = count)}
							>{count} Players</Button>
						{/each}
					</div>
					<div class="fleet-seats">
						{#each players as player (player.id)}
							<div class="setup-seat" style={`--livery: ${player.livery}`}>
								<ShipToken {player} compact />
								<div><strong>{player.name}</strong><span>{player.hull} · {player.livery.toUpperCase()}</span></div>
								<span class="seat-status">READY</span>
							</div>
						{/each}
					</div>
					<Button class="launch-button" onclick={() => onStart(playerCount)} data-testid="launch-mission">
						Launch Mission <span aria-hidden="true">→</span>
					</Button>
				</CardContent>
			</Card>
		</div>
		<footer class="setup-footer"><span>SECURE LOCAL SESSION</span><span>NO NETWORK · NO SERVER</span><span> Cassini OS 1.0</span></footer>
	</section>
</main>

<style>
	.setup-screen { min-height: 100dvh; padding: 24px; overflow-x: hidden; background: radial-gradient(circle at 75% 15%, rgb(75 225 255 / 8%), transparent 32%), radial-gradient(circle at 15% 85%, rgb(143 123 255 / 7%), transparent 35%), var(--background); }
	.setup-console { width: min(1180px, 100%); min-height: calc(100dvh - 48px); margin: 0 auto; padding: 28px; border: 1px solid var(--border-strong); border-radius: 12px; background: linear-gradient(145deg, rgb(17 27 47 / 92%), rgb(6 10 19 / 97%)); box-shadow: 0 25px 80px rgb(0 0 0 / 45%), inset 0 1px rgb(233 238 251 / 8%); }
	.setup-header { display: flex; align-items: center; gap: 18px; padding-bottom: 24px; border-bottom: 1px solid var(--border); }
	.mission-mark { position: relative; width: 58px; height: 58px; flex: none; border: 1px solid var(--primary); border-radius: 50%; box-shadow: 0 0 20px rgb(75 225 255 / 15%); }
	.mission-mark span { position: absolute; inset: 8px; border: 1px solid var(--signal-violet); border-radius: 50%; transform: rotate(35deg) scaleY(.35); }
	.mission-mark span:nth-child(2) { inset: 15px; border-color: var(--signal-mint); transform: rotate(-35deg) scaleY(.5); }
	.mission-mark span:nth-child(3) { inset: 25px; border: 0; background: var(--primary); box-shadow: 0 0 10px var(--primary); }
	.setup-kicker, .panel-kicker { margin: 0; font-family: var(--font-mono); font-size: 9px; letter-spacing: .16em; color: var(--primary); }
	.setup-header h1 { margin: 5px 0 0; font-size: clamp(28px, 4vw, 48px); line-height: .95; letter-spacing: .04em; }
	.setup-header h1 span { color: var(--primary); }
	.setup-subtitle { margin: 8px 0 0; color: var(--muted-foreground); font-size: 14px; letter-spacing: .05em; }
	.header-code { margin-left: auto; align-self: flex-start; font-family: var(--font-mono); font-size: 12px; line-height: 1.4; text-align: right; color: var(--foreground); }
	.header-code span { color: var(--micro-foreground); font-size: 8px; letter-spacing: .1em; }
	.setup-grid { display: grid; grid-template-columns: minmax(0, .95fr) minmax(0, 1.05fr); gap: 18px; padding: 24px 0; }
	:global(.briefing-card), :global(.fleet-card) { border-color: var(--border-strong); border-radius: 8px; background: rgb(10 16 29 / 85%); }
	:global(.briefing-card h3), :global(.fleet-card h3) { max-width: 390px; margin-top: 8px; font-size: 22px; line-height: 1.1; }
	:global(.briefing-copy), :global(.fleet-config) { display: flex; flex-direction: column; gap: 18px; }
	:global(.briefing-copy > p) { margin: 0; color: var(--muted-foreground); font-size: 14px; line-height: 1.55; }
	.briefing-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
	.briefing-stats div { padding: 10px 8px; border: 1px solid var(--border); border-radius: 4px; background: var(--surface-elevated); }
	.briefing-stats span { display: block; min-height: 22px; font-family: var(--font-mono); font-size: 7px; letter-spacing: .08em; color: var(--micro-foreground); }
	.briefing-stats strong { font-family: var(--font-mono); font-size: 14px; color: var(--signal-mint); }
	.mission-parameters { padding: 12px; border-left: 2px solid var(--signal-violet); background: rgb(143 123 255 / 6%); }
	.mission-parameters p { display: flex; justify-content: space-between; gap: 10px; margin: 9px 0 0; font-family: var(--font-mono); font-size: 10px; color: var(--muted-foreground); }
	.mission-parameters b { color: var(--foreground); font-weight: 400; }
	.count-label { display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; color: var(--muted-foreground); }
	.count-picker { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
	:global(.count-button) { min-height: 44px; }
	.fleet-seats { display: flex; flex-direction: column; gap: 7px; }
	.setup-seat { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 10px; border: 1px solid var(--border); border-left: 2px solid var(--livery); border-radius: 4px; background: var(--surface-elevated); }
	.setup-seat div { display: flex; flex-direction: column; gap: 3px; }
	.setup-seat strong { font-size: 13px; }
	.setup-seat div span { font-family: var(--font-mono); font-size: 8px; color: var(--muted-foreground); text-transform: uppercase; }
	.seat-status { margin-left: auto; font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; color: var(--signal-mint); }
	:global(.launch-button) { min-height: 52px; justify-content: space-between; padding-inline: 18px; background: var(--primary); color: var(--primary-foreground); font-size: 15px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
	.setup-footer { display: flex; justify-content: space-between; gap: 10px; padding-top: 14px; border-top: 1px solid var(--border); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; color: var(--micro-foreground); }
	@media (max-width: 700px) {
		.setup-screen { padding: 10px; }
		.setup-console { min-height: calc(100dvh - 20px); padding: 16px 12px; }
		.setup-header { gap: 10px; padding-bottom: 16px; }
		.mission-mark { width: 42px; height: 42px; }
		.setup-kicker { font-size: 7px; }
		.setup-header h1 { font-size: 29px; }
		.setup-subtitle { font-size: 11px; }
		.header-code { display: none; }
		.setup-grid { grid-template-columns: 1fr; gap: 12px; padding: 12px 0; }
		:global(.briefing-card h3), :global(.fleet-card h3) { font-size: 19px; }
		:global(.briefing-header), :global(.fleet-header) { padding: 10px; }
		:global(.briefing-copy) { gap: 8px; }
		:global(.fleet-config) { gap: 13px; }
		.mission-parameters { padding: 8px; }
		.briefing-stats span { font-size: 6px; }
		.briefing-stats strong { font-size: 12px; }
		:global(.count-button), :global(.launch-button) { min-height: 44px; }
		.setup-footer { flex-wrap: wrap; font-size: 7px; }
	}
</style>
