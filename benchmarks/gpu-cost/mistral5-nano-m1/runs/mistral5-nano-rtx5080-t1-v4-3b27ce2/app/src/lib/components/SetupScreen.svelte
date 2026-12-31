<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import {
		BLACK_HOLE_FUEL_COST,
		BOARD_SIZE,
		EARTH_GRANT,
		type FleetClass,
		type PlayerCount,
		STARTING_CREDITS,
	} from '$lib/engine/types';
	import { formatCredits } from '$lib/format';
	import ShipToken from './board/ShipToken.svelte';

	interface Props {
		onLaunch: (count: PlayerCount) => void;
	}

	let { onLaunch }: Props = $props();
	let playerCount = $state<PlayerCount>(2);
	const counts: readonly PlayerCount[] = [2, 3, 4];
	const fleets: readonly { fleet: FleetClass; name: string; role: string }[] = [
		{ fleet: 'vanguard', name: 'Vanguard-1', role: 'Delta-wing interceptor' },
		{ fleet: 'cassini', name: 'Cassini-2', role: 'Deep-space survey probe' },
		{ fleet: 'helios', name: 'Helios-3', role: 'Twin-nacelle solar clipper' },
		{ fleet: 'aegis', name: 'Aegis-4', role: 'Armored hex cruiser' },
	];
	let seats = $derived(fleets.slice(0, playerCount));
</script>

