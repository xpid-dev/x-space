<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { BOARD_SIZE, EARTH_GRANT, STARTING_CREDITS } from '$lib/engine/types';
	import type { HullId, LiveryId, PlayerCount } from '$lib/engine/types';
	import ShipToken from './board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();
	let playerCount = $state<PlayerCount>(2);
	const counts = [2, 3, 4] as const;
	const seats: readonly { hull: HullId; livery: LiveryId; name: string; role: string }[] = [
		{ hull: 'vanguard', livery: 'ion', name: 'Vanguard-1', role: 'DELTA INTERCEPTOR' },
		{ hull: 'cassini', livery: 'amber', name: 'Cassini-2', role: 'DEEP-SPACE PROBE' },
		{ hull: 'helios', livery: 'violet', name: 'Helios-3', role: 'SOLAR CLIPPER' },
		{ hull: 'aegis', livery: 'mint', name: 'Aegis-4', role: 'ARMORED CRUISER' },
	];
	let visibleSeats = $derived(seats.slice(0, playerCount));
	const startingCredits = new Intl.NumberFormat('en-US').format(STARTING_CREDITS);
</script>

<main class="setup-screen">
	<header class="setup-header">
		<div class="setup-brand-mark" aria-hidden="true">
			<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="12" /><ellipse cx="32" cy="32" rx="28" ry="10" transform="rotate(-25 32 32)" /><path d="M32 3v8M32 53v8M3 32h8M53 32h8" /></svg>
		</div>
		<div>
			<p class="setup-kicker">CASSINI TELEMETRY · MISSION CONTROL</p>
			<h1>SPACE <span>MONOPOLY</span></h1>
			<p class="setup-subtitle">ORBITAL FLIGHT DECK / TACTICAL STAR CHART</p>
		</div>
		<div class="header-status"><span class="status-light"></span> SYSTEMS NOMINAL</div>
	</header>

	<div class="setup-layout">
		<Card class="setup-panel">
			<section class="panel-inner briefing-panel" aria-labelledby="briefing-title">
				<div class="panel-heading"><span class="panel-number">01</span><div><p class="micro-label">MISSION BRIEFING</p><h2 id="briefing-title">CLAIM THE ORBIT</h2></div></div>
				<p class="briefing-copy">{BOARD_SIZE} sectors. One clockwise ring. Build your fleet, collect mission grants, and outmaneuver every rival commander.</p>
				<div class="briefing-grid">
					<div><span class="briefing-icon earth-icon" aria-hidden="true"></span><strong>{BOARD_SIZE} SECTORS</strong><small>FIXED CLOCKWISE RING</small></div>
					<div><span class="briefing-icon warp-icon" aria-hidden="true"></span><strong>2D6 FLIGHT</strong><small>TILE-BY-TILE MOVEMENT</small></div>
					<div><span class="briefing-icon grant-icon" aria-hidden="true"></span><strong>+{EARTH_GRANT} CR</strong><small>EARTH MISSION GRANT</small></div>
				</div>
				<div class="mission-parameters"><span class="micro-label">MISSION PARAMETERS</span><div><span>MODE</span><strong>STANDARD HOTSEAT</strong></div><div><span>FLEET SEATS</span><strong>2–4 HUMAN PILOTS</strong></div><div><span>STARTING RESERVE</span><strong>{startingCredits} CR / COMMANDER</strong></div></div>
				<div class="dispatch-note"><span class="note-line"></span><p>ORBITAL OPERATIONS DISPATCH<br /><span>Select your fleet complement. All commanders launch from Earth.</span></p></div>
			</section>
		</Card>

		<Card class="setup-panel">
			<section class="panel-inner fleet-panel" aria-labelledby="fleet-title">
				<div class="panel-heading"><span class="panel-number">02</span><div><p class="micro-label">FLEET CONFIGURATION</p><h2 id="fleet-title">SELECT FLEET SEATS</h2></div></div>
				<div class="count-label"><span class="micro-label">ACTIVE COMMANDERS</span><span>{playerCount} / 4 SEATS</span></div>
				<div class="count-selector" aria-label="Player count">
					{#each counts as count (count)}
						<button
							type="button"
							class={`count-button ${playerCount === count ? 'selected' : ''}`}
							data-player-count={count}
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count)}
						>
							<strong>{count}</strong><span>PILOTS</span>
						</button>
					{/each}
				</div>
				<div class="fleet-grid">
					{#each visibleSeats as seat (seat.hull)}
						<article class={`fleet-seat livery-${seat.livery}`}>
							<div class="seat-visual"><ShipToken hull={seat.hull} livery={seat.livery} name={seat.name} size="seat" /></div>
							<div class="seat-copy"><span class="seat-role">{seat.role}</span><h3>{seat.name}</h3><Badge variant="secondary">HUMAN PILOT</Badge></div>
							<span class="seat-status">READY</span>
						</article>
					{/each}
				</div>
				<div class="launch-block">
					<Button class="launch-button h-12 min-h-12" onclick={() => onLaunch(playerCount)}>LAUNCH MISSION <span aria-hidden="true">→</span></Button>
					<p>PASS-AND-PLAY · NO SERVER · LOCAL MISSION</p>
				</div>
			</section>
		</Card>
	</div>
	<footer class="setup-footer"><span>ORBITAL OPERATIONS / BUILD 01</span><span>{BOARD_SIZE} SECTORS · 4 HULL CLASSES · ONE WINNER</span></footer>
</main>

<style>
	:global(.setup-panel) { display: contents; }
	.setup-screen { box-sizing: border-box; min-height: 100dvh; padding: 28px clamp(16px, 4vw, 64px) 18px; overflow: auto; background: radial-gradient(ellipse at 75% 15%, rgb(70 54 125 / 18%), transparent 45%), radial-gradient(ellipse at 15% 85%, rgb(30 116 133 / 13%), transparent 48%), var(--background); }
	.setup-header { display: flex; align-items: center; gap: 16px; max-width: 1280px; margin: 0 auto 28px; padding-bottom: 20px; border-bottom: 1px solid var(--border-strong); }
	.setup-brand-mark { width: 66px; height: 66px; flex: 0 0 66px; }
	.setup-brand-mark svg { width: 100%; height: 100%; fill: none; stroke: var(--signal-ion); stroke-width: 1.2; }
	.setup-kicker, .setup-subtitle, .micro-label { margin: 0; color: var(--micro-foreground); font: 500 9px/1.2 var(--font-mono); letter-spacing: 0.15em; }
	.setup-header h1 { margin: 5px 0 4px; color: var(--foreground); font: 700 clamp(28px, 4vw, 48px)/0.95 var(--font-sans); letter-spacing: 0.04em; }
	.setup-header h1 span { color: var(--signal-ion); }
	.setup-subtitle { font-size: 8px; letter-spacing: 0.18em; }
	.header-status { display: flex; align-items: center; gap: 7px; margin-left: auto; color: var(--signal-mint); font: 500 9px/1 var(--font-mono); letter-spacing: 0.1em; white-space: nowrap; }
	.status-light { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 8px var(--signal-mint); }
	.setup-layout { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: 20px; max-width: 1280px; margin: 0 auto; }
	.panel-inner { height: 100%; box-sizing: border-box; padding: 24px; border: 1px solid var(--border-strong); border-radius: 8px; background: linear-gradient(145deg, rgb(17 27 47 / 96%), var(--card)); box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 12px 35px rgb(0 0 0 / 25%); }
	.panel-heading { display: flex; align-items: center; gap: 12px; padding-bottom: 18px; border-bottom: 1px solid var(--border); }
	.panel-number { display: grid; width: 34px; height: 34px; flex: 0 0 34px; place-items: center; border: 1px solid var(--signal-ion); color: var(--signal-ion); font: 600 12px/1 var(--font-mono); }
	.panel-heading h2 { margin: 5px 0 0; color: var(--foreground); font: 700 20px/1 var(--font-sans); letter-spacing: 0.05em; }
	.briefing-copy { margin: 20px 0; color: var(--muted-foreground); font: 400 14px/1.55 var(--font-sans); }
	.briefing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
	.briefing-grid > div { min-width: 0; padding: 12px 8px; border: 1px solid var(--border); border-radius: 4px; background: rgb(3 8 17 / 35%); text-align: center; }
	.briefing-grid strong, .briefing-grid small { display: block; }
	.briefing-grid strong { margin-top: 9px; color: var(--foreground); font: 600 11px/1 var(--font-mono); }
	.briefing-grid small { margin-top: 5px; color: var(--micro-foreground); font: 500 7px/1.2 var(--font-mono); letter-spacing: 0.06em; }
	.briefing-icon { display: block; width: 25px; height: 25px; margin: auto; border: 1px solid var(--signal-mint); border-radius: 50%; box-shadow: 0 0 0 4px rgb(79 227 165 / 8%); }
	.warp-icon { border-color: var(--signal-violet); border-radius: 3px; transform: rotate(45deg); }
	.grant-icon { border-color: var(--signal-ion); border-style: dashed; }
	.mission-parameters { display: grid; gap: 9px; margin-top: 22px; padding: 14px; border: 1px solid var(--border); border-radius: 4px; }
	.mission-parameters > .micro-label { margin-bottom: 4px; }
	.mission-parameters div { display: flex; justify-content: space-between; gap: 10px; color: var(--micro-foreground); font: 500 9px/1.2 var(--font-mono); }
	.mission-parameters strong { color: var(--foreground); font-weight: 500; text-align: right; }
	.dispatch-note { display: flex; gap: 10px; margin-top: 22px; }
	.note-line { width: 2px; flex: 0 0 2px; background: var(--signal-amber); }
	.dispatch-note p { margin: 0; color: var(--signal-amber); font: 600 9px/1.5 var(--font-mono); letter-spacing: 0.06em; }
	.dispatch-note p span { color: var(--muted-foreground); font-weight: 400; letter-spacing: 0; }
	.count-label { display: flex; justify-content: space-between; margin: 20px 0 9px; color: var(--micro-foreground); font: 500 9px/1 var(--font-mono); }
	.count-selector { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
	.count-button { display: flex; min-height: 52px; align-items: baseline; justify-content: center; gap: 7px; border: 1px solid var(--border-strong); border-radius: 4px; background: var(--secondary); color: var(--muted-foreground); cursor: pointer; }
	.count-button strong { font: 700 23px/1 var(--font-mono); }
	.count-button span { font: 600 8px/1 var(--font-mono); letter-spacing: 0.08em; }
	.count-button.selected { border-color: var(--signal-ion); background: rgb(75 225 255 / 12%); color: var(--signal-ion); box-shadow: inset 0 0 0 1px rgb(75 225 255 / 15%); }
	.fleet-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 16px; }
	.fleet-seat { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 106px; padding: 9px; border: 1px solid var(--border); border-radius: 5px; background: rgb(3 8 17 / 35%); }
	.fleet-seat::before { position: absolute; top: 0; left: 0; width: 3px; height: 100%; background: currentColor; content: ''; opacity: 0.75; }
	.fleet-seat.livery-ion { color: var(--signal-ion); }.fleet-seat.livery-amber { color: var(--signal-amber); }.fleet-seat.livery-violet { color: var(--signal-violet); }.fleet-seat.livery-mint { color: var(--signal-mint); }
	.seat-visual { width: 62px; height: 68px; flex: 0 0 62px; }
	.seat-visual :global(.ship-token-seat) { width: 58px; height: 58px; }
	.seat-copy { min-width: 0; }
	.seat-role { display: block; color: var(--micro-foreground); font: 500 7px/1.2 var(--font-mono); letter-spacing: 0.06em; }
	.seat-copy h3 { margin: 5px 0 8px; color: var(--foreground); font: 700 13px/1 var(--font-sans); text-transform: uppercase; }
	.seat-status { position: absolute; top: 7px; right: 7px; color: var(--signal-mint); font: 500 7px/1 var(--font-mono); letter-spacing: 0.08em; }
	.launch-block { margin-top: 20px; }
	.launch-button { width: 100%; border-radius: 4px; background: var(--signal-ion); color: var(--primary-foreground); font: 700 13px/1 var(--font-sans); letter-spacing: 0.1em; box-shadow: 0 0 18px rgb(75 225 255 / 18%); }
	.launch-block p { margin: 9px 0 0; color: var(--micro-foreground); font: 500 8px/1 var(--font-mono); letter-spacing: 0.1em; text-align: center; }
	.setup-footer { display: flex; justify-content: space-between; gap: 12px; max-width: 1280px; margin: 22px auto 0; color: var(--micro-foreground); font: 500 8px/1 var(--font-mono); letter-spacing: 0.1em; }
	@media (max-width: 800px) {
		.setup-screen { padding: 16px 12px; }
		.setup-header { margin-bottom: 16px; padding-bottom: 14px; }
		.setup-brand-mark { width: 48px; height: 48px; flex-basis: 48px; }
		.setup-header h1 { font-size: 30px; }
		.header-status { display: none; }
		.setup-layout { grid-template-columns: 1fr; gap: 12px; }
		.panel-inner { padding: 16px; }
		.briefing-copy { margin: 14px 0; font-size: 12px; }
		.mission-parameters { margin-top: 14px; }
		.dispatch-note { margin-top: 14px; }
	}
	@media (max-width: 430px) {
		.setup-header { gap: 10px; }
		.setup-brand-mark { width: 40px; height: 40px; flex-basis: 40px; }
		.setup-header h1 { font-size: 25px; }
		.setup-kicker { font-size: 7px; }
		.setup-subtitle { font-size: 6px; }
		.panel-inner { padding: 13px; }
		.panel-heading h2 { font-size: 17px; }
		.briefing-grid { gap: 5px; }
		.briefing-grid > div { padding: 9px 4px; }
		.briefing-grid strong { font-size: 9px; }
		.briefing-grid small { font-size: 6px; }
		.mission-parameters div { font-size: 8px; }
		.fleet-grid { gap: 6px; }
		.fleet-seat { min-height: 96px; padding: 7px; gap: 4px; }
		.seat-visual { width: 48px; flex-basis: 48px; }
		.seat-visual :global(.ship-token-seat) { width: 48px; height: 48px; }
		.seat-copy h3 { font-size: 11px; }
		.seat-role { font-size: 6px; }
		.seat-status { display: none; }
		.setup-footer { font-size: 6px; }
		.setup-footer span:last-child { display: none; }
	}
</style>
