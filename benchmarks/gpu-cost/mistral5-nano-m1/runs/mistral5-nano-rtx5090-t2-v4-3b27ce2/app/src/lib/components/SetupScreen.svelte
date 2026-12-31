<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { HULLS, type PlayerCount } from '$lib/engine/types';
	import type { GameController } from '$lib/stores/game.svelte';
	import ShipToken from './board/ShipToken.svelte';
	import { FLEET_COLORS, HULL_LABELS, fleetColor } from './board/fleet';

	let { controller }: { controller: GameController } = $props();
	const counts: readonly PlayerCount[] = [2, 3, 4];

	onMount(() => window.scrollTo(0, 0));

	function selectCount(count: PlayerCount): void {
		controller.playerCount = count;
	}
</script>

<div class="setup-screen">
	<div class="orbital-grid" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-lockup">
			<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
			<div><strong>SPACE MONOPOLY</strong><span>ORBITAL FLIGHT DECK // CASSINI TELEMETRY</span></div>
		</div>
		<span class="header-code">SM–28 / HOTSEAT COMMAND</span>
	</header>

	<main class="setup-main">
		<Card class="setup-card">
			<CardHeader class="setup-card-header">
				<div>
					<span class="setup-eyebrow">MISSION BRIEFING // NEW GAME</span>
					<CardTitle>Fleet Configuration</CardTitle>
				</div>
				<span class="clearance">CLEARANCE<br />ION–04</span>
			</CardHeader>
			<CardContent class="setup-card-content">
				<section class="mission-copy" aria-label="Mission briefing">
					<h1>Claim the<br /><span>orbital ring.</span></h1>
					<p>Twenty-eight sectors. Two to four commanders. One fast-paced hotseat mission across the solar system.</p>
					<div class="mission-parameters">
						<span class="parameter-label">MISSION PARAMETERS</span>
						<div><span>FLIGHT PROFILE</span><strong>STANDARD</strong></div>
						<div><span>SECTOR RING</span><strong>28 / CLOCKWISE</strong></div>
						<div><span>MODE</span><strong>LOCAL HOTSEAT</strong></div>
					</div>
					<div class="dispatch-note"><span class="note-line"></span><p>Launch when all fleet seats are assigned. Earth grant and wormhole telemetry are live from the first roll.</p></div>
				</section>

				<section class="fleet-config" aria-label="Fleet configuration">
					<div class="config-heading">
						<div><span class="setup-eyebrow">FLEET SEATS</span><h2>Select commander count</h2></div>
						<div class="count-selector" role="group" aria-label="Player count">
							{#each counts as count (count)}
								<Button
									class="min-h-11 min-w-11 count-button"
									variant={controller.playerCount === count ? 'default' : 'outline'}
									aria-pressed={controller.playerCount === count}
									onclick={() => selectCount(count)}
								>{count} PILOTS</Button>
							{/each}
						</div>
					</div>

					<div class="seat-grid" style={`--seats: ${controller.playerCount}`}>
						{#each HULLS.slice(0, controller.playerCount) as hull, index (hull)}
							<article class="seat-card" data-seat={index}>
								<div class="seat-topline"><span>SEAT 0{index + 1}</span><span>HUMAN PILOT</span></div>
								<div class="seat-ship"><ShipToken hull={hull} color={fleetColor(index)} label={`${HULL_LABELS[hull]}-${index + 1}`} large /></div>
								<div class="seat-identity"><strong>{HULL_LABELS[hull]}-{index + 1}</strong><span>{hull.toUpperCase()} HULL</span></div>
								<div class="livery-row"><span class="livery-swatch" style={`--swatch: ${fleetColor(index)}`}></span><span>LIVERY // {FLEET_COLORS[index] === fleetColor(index) ? 'ASSIGNED' : 'STANDBY'}</span></div>
							</article>
						{/each}
					</div>

					<div class="launch-row">
						<div><span class="setup-eyebrow">READY FOR DEPLOYMENT</span><p>{controller.playerCount} commanders · all ships docked at Earth</p></div>
						<Button class="h-12 min-w-44 launch-button" onclick={() => controller.launch(controller.playerCount)} data-action="launch">LAUNCH MISSION</Button>
					</div>
				</section>
			</CardContent>
		</Card>
	</main>
	<footer class="setup-footer"><span>CASSINI OPERATIONS // STATIC FLIGHT DECK</span><span>NO NETWORK // LOCAL MISSION</span></footer>
</div>

<style>
	.setup-screen {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(circle at 78% 18%, rgb(75 225 255 / 8%), transparent 28%),
			radial-gradient(circle at 12% 85%, rgb(143 123 255 / 9%), transparent 32%),
			var(--background);
	}
	.orbital-grid { position: absolute; inset: 0; pointer-events: none; opacity: .22; background-image: linear-gradient(rgb(75 225 255 / 8%) 1px, transparent 1px), linear-gradient(90deg, rgb(75 225 255 / 8%) 1px, transparent 1px); background-size: 56px 56px; mask-image: radial-gradient(circle at center, black, transparent 78%); }
	.setup-header, .setup-main, .setup-footer { position: relative; z-index: 1; width: 100%; }
	.setup-header { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 22px clamp(18px, 4vw, 64px); border-bottom: 1px solid var(--border); }
	.brand-lockup { display: flex; align-items: center; gap: 12px; }
	.brand-lockup strong { display: block; font-size: clamp(17px, 2vw, 25px); letter-spacing: .08em; }
	.brand-lockup div > span { display: block; margin-top: 3px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .14em; }
	.brand-mark { position: relative; display: block; width: 34px; height: 34px; border: 1px solid var(--signal-ion); border-radius: 50%; }
	.brand-mark i { position: absolute; display: block; width: 4px; height: 4px; background: var(--signal-ion); transform: rotate(45deg); }
	.brand-mark i:nth-child(1) { top: 5px; left: 14px; }.brand-mark i:nth-child(2) { bottom: 7px; left: 7px; }.brand-mark i:nth-child(3) { right: 6px; bottom: 8px; }
	.header-code, .clearance, .setup-footer { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .12em; }
	.setup-main { display: grid; flex: 1; place-items: center; padding: 28px clamp(18px, 4vw, 64px); }
	:global(.setup-card) { width: min(1180px, 100%); border-color: var(--border-strong); border-radius: 5px; background: linear-gradient(145deg, rgb(17 27 47 / 96%), var(--card)); box-shadow: 0 24px 70px rgb(0 0 0 / 40%); }
	:global(.setup-card-header) { flex-direction: row; align-items: center; justify-content: space-between; padding: 20px 24px 16px; border-bottom: 1px solid var(--border); }
	.setup-eyebrow, .parameter-label { color: var(--signal-ion); font-family: var(--font-mono); font-size: 9px; letter-spacing: .14em; }
	:global(.setup-card-header) :global(h3) { margin-top: 5px; font-size: clamp(22px, 3vw, 32px); letter-spacing: .03em; }
	.clearance { text-align: right; line-height: 1.6; }
	:global(.setup-card-content) { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 30px; padding: 26px 24px; }
	.mission-copy h1 { margin: 4px 0 16px; font-size: clamp(36px, 5vw, 66px); line-height: .95; letter-spacing: -.04em; }
	.mission-copy h1 span { color: var(--signal-ion); }
	.mission-copy > p { max-width: 360px; color: var(--muted-foreground); font-size: 14px; line-height: 1.55; }
	.mission-parameters { display: grid; gap: 9px; margin-top: 28px; padding-top: 17px; border-top: 1px solid var(--border); }
	.parameter-label { margin-bottom: 5px; }
	.mission-parameters div { display: flex; justify-content: space-between; gap: 12px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	.mission-parameters strong { color: var(--foreground); font-weight: 400; }
	.dispatch-note { display: flex; gap: 10px; margin-top: 28px; }
	.note-line { flex: none; width: 2px; background: var(--signal-mint); }
	.dispatch-note p { margin: 0; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; line-height: 1.55; }
	.fleet-config { min-width: 0; }
	.config-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 15px; }
	.config-heading h2 { margin: 4px 0 0; font-size: 17px; }
	.count-selector { display: flex; gap: 5px; }
	:global(.count-button) { padding-inline: 10px; font-family: var(--font-mono); font-size: 10px; }
	.seat-grid { display: grid; grid-template-columns: repeat(var(--seats), minmax(0, 1fr)); gap: 8px; }
	.seat-card { min-width: 0; padding: 10px; border: 1px solid var(--border-strong); border-radius: 3px; background: rgb(6 10 19 / 55%); }
	.seat-topline, .livery-row { display: flex; justify-content: space-between; gap: 5px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 7px; letter-spacing: .08em; }
	.seat-ship { display: grid; place-items: center; min-height: 92px; margin: 8px 0; background: radial-gradient(circle, rgb(75 225 255 / 8%), transparent 65%); }
	.seat-identity { display: flex; flex-direction: column; gap: 3px; }
	.seat-identity strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
	.seat-identity span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; }
	.livery-row { align-items: center; margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--border); }
	.livery-swatch { width: 10px; height: 10px; background: var(--swatch); box-shadow: 0 0 8px var(--swatch); }
	.launch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); }
	.launch-row p { margin: 4px 0 0; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	:global(.launch-button) { flex: none; font-weight: 700; letter-spacing: .06em; }
	.setup-footer { display: flex; justify-content: space-between; gap: 15px; padding: 14px clamp(18px, 4vw, 64px); border-top: 1px solid var(--border); font-size: 8px; }
	@media (max-width: 800px) {
		:global(.setup-card-content) { grid-template-columns: 1fr; gap: 24px; }
		.mission-copy h1 { font-size: 46px; }
		.mission-parameters { grid-template-columns: repeat(3, 1fr); }
		.parameter-label { grid-column: 1 / -1; }
		.mission-parameters div { flex-direction: column; gap: 4px; }
		.dispatch-note { display: none; }
	}
	@media (max-width: 599px) {
		.setup-screen { overflow: visible; }
		.setup-header { padding: 16px 14px; }
		.header-code { display: none; }
		.brand-lockup strong { font-size: 17px; }
		.brand-lockup div > span { font-size: 7px; }
		.setup-main { padding: 14px; }
		:global(.setup-card-header) { padding: 16px 14px 13px; }
		.clearance { display: none; }
		:global(.setup-card-content) { padding: 18px 14px; }
		.mission-copy h1 { font-size: 42px; }
		.mission-copy > p { font-size: 12px; }
		.mission-parameters { margin-top: 20px; }
		.config-heading { align-items: flex-start; flex-direction: column; }
		.count-selector { width: 100%; }
		:global(.count-button) { flex: 1; padding-inline: 5px; }
		.seat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.seat-ship { min-height: 72px; }
		.seat-ship :global(.ship-token) { width: 50px; height: 50px; }
		.launch-row { align-items: stretch; flex-direction: column; }
		:global(.launch-button) { width: 100%; }
		.setup-footer { padding: 12px 14px; font-size: 7px; }
		.setup-footer span:last-child { display: none; }
	}
</style>