<main class="setup-screen">
	<div class="setup-atmosphere" aria-hidden="true"></div>
	<div class="setup-frame">
		<header class="setup-header">
			<div class="brand-lockup">
				<div class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></div>
				<div>
					<div class="brand-eyebrow">CASSINI TELEMETRY // FLIGHT DECK 01</div>
					<h1>SPACE <span>MONOPOLY</span></h1>
				</div>
			</div>
			<Badge variant="outline" class="mission-badge">HOTSEAT MISSION // 2–4 PILOTS</Badge>
		</header>

		<div class="setup-scroll">
		<section class="briefing-panel" aria-labelledby="briefing-title">
			<div class="briefing-copy">
				<div class="eyebrow">MISSION BRIEFING &amp; FLEET CONFIGURATION</div>
				<h2 id="briefing-title">Claim the orbital ring.<br /><span>Own the next horizon.</span></h2>
				<p>
					Two to four commanders. {BOARD_SIZE} sectors. One fast-paced hotseat race across
					the solar system.
				</p>
			</div>
			<div class="briefing-stats">
				<div><strong>{BOARD_SIZE}</strong><span>ORBITAL SECTORS</span></div>
				<div><strong>{STARTING_CREDITS.toLocaleString('en-US')}</strong><span>STARTING CR</span></div>
				<div><strong>2D6</strong><span>FLIGHT VECTOR</span></div>
			</div>
		</section>

		<div class="setup-columns">
			<section class="fleet-config" aria-labelledby="fleet-title">
				<div class="section-heading">
					<div>
						<div class="eyebrow">01 // FLEET SEATS</div>
						<h2 id="fleet-title">Configure your command</h2>
					</div>
					<span class="section-code">HUMAN PILOTS</span>
				</div>
				<div class="count-picker" role="group" aria-label="Number of players">
					{#each counts as count (count)}
						<Button
							variant={playerCount === count ? 'default' : 'outline'}
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count)}
						>
							{count} PILOTS
						</Button>
					{/each}
				</div>
				<div class="seat-grid">
					{#each seats as seat, index (seat.fleet)}
						<Card class="seat-card">
							<div class="seat-top">
								<ShipToken fleet={seat.fleet} playerId={index} label={seat.name} />
								<div class="seat-name">
									<span>SEAT 0{index + 1}</span>
									<h3>{seat.name}</h3>
								</div>
								<Badge variant="secondary" class="pilot-badge">HUMAN</Badge>
							</div>
							<p>{seat.role}</p>
						</Card>
					{/each}
				</div>
			</section>

			<aside class="mission-parameters" aria-labelledby="parameters-title">
				<div class="eyebrow">02 // MISSION PARAMETERS</div>
				<h2 id="parameters-title">Flight plan locked</h2>
				<dl>
					<div><dt>MODE</dt><dd>Hotseat · local</dd></div>
					<div><dt>BOARD</dt><dd>Clockwise · {BOARD_SIZE} spaces</dd></div>
					<div><dt>EARTH GRANT</dt><dd class="mint">+{formatCredits(EARTH_GRANT)}</dd></div>
					<div><dt>ESCAPE FUEL</dt><dd>{formatCredits(BLACK_HOLE_FUEL_COST)}</dd></div>
				</dl>
				<div class="parameter-note">
					<span class="note-reticle" aria-hidden="true"></span>
					<p>Land on a wormhole to warp. Cross Earth to collect your mission grant.</p>
				</div>
			</aside>
		</div>
		</div>

		<footer class="setup-footer">
			<div class="footer-telemetry">
				<span class="status-dot"></span> FLIGHT SYSTEMS NOMINAL
				<span>// NO SERVER REQUIRED</span>
			</div>
			<Button class="launch-button" onclick={() => onLaunch(playerCount)} data-launch>
				LAUNCH MISSION <span aria-hidden="true">↗</span>
			</Button>
		</footer>
	</div>
</main>

<style>
	.setup-screen {
		position: relative;
		min-height: 100dvh;
		overflow-x: hidden;
		background:
			radial-gradient(circle at 75% 10%, rgba(75, 225, 255, 0.09), transparent 32%),
			radial-gradient(circle at 15% 85%, rgba(143, 123, 255, 0.08), transparent 35%),
			var(--background);
	}
	.setup-atmosphere {
		position: absolute;
		inset: 0;
		pointer-events: none;
		opacity: 0.32;
		background-image:
			linear-gradient(rgba(75, 225, 255, 0.045) 1px, transparent 1px),
			linear-gradient(90deg, rgba(75, 225, 255, 0.045) 1px, transparent 1px);
		background-size: 48px 48px;
		mask-image: linear-gradient(to bottom, black, transparent 90%);
	}
	.setup-scroll { display: contents; }
	.setup-frame {
		position: relative;
		width: min(1180px, calc(100% - 48px));
		margin: 0 auto;
		padding: 34px 0 28px;
	}
	.setup-header,
	.setup-footer,
	.section-heading,
	.seat-top,
	.footer-telemetry {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.setup-header { padding-bottom: 26px; border-bottom: 1px solid var(--border-strong); }
	.brand-lockup { display: flex; align-items: center; gap: 14px; }
	.brand-mark {
		position: relative;
		width: 46px;
		height: 46px;
		border: 1px solid var(--signal-ion);
		transform: rotate(45deg);
	}
	.brand-mark span {
		position: absolute;
		background: var(--signal-ion);
	}
	.brand-mark span:nth-child(1) { width: 24px; height: 2px; left: 10px; top: 21px; }
	.brand-mark span:nth-child(2) { width: 2px; height: 24px; left: 21px; top: 10px; }
	.brand-mark span:nth-child(3) { width: 8px; height: 8px; left: 18px; top: 18px; border-radius: 50%; }
	.brand-eyebrow,
	.eyebrow,
	.section-code {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
	}
	h1 {
		margin: 4px 0 0;
		font-size: clamp(25px, 4vw, 42px);
		line-height: 0.95;
		letter-spacing: 0.06em;
	}
	h1 span { color: var(--signal-ion); }
	:global(.mission-badge) {
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
	}
	.briefing-panel {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 30px;
		align-items: end;
		padding: 34px 0 28px;
	}
	.briefing-copy h2,
	.mission-parameters h2,
	.section-heading h2 {
		margin: 8px 0 0;
		font-size: clamp(22px, 3vw, 34px);
		line-height: 1.05;
		letter-spacing: 0.02em;
	}
	.briefing-copy h2 span { color: var(--muted-foreground); }
	.briefing-copy p {
		max-width: 570px;
		margin: 14px 0 0;
		color: var(--muted-foreground);
		font-size: 14px;
		line-height: 1.5;
	}
	.briefing-stats { display: flex; gap: 24px; }
	.briefing-stats div { display: flex; flex-direction: column; gap: 4px; }
	.briefing-stats strong {
		color: var(--signal-amber);
		font-family: var(--font-mono);
		font-size: 23px;
		font-variant-numeric: tabular-nums;
	}
	.briefing-stats span {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.1em;
	}
	.setup-columns {
		display: grid;
		grid-template-columns: minmax(0, 1.65fr) minmax(250px, 0.75fr);
		gap: 22px;
	}
	.fleet-config,
	.mission-parameters {
		padding: 18px;
		border: 1px solid var(--border-strong);
		background: rgba(10, 16, 29, 0.88);
		box-shadow: inset 0 1px rgba(233, 238, 251, 0.05), 0 14px 35px rgba(0, 0, 0, 0.25);
	}
	.section-heading { align-items: flex-start; margin-bottom: 15px; }
	.section-heading h2 { font-size: 21px; }
	.count-picker { display: flex; gap: 8px; margin-bottom: 14px; }
	.count-picker :global(button) { flex: 1; font-family: var(--font-mono); font-size: 11px; }
	.seat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	:global(.seat-card) {
		min-width: 0;
		padding: 12px;
		border-color: var(--border);
		background: var(--surface-elevated);
		box-shadow: none;
	}
	.seat-top { justify-content: flex-start; gap: 10px; }
	.seat-name { flex: 1; min-width: 0; }
	.seat-name span {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.12em;
	}
	.seat-name h3 { margin: 3px 0 0; font-size: 16px; letter-spacing: 0.03em; }
	:global(.pilot-badge) { flex: none; }
	:global(.seat-card) p { margin: 10px 0 0; color: var(--muted-foreground); font-size: 11px; }
	.mission-parameters { display: flex; flex-direction: column; }
	.mission-parameters h2 { font-size: 21px; }
	.mission-parameters dl { margin: 18px 0; }
	.mission-parameters dl div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 9px 0;
		border-bottom: 1px solid var(--border);
	}
	.mission-parameters dt,
	.mission-parameters dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
	}
	.mission-parameters dt { color: var(--micro-foreground); }
	.mission-parameters dd { text-align: right; }
	.mint { color: var(--signal-mint); }
	.parameter-note {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		margin-top: auto;
		padding: 10px;
		border: 1px solid color-mix(in srgb, var(--signal-violet) 40%, transparent);
		background: rgba(143, 123, 255, 0.06);
	}
	.parameter-note p { margin: 0; color: var(--muted-foreground); font-size: 11px; line-height: 1.4; }
	.note-reticle {
		width: 16px;
		height: 16px;
		flex: none;
		border: 1px solid var(--signal-violet);
		border-radius: 50%;
	}
	.setup-footer { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--border-strong); }
	.footer-telemetry {
		justify-content: flex-start;
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.1em;
	}
	.footer-telemetry span:last-child { color: var(--micro-foreground); }
	.status-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 8px var(--signal-mint); }
	:global(.launch-button) {
		min-width: 220px;
		min-height: 52px;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		font-weight: 700;
		letter-spacing: 0.1em;
		box-shadow: 0 0 24px rgba(75, 225, 255, 0.2);
	}
	@media (max-width: 800px) {
		.setup-frame { width: min(100% - 28px, 680px); padding: 22px 0 16px; }
		.setup-columns { grid-template-columns: 1fr; }
		.briefing-panel { grid-template-columns: 1fr; gap: 20px; padding: 24px 0 20px; }
		.briefing-stats { justify-content: space-between; }
	}
	@media (max-width: 480px) {
		.setup-screen { height: 100dvh; overflow: hidden; }
		.setup-frame {
			display: flex;
			flex-direction: column;
			width: calc(100% - 20px);
			height: 100dvh;
			padding: 16px 0 10px;
		}
		.setup-scroll {
			display: block;
			flex: 1;
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
		}
		.setup-header { flex: none; }
		.setup-header { align-items: flex-start; padding-bottom: 18px; }
		.brand-mark { width: 34px; height: 34px; }
		.brand-mark span:nth-child(1) { left: 7px; top: 15px; }
		.brand-mark span:nth-child(2) { left: 15px; top: 7px; }
		.brand-mark span:nth-child(3) { left: 12px; top: 12px; }
		.brand-eyebrow { font-size: 7px; }
		h1 { font-size: 25px; }
		:global(.mission-badge) { display: none; }
		.briefing-panel { padding: 24px 0 20px; }
		.briefing-copy h2 { font-size: 25px; }
		.briefing-copy p { font-size: 12px; }
		.briefing-stats { gap: 10px; }
		.briefing-stats strong { font-size: 19px; }
		.briefing-stats span { font-size: 8px; }
		.fleet-config, .mission-parameters { padding: 12px; }
		.section-heading { display: block; }
		.section-code { display: block; margin-top: 7px; }
		.count-picker { gap: 5px; }
		.count-picker :global(button) { padding: 0 6px; font-size: 9px; }
		.seat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
		:global(.seat-card) { padding: 9px; }
		.seat-top { flex-wrap: wrap; gap: 6px; }
		.seat-name h3 { font-size: 14px; }
		:global(.seat-card) p { display: none; }
		:global(.pilot-badge) { display: none; }

		.setup-footer {
			position: static;
			flex: none;
			margin-top: 10px;
			padding: 10px 0 0;
			border: 0;
			border-top: 1px solid var(--border-strong);
			background: transparent;
			box-shadow: none;
		}
		.footer-telemetry { display: none; }
		:global(.launch-button) { width: 100%; min-width: 0; }
	}
</style>
