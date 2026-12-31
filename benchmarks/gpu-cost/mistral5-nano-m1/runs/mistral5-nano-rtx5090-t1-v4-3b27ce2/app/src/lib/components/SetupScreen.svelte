<script lang="ts">
	import type { HullKind, PlayerCount } from "$lib/engine/types";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";

	interface Props {
		onLaunch: (count: PlayerCount) => void;
	}

	let { onLaunch }: Props = $props();
	let playerCount = $state<PlayerCount>(2);
	const counts: PlayerCount[] = [2, 3, 4];
	const fleet: readonly { hull: HullKind; color: string; name: string }[] = [
		{ hull: "vanguard", color: "#4be1ff", name: "VANGUARD" },
		{ hull: "cassini", color: "#8f7bff", name: "CASSINI" },
		{ hull: "helios", color: "#ffb84d", name: "HELIOS" },
		{ hull: "aegis", color: "#4fe3a5", name: "AEGIS" },
	];
	const seats = $derived(fleet.slice(0, playerCount));
</script>

<main class="setup-screen">
	<div class="setup-atmosphere" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-lockup">
			<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
				<circle cx="32" cy="32" r="12" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="32" cy="32" rx="29" ry="10" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-28 32 32)" />
				<path d="M32 3v12m0 34v12M3 32h12m34 0h12" stroke="currentColor" stroke-width="2" />
				<circle cx="32" cy="32" r="3" fill="currentColor" />
			</svg>
			<div>
				<p class="eyebrow">CASSINI TELEMETRY // MISSION CONTROL</p>
				<h1>SPACE <span>MONOPOLY</span></h1>
				<p class="subtitle">ORBITAL FLIGHT DECK · TACTICAL STAR CHART</p>
			</div>
		</div>
		<div class="header-status"><span class="status-light"></span> SYSTEMS NOMINAL <span>v1.0</span></div>
	</header>

	<div class="setup-grid">
		<section class="briefing-panel" aria-labelledby="briefing-title">
			<div class="panel-heading">
				<span class="panel-number">01</span>
				<div><p class="eyebrow">MISSION BRIEFING</p><h2 id="briefing-title">CLAIM THE ORBIT</h2></div>
			</div>
			<p class="briefing-copy">Twenty-eight sectors. Two to four commanders. One flight deck.</p>
			<ul class="briefing-list">
				<li><span>00</span><div><strong>EARTH FLYBY</strong><small>Collect 200 CR when passing or landing.</small></div></li>
				<li><span>07</span><div><strong>WORMHOLE LINK</strong><small>Alpha ↔ Beta. One warp, no chain reactions.</small></div></li>
				<li><span>14</span><div><strong>EVENT HORIZON</strong><small>Roll doubles or burn 50 CR fuel to escape.</small></div></li>
			</ul>
			<div class="mission-parameters">
				<span class="eyebrow">MISSION PARAMETERS</span>
				<div><span>MODE</span><strong>STANDARD FLIGHT</strong></div>
				<div><span>BOARD</span><strong>28 SECTORS</strong></div>
				<div><span>STARTING RESERVE</span><strong>1,500 CR</strong></div>
			</div>
		</section>

		<section class="fleet-panel" aria-labelledby="fleet-title">
			<div class="panel-heading">
				<span class="panel-number">02</span>
				<div><p class="eyebrow">FLEET CONFIGURATION</p><h2 id="fleet-title">SELECT COMMAND SEATS</h2></div>
			</div>
			<div class="count-selector" role="group" aria-label="Player count">
				<span class="eyebrow">COMMANDERS</span>
				<div>
					{#each counts as count (count)}
						<Button
							class="count-button h-11"
							variant={playerCount === count ? "default" : "outline"}
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count)}
						>{count} PLAYERS</Button>
					{/each}
				</div>
			</div>
			<div class="seat-grid">
				{#each seats as seat, index (seat.hull)}
					<Card class="seat-card">
						<div class="seat-number">0{index + 1}</div>
						<ShipToken hull={seat.hull} color={seat.color} label={`${seat.name} hull`} />
						<div class="seat-copy"><strong>{seat.name}</strong><span>{seat.hull.toUpperCase()} CLASS</span></div>
						<span class="seat-status">HUMAN PILOT</span>
					</Card>
				{/each}
			</div>
			<div class="launch-row">
				<p>DEFAULT CALLSIGNS & LIVERY ASSIGNED<br /><span>HOTSEAT // PASS AND PLAY</span></p>
				<Button class="launch-button h-11" onclick={() => onLaunch(playerCount)}>LAUNCH MISSION <span>→</span></Button>
			</div>
		</section>
	</div>
	<footer class="setup-footer"><span>ORBITAL OPERATIONS DISPATCH</span><span>NO SERVER // LOCAL FLIGHT DECK</span></footer>
</main>

<style>
	.setup-screen {
		position: relative;
		isolation: isolate;
		min-height: 100vh;
		overflow-x: hidden;
		padding: clamp(20px, 4vw, 54px);
		background: radial-gradient(ellipse at 50% -20%, #14233a 0, var(--background) 58%);
	}
	.setup-atmosphere {
		position: absolute;
		inset: 0;
		z-index: -1;
		opacity: 0.28;
		background-image: linear-gradient(rgb(75 225 255 / 5%) 1px, transparent 1px), linear-gradient(90deg, rgb(75 225 255 / 5%) 1px, transparent 1px);
		background-size: 48px 48px;
		mask-image: radial-gradient(ellipse, #000, transparent 75%);
	}
	.setup-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; max-width: 1240px; margin: 0 auto 38px; }
	.brand-lockup { display: flex; align-items: center; gap: 18px; }
	.brand-mark { width: 64px; height: 64px; color: var(--signal-ion); filter: drop-shadow(0 0 10px rgb(75 225 255 / 25%)); }
	.eyebrow { margin: 0; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.14em; }
	h1 { margin: 5px 0 3px; font-size: clamp(30px, 4vw, 52px); line-height: 0.95; letter-spacing: 0.04em; }
	h1 span { color: var(--signal-ion); }
	.subtitle { margin: 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.12em; }
	.header-status { display: flex; align-items: center; gap: 8px; color: var(--signal-mint); font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.1em; white-space: nowrap; }
	.header-status > span:last-child { color: var(--micro-foreground); margin-left: 10px; }
	.status-light { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 8px var(--signal-mint); }
	.setup-grid { display: grid; grid-template-columns: minmax(260px, 0.85fr) minmax(0, 1.5fr); gap: 22px; max-width: 1240px; margin: 0 auto; }
	.briefing-panel, .fleet-panel { position: relative; padding: clamp(18px, 2.5vw, 30px); border: 1px solid var(--border-strong); border-radius: 8px; background: linear-gradient(145deg, rgb(17 27 47 / 94%), rgb(6 10 19 / 96%)); box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 18px 45px rgb(0 0 0 / 35%); }
	.briefing-panel::before, .fleet-panel::before { content: ""; position: absolute; top: -1px; left: 22px; width: 54px; height: 2px; background: var(--signal-ion); }
	.panel-heading { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
	.panel-number { display: grid; place-items: center; width: 35px; height: 35px; border: 1px solid var(--signal-ion); color: var(--signal-ion); font-family: var(--font-mono); font-size: 12px; }
	.panel-heading h2 { margin: 4px 0 0; font-size: 19px; letter-spacing: 0.05em; }
	.briefing-copy { color: var(--muted-foreground); font-size: 14px; line-height: 1.5; }
	.briefing-list { display: grid; gap: 15px; margin: 24px 0; padding: 0; list-style: none; }
	.briefing-list li { display: flex; gap: 12px; align-items: flex-start; }
	.briefing-list li > span { color: var(--signal-ion); font-family: var(--font-mono); font-size: 12px; }
	.briefing-list strong, .briefing-list small { display: block; }
	.briefing-list strong { font-size: 12px; letter-spacing: 0.06em; }
	.briefing-list small { margin-top: 4px; color: var(--muted-foreground); font-size: 11px; line-height: 1.35; }
	.mission-parameters { display: grid; gap: 9px; padding-top: 17px; border-top: 1px solid var(--border); }
	.mission-parameters > div { display: flex; justify-content: space-between; gap: 10px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	.mission-parameters strong { color: var(--foreground); font-weight: 400; }
	.count-selector { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
	.count-selector > div { display: flex; flex-wrap: wrap; gap: 6px; }
	:global(.count-button) { min-width: 44px; font-family: var(--font-mono); font-size: 10px; }
	.seat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	:global(.seat-card) { position: relative; display: grid; grid-template-columns: 42px 1fr; align-items: center; gap: 8px; min-height: 100px; padding: 13px; border-color: var(--border-strong); background: var(--surface-elevated); }
	.seat-number { position: absolute; top: 7px; right: 8px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	.seat-copy strong, .seat-copy span, .seat-status { display: block; }
	.seat-copy strong { font-size: 13px; letter-spacing: 0.05em; }
	.seat-copy span, .seat-status { margin-top: 5px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: 0.08em; }
	.seat-status { grid-column: 2; color: var(--signal-mint); }
	.launch-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 24px; padding-top: 18px; border-top: 1px solid var(--border); }
	.launch-row p { margin: 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; line-height: 1.6; }
	.launch-row p span { color: var(--micro-foreground); }
	:global(.launch-button) { min-width: 190px; color: var(--primary-foreground); font-weight: 700; letter-spacing: 0.06em; }
	:global(.launch-button span) { font-size: 18px; }
	.setup-footer { display: flex; justify-content: space-between; gap: 15px; max-width: 1240px; margin: 28px auto 0; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: 0.12em; }
	:global(.seat-card) { border-radius: 5px; }
	:global(.count-button), :global(.launch-button) { min-height: 44px; }
	@media (max-width: 800px) {
		.setup-screen { padding: 22px 16px; }
		.setup-header { margin-bottom: 24px; }
		.header-status { display: none; }
		.setup-grid { grid-template-columns: 1fr; }
		.briefing-panel { order: 1; }
		.fleet-panel { order: 2; }
	}
	@media (max-width: 480px) {
		.brand-lockup { gap: 10px; }
		.brand-mark { width: 45px; height: 45px; }
		h1 { font-size: 30px; }
		.subtitle { font-size: 8px; }
		.briefing-panel, .fleet-panel { padding: 18px 14px; }
		.count-selector { align-items: flex-start; flex-direction: column; }
		.count-selector > div { width: 100%; }
		:global(.count-button) { flex: 1; padding-inline: 7px; font-size: 9px; }
		.seat-grid { grid-template-columns: 1fr; }
		:global(.seat-card) { min-height: 82px; }
		.launch-row { align-items: stretch; flex-direction: column; }
		:global(.launch-button) { width: 100%; }
		.setup-footer { flex-direction: column; gap: 7px; }
	}
</style>
