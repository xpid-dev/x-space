<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { BLACK_HOLE_ESCAPE_COST } from '$lib/engine/board';
	import type { PlayerCount } from '$lib/engine/types';
	import ShipToken from '$lib/components/board/ShipToken.svelte';

	let { onStart }: { onStart: (count: PlayerCount) => void } = $props();
	let playerCount = $state<PlayerCount>(2);
	const fleet = [
		{ callsign: 'VANGUARD-1', hull: 'vanguard', livery: '#4be1ff' },
		{ callsign: 'CASSINI-2', hull: 'cassini', livery: '#ffb84d' },
		{ callsign: 'HELIOS-3', hull: 'helios', livery: '#4fe3a5' },
		{ callsign: 'AEGIS-4', hull: 'aegis', livery: '#c59bff' },
	] as const;
</script>

<main class="setup-screen">
	<div class="setup-atmosphere" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-mark" aria-hidden="true"><span></span><i></i></div>
		<div>
			<p class="eyebrow">CASSINI TELEMETRY · MISSION CONTROL</p>
			<h1>SPACE <span>MONOPOLY</span></h1>
			<p class="subtitle">ORBITAL FLIGHT DECK / TACTICAL STAR CHART</p>
		</div>
		<Badge variant="outline" class="mission-badge">M1 · MOVEMENT POC</Badge>
	</header>

	<div class="setup-layout">
		<Card class="briefing-card">
			<div class="panel-heading"><span class="panel-number">01</span><div><p class="eyebrow">MISSION BRIEFING</p><h2>Own the orbital ring.</h2></div></div>
			<p class="briefing-copy">Command a fleet across 28 sectors. Pass Earth for mission grants, ride the wormhole network, and keep your hull clear of the Event Horizon.</p>
			<div class="briefing-stats">
				<div><strong>28</strong><span>SECTORS</span></div>
				<div><strong>2D6</strong><span>MOVEMENT</span></div>
				<div><strong>+200</strong><span>EARTH GRANT</span></div>
			</div>
			<div class="briefing-rule"><span class="rule-line"></span><p><strong>FLIGHT DIRECTIVE</strong> Roll doubles or burn {BLACK_HOLE_ESCAPE_COST} CR fuel to escape a Black Hole trap.</p></div>
		</Card>

		<Card class="fleet-card">
			<div class="panel-heading"><span class="panel-number">02</span><div><p class="eyebrow">FLEET CONFIGURATION</p><h2>Select mission seats.</h2></div></div>
			<div class="seat-picker" role="group" aria-label="Fleet size">
				{#each [2, 3, 4] as count (count)}
					<Button
						variant={playerCount === count ? 'default' : 'outline'}
						class="seat-button"
						aria-pressed={playerCount === count}
						data-player-count={count}
						onclick={() => (playerCount = count as PlayerCount)}
					>{count} Players</Button>
				{/each}
			</div>
			<div class="seat-grid">
				{#each fleet as ship, index (ship.callsign)}
					<div class="seat" class:standby={index >= playerCount} style:--livery={ship.livery}>
						<div class="seat-ship"><ShipToken hull={ship.hull} livery={ship.livery} callsign={ship.callsign} active={index < playerCount} /></div>
						<div><span class="seat-index">SEAT 0{index + 1}</span><h3>{ship.callsign}</h3><p>{ship.hull.toUpperCase()} HULL</p></div>
						<Badge variant={index < playerCount ? 'outline' : 'secondary'}>{index < playerCount ? 'READY' : 'STANDBY'}</Badge>
					</div>
				{/each}
			</div>
			<p class="configuration-note">Hotseat configuration · callsigns and liveries are assigned by mission control.</p>
		</Card>
	</div>

	<footer class="launch-bar">
		<div class="launch-readout"><span class="status-light"></span><div><span class="eyebrow">MISSION PARAMETERS</span><strong>{playerCount} HUMAN PILOTS · STANDARD PACE</strong></div></div>
		<Button class="launch-button" data-action="launch" onclick={() => onStart(playerCount)}>Launch Mission <span aria-hidden="true">↗</span></Button>
	</footer>
</main>

<style>
	.setup-screen { position: relative; display: flex; flex-direction: column; gap: 24px; min-height: 100dvh; padding: 28px clamp(18px, 4vw, 64px); overflow: hidden; background: radial-gradient(circle at 75% 15%, rgb(75 225 255 / 8%), transparent 32%), radial-gradient(circle at 15% 85%, rgb(143 123 255 / 8%), transparent 35%), var(--background); }
	.setup-atmosphere { position: absolute; inset: 0; z-index: -1; opacity: .45; background-image: linear-gradient(rgb(42 56 82 / 16%) 1px, transparent 1px), linear-gradient(90deg, rgb(42 56 82 / 16%) 1px, transparent 1px); background-size: 64px 64px; mask-image: linear-gradient(to bottom, black, transparent 90%); }
	.setup-header { display: flex; align-items: center; gap: 16px; max-width: 1440px; width: 100%; margin: 0 auto; padding-bottom: 20px; border-bottom: 1px solid var(--border-strong); }
	.brand-mark { position: relative; width: 52px; height: 52px; flex: 0 0 52px; border: 1px solid var(--signal-ion); border-radius: 50%; box-shadow: 0 0 18px rgb(75 225 255 / 15%); }
	.brand-mark span { position: absolute; inset: 10px; border: 1px solid var(--signal-violet); border-radius: 50%; transform: rotate(35deg) scaleY(.45); }
	.brand-mark i { position: absolute; left: 23px; top: 5px; width: 5px; height: 5px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 8px var(--signal-mint); }
	.eyebrow { margin: 0; color: var(--micro-foreground); font: 500 9px/1.2 var(--font-mono); letter-spacing: .16em; }
	.setup-header h1 { margin: 5px 0 3px; font: 700 clamp(25px, 4vw, 46px)/.95 var(--font-sans); letter-spacing: .04em; }
	.setup-header h1 span { color: var(--signal-ion); }
	.subtitle { margin: 0; color: var(--muted-foreground); font: 500 10px/1 var(--font-mono); letter-spacing: .12em; }
	:global(.mission-badge) { margin-left: auto; color: var(--signal-mint); font-family: var(--font-mono); white-space: nowrap; }
	.setup-layout { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 20px; width: 100%; max-width: 1440px; margin: 0 auto; flex: 1; }
	:global(.briefing-card), :global(.fleet-card) { position: relative; padding: clamp(18px, 2.5vw, 30px); border-color: var(--border-strong); border-radius: 10px; background: linear-gradient(145deg, rgb(17 27 47 / 95%), rgb(7 13 24 / 96%)); box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 16px 40px rgb(0 0 0 / 25%); }
	:global(.briefing-card)::after, :global(.fleet-card)::after { position: absolute; right: 10px; bottom: 10px; width: 18px; height: 18px; border-right: 1px solid var(--signal-ion); border-bottom: 1px solid var(--signal-ion); content: ''; opacity: .65; }
	.panel-heading { display: flex; align-items: flex-start; gap: 12px; }
	.panel-number { display: grid; place-items: center; width: 28px; height: 28px; flex: 0 0 28px; border: 1px solid var(--signal-ion); color: var(--signal-ion); font: 600 10px/1 var(--font-mono); }
	.panel-heading h2 { margin: 6px 0 0; font: 600 clamp(19px, 2vw, 26px)/1.05 var(--font-sans); }
	.briefing-copy { max-width: 48ch; margin: 24px 0; color: var(--muted-foreground); font: 400 14px/1.55 var(--font-sans); }
	.briefing-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
	.briefing-stats div { display: flex; flex-direction: column; gap: 6px; padding: 12px 8px; border: 1px solid var(--border); background: rgb(6 10 19 / 45%); }
	.briefing-stats strong { color: var(--signal-mint); font: 600 21px/1 var(--font-mono); }
	.briefing-stats span { color: var(--micro-foreground); font: 500 8px/1 var(--font-mono); letter-spacing: .1em; }
	.briefing-rule { display: flex; gap: 12px; align-items: flex-start; margin-top: 24px; padding-top: 18px; border-top: 1px solid var(--border); }
	.rule-line { width: 3px; height: 34px; flex: 0 0 3px; background: var(--signal-crimson); }
	.briefing-rule p { margin: 0; color: var(--muted-foreground); font: 400 12px/1.45 var(--font-sans); }
	.briefing-rule strong { display: block; margin-bottom: 4px; color: var(--signal-crimson); font: 600 9px/1 var(--font-mono); letter-spacing: .12em; }
	.seat-picker { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 24px 0 16px; }
	:global(.seat-button) { min-height: 44px; font: 600 12px/1 var(--font-sans); }
	.seat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
	.seat { display: flex; align-items: center; gap: 9px; min-width: 0; min-height: 76px; padding: 9px; border: 1px solid color-mix(in srgb, var(--livery) 45%, var(--border)); border-radius: 6px; background: color-mix(in srgb, var(--livery) 6%, var(--card)); }
	.seat.standby { border-style: dashed; background: var(--card); }
	.seat.standby .seat-ship { opacity: .45; }
	.seat-ship { width: 42px; height: 42px; flex: 0 0 42px; }
	.seat > div:nth-child(2) { min-width: 0; flex: 1; }
	.seat-index { color: var(--micro-foreground); font: 500 8px/1 var(--font-mono); letter-spacing: .1em; }
	.seat h3 { margin: 5px 0 4px; overflow: hidden; font: 600 12px/1 var(--font-sans); text-overflow: ellipsis; white-space: nowrap; }
	.seat p { margin: 0; color: var(--livery); font: 500 8px/1 var(--font-mono); }
	.seat :global(.badge) { padding: 3px 4px; font: 500 7px/1 var(--font-mono); }
	.configuration-note { margin: 15px 0 0; color: var(--micro-foreground); font: 400 10px/1.4 var(--font-sans); }
	.launch-bar { display: flex; align-items: center; justify-content: space-between; gap: 20px; width: 100%; max-width: 1440px; margin: 0 auto; padding: 16px 0 0; border-top: 1px solid var(--border-strong); }
	.launch-readout { display: flex; align-items: center; gap: 10px; }
	.status-light { width: 8px; height: 8px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 10px var(--signal-mint); }
	.launch-readout div { display: flex; flex-direction: column; gap: 5px; }
	.launch-readout strong { font: 500 11px/1 var(--font-mono); letter-spacing: .06em; }
	:global(.launch-button) { min-width: 210px; min-height: 52px; background: var(--signal-ion); color: var(--primary-foreground); font: 700 14px/1 var(--font-sans); letter-spacing: .1em; text-transform: uppercase; box-shadow: 0 0 20px rgb(75 225 255 / 18%); }
	:global(.launch-button):hover { background: var(--primary-hover); }
	@media (max-width: 800px) {
		.setup-screen { gap: 18px; padding: 20px 16px; overflow: visible; }
		.setup-header { flex-wrap: wrap; }
		:global(.mission-badge) { margin-left: 0; }
		.setup-layout { grid-template-columns: 1fr; }
		.briefing-copy { margin: 18px 0; }
		.launch-bar { align-items: stretch; flex-direction: column; }
		:global(.launch-button) { width: 100%; }
	}
	@media (max-width: 480px) {
		.setup-screen { padding: 18px 12px; }
		.setup-header { gap: 11px; }
		.brand-mark { width: 42px; height: 42px; flex-basis: 42px; }
		.brand-mark i { left: 18px; }
		.setup-header h1 { font-size: 27px; }
		.subtitle { font-size: 8px; }
		:global(.mission-badge) { font-size: 8px; }
		:global(.briefing-card), :global(.fleet-card) { padding: 16px; }
		.seat-picker { gap: 5px; }
		:global(.seat-button) { min-height: 48px; padding: 4px; font-size: 11px; }
		.seat-grid { grid-template-columns: 1fr; }
		.seat { min-height: 70px; }
		.briefing-stats strong { font-size: 18px; }
		.briefing-stats span { font-size: 7px; }
		.launch-readout strong { font-size: 9px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.setup-screen * { animation: none !important; transition: none !important; }
	}
</style>
