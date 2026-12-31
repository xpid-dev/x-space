<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { FLEET_BLUEPRINTS, type PlayerCount } from '$lib/engine/types';

	interface Props {
		onLaunch: (playerCount: PlayerCount) => void;
	}

	let { onLaunch }: Props = $props();
	let playerCount = $state<PlayerCount>(2);
	const PLAYER_COUNTS = [2, 3, 4] as const;
</script>

<main class="setup-screen">
	<div class="starfield" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-mark" aria-hidden="true">
			<svg viewBox="0 0 64 64">
				<circle cx="32" cy="32" r="19" />
				<ellipse cx="32" cy="32" rx="29" ry="10" transform="rotate(-28 32 32)" />
				<path d="M32 5 L32 15 M32 49 L32 59 M5 32 L15 32 M49 32 L59 32" />
			</svg>
		</div>
		<div>
			<span class="eyebrow">CASSINI TELEMETRY // ORBITAL OPERATIONS</span>
			<h1>SPACE <span>MONOPOLY</span></h1>
			<p>ORBITAL FLIGHT DECK · TACTICAL STAR CHART</p>
		</div>
		<div class="header-status"><span></span> SYSTEMS NOMINAL</div>
	</header>

	<div class="setup-grid">
		<section class="briefing-panel">
			<div class="section-kicker"><span>01</span> MISSION BRIEFING</div>
			<h2>Claim the orbital ring.<br />Outmaneuver the fleet.</h2>
			<p class="briefing-copy">
				Two to four commanders. One twenty-eight-sector ring. Roll the tactical dice,
				chart a course through wormholes, and keep your reserve above the event horizon.
			</p>
			<div class="mission-stats">
				<div><strong>28</strong><span>SECTORS</span></div>
				<div><strong>2D6</strong><span>MOVEMENT</span></div>
				<div><strong>1,500</strong><span>STARTING CR</span></div>
			</div>
			<div class="sector-legend" aria-label="Mission parameters">
				<span><i class="legend-dot earth"></i> EARTH GRANT +200 CR</span>
				<span><i class="legend-dot wormhole"></i> WORMHOLE WARP 14</span>
				<span><i class="legend-dot hazard"></i> BLACK HOLE FUEL 50 CR</span>
			</div>
		</section>

		<Card class="fleet-panel">
			<div class="section-kicker"><span>02</span> FLEET CONFIGURATION</div>
			<div class="fleet-heading">
				<h2>Select command seats</h2>
				<span>HOTSEAT // HUMAN PILOTS</span>
			</div>
			<div class="player-count" aria-label="Player count">
				{#each PLAYER_COUNTS as count (count)}
					<Button
						variant={playerCount === count ? 'default' : 'outline'}
						class="count-button"
						data-player-count={count}
						aria-pressed={playerCount === count}
						onclick={() => (playerCount = count)}
					>{count} PLAYERS</Button>
				{/each}
			</div>
			<div class="seat-grid">
				{#each FLEET_BLUEPRINTS as blueprint, index (blueprint.callsign)}
					<div class="seat-card" class:inactive={index >= playerCount} style="--livery: {blueprint.livery}">
						<div class="seat-number">0{index + 1}</div>
						<ShipToken
							playerId={index}
							hull={blueprint.hull}
							livery={blueprint.livery}
							callsign={blueprint.callsign}
							position={0}
							settled={true}
							compact={true}
						/>
						<div class="seat-copy">
							<strong>{blueprint.callsign}</strong>
							<span>{blueprint.hull.toUpperCase()} HULL</span>
						</div>
						<span class="seat-status">{index < playerCount ? 'ASSIGNED' : 'STANDBY'}</span>
					</div>
				{/each}
			</div>
			<Button class="launch-button" data-action="launch" onclick={() => onLaunch(playerCount)}>
				LAUNCH MISSION <span aria-hidden="true">→</span>
			</Button>
			<p class="launch-note">NO SAVE REQUIRED · FRESH MISSION · PASS-AND-PLAY</p>
		</Card>
	</div>
	<footer class="setup-footer"><span>ORBITAL FLIGHT DECK</span><span>BUILD 01 // MOVEMENT POC</span></footer>
</main>

<style>
	.setup-screen {
		position: relative;
		display: flex;
		min-height: 100dvh;
		flex-direction: column;
		overflow-x: hidden;
		padding: 28px clamp(18px, 4vw, 64px) 18px;
		background:
			radial-gradient(ellipse at 75% 15%, rgb(143 123 255 / 9%), transparent 42%),
			radial-gradient(ellipse at 15% 80%, rgb(75 225 255 / 6%), transparent 40%),
			var(--background);
	}
	.starfield {
		position: absolute;
		inset: 0;
		pointer-events: none;
		opacity: 0.35;
		background-image:
			radial-gradient(circle, #9aa7c0 0 1px, transparent 1.5px),
			radial-gradient(circle, #4be1ff 0 1px, transparent 1.5px),
			linear-gradient(rgb(42 56 82 / 16%) 1px, transparent 1px),
			linear-gradient(90deg, rgb(42 56 82 / 16%) 1px, transparent 1px);
		background-size: 83px 83px, 137px 137px, 48px 48px, 48px 48px;
		background-position: 11px 19px, 41px 7px, 0 0, 0 0;
		mask-image: linear-gradient(to bottom, black, transparent 90%);
	}
	.setup-header, .setup-grid, .setup-footer { position: relative; z-index: 1; }
	.setup-header {
		display: flex;
		align-items: center;
		gap: 16px;
		max-width: 1280px;
		width: 100%;
		margin: 0 auto 28px;
	}
	.brand-mark { width: 58px; height: 58px; color: var(--signal-ion); }
	.brand-mark svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.3; }
	.eyebrow, .setup-header p, .header-status, .section-kicker, .fleet-heading span, .launch-note, .setup-footer {
		font-family: var(--font-mono);
		letter-spacing: 0.12em;
	}
	.eyebrow { color: var(--signal-ion); font-size: 9px; }
	h1 { margin: 3px 0 0; font-size: clamp(28px, 4vw, 48px); line-height: 0.95; letter-spacing: 0.04em; }
	h1 span { color: var(--signal-ion); }
	.setup-header p { margin: 8px 0 0; color: var(--micro-foreground); font-size: 9px; }
	.header-status { display: flex; align-items: center; gap: 7px; margin-left: auto; color: var(--signal-mint); font-size: 9px; white-space: nowrap; }
	.header-status span { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 8px var(--signal-mint); }
	.setup-grid { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: 22px; width: 100%; max-width: 1280px; margin: auto; }
	.briefing-panel { display: flex; flex-direction: column; justify-content: center; padding: 24px 0; }
	.section-kicker { display: flex; align-items: center; gap: 9px; color: var(--muted-foreground); font-size: 9px; }
	.section-kicker span { color: var(--signal-ion); }
	.briefing-panel h2, .fleet-heading h2 { margin: 16px 0 12px; font-size: clamp(23px, 2.5vw, 36px); line-height: 1.05; }
	.briefing-copy { max-width: 480px; color: var(--muted-foreground); font-size: 14px; line-height: 1.6; }
	.mission-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 24px 0; }
	.mission-stats div { padding: 12px; border: 1px solid var(--border); border-top: 2px solid var(--signal-ion); background: rgb(10 16 29 / 80%); }
	.mission-stats strong { display: block; color: var(--foreground); font-family: var(--font-mono); font-size: 22px; font-variant-numeric: tabular-nums; }
	.mission-stats span { display: block; margin-top: 4px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: 0.1em; }
	.sector-legend { display: flex; flex-direction: column; gap: 9px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	.sector-legend span { display: flex; align-items: center; gap: 8px; }
	.legend-dot { width: 7px; height: 7px; border-radius: 50%; }
	.legend-dot.earth { background: var(--signal-mint); }
	.legend-dot.wormhole { background: var(--signal-violet); }
	.legend-dot.hazard { background: var(--signal-crimson); }
	:global(.fleet-panel) { padding: 22px; border-color: var(--border-strong); background: rgb(10 16 29 / 92%); box-shadow: 0 18px 50px rgb(0 0 0 / 35%); }
	.fleet-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
	.fleet-heading h2 { margin-bottom: 14px; font-size: 23px; }
	.fleet-heading span { color: var(--micro-foreground); font-size: 8px; }
	.player-count { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 14px; }
	:global(.count-button) { min-height: 44px; padding: 6px; font-family: var(--font-mono); font-size: 10px; }
	.seat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.seat-card { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; padding: 10px 8px; border: 1px solid var(--border); border-left: 2px solid var(--livery); background: var(--surface-elevated); }
	.seat-card.inactive { opacity: 0.35; filter: grayscale(0.7); }
	.seat-number { position: absolute; top: 4px; right: 6px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; }
	.seat-copy { display: flex; min-width: 0; flex-direction: column; }
	.seat-copy strong { overflow: hidden; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
	.seat-copy span, .seat-status { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 7px; letter-spacing: 0.08em; }
	.seat-status { margin-left: auto; align-self: flex-end; color: var(--livery); white-space: nowrap; }
	:global(.launch-button) { width: 100%; min-height: 52px; margin-top: 16px; background: var(--signal-ion); color: var(--primary-foreground); font-size: 14px; font-weight: 700; letter-spacing: 0.1em; box-shadow: 0 0 22px rgb(75 225 255 / 18%); }
	.launch-note { margin: 9px 0 0; color: var(--micro-foreground); font-size: 8px; text-align: center; }
	.setup-footer { display: flex; justify-content: space-between; width: 100%; max-width: 1280px; margin: 24px auto 0; color: var(--micro-foreground); font-size: 8px; }
	@media (max-width: 800px) {
		.setup-screen { padding: 20px 16px; }
		.setup-header { margin-bottom: 18px; }
		.header-status { display: none; }
		.setup-grid { grid-template-columns: 1fr; gap: 12px; }
		.briefing-panel { padding: 8px 0; }
		.briefing-panel h2 { font-size: 27px; }
		.briefing-copy { font-size: 12px; }
		.mission-stats { margin: 16px 0; }
		.sector-legend { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; font-size: 7px; }
	}
	@media (max-width: 480px) {
		.setup-header { gap: 10px; }
		.brand-mark { width: 42px; height: 42px; flex: 0 0 42px; }
		.eyebrow { font-size: 7px; }
		h1 { font-size: 29px; }
		.setup-header p { font-size: 7px; }
		.briefing-panel h2 { font-size: 24px; }
		.sector-legend { grid-template-columns: 1fr; }
		:global(.fleet-panel) { padding: 14px; }
		.fleet-heading { display: block; }
		.fleet-heading h2 { font-size: 21px; }
		.seat-grid { gap: 6px; }
		.seat-card { gap: 4px; padding: 8px 5px; }
		.seat-copy strong { font-size: 9px; }
		.seat-status { display: none; }
		.setup-footer { font-size: 7px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.starfield { opacity: 0.2; }
	}
</style>
