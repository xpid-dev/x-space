<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import type { HullClass, PlayerCount } from '$lib/engine/types';

	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();
	let playerCount = $state<PlayerCount>(2);
	const counts = [2, 3, 4] as const;
	const seats: readonly { name: string; hull: HullClass; livery: string }[] = [
		{ name: 'Vanguard-1', hull: 'vanguard', livery: '#4be1ff' },
		{ name: 'Cassini-2', hull: 'cassini', livery: '#ffb84d' },
		{ name: 'Helios-3', hull: 'helios', livery: '#8f7bff' },
		{ name: 'Aegis-4', hull: 'aegis', livery: '#4fe3a5' },
	];
</script>

<main class="setup-screen">
	<div class="setup-grid" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-lockup">
			<div class="brand-mark" aria-hidden="true">
				<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="15" /><ellipse cx="24" cy="24" rx="22" ry="8" transform="rotate(-28 24 24)" /><path d="M24 3 L24 12 M24 36 L24 45 M3 24 L12 24 M36 24 L45 24" /></svg>
			</div>
			<div>
				<p class="brand-kicker">CASSINI TELEMETRY / ORBITAL FLIGHT DECK</p>
				<h1>SPACE <span>MONOPOLY</span></h1>
			</div>
		</div>
		<Badge variant="outline" class="briefing-badge">MISSION BRIEFING · 01</Badge>
	</header>

	<div class="setup-layout">
		<section class="briefing-panel" aria-labelledby="briefing-title">
			<div class="briefing-copy">
				<p class="eyebrow">DEEP SPACE ACQUISITION / 28 SECTORS</p>
				<h2 id="briefing-title">CLAIM THE ORBIT.<br /><span>COMMAND THE VOID.</span></h2>
				<p class="briefing-description">Assemble a hotseat fleet and plot a course across the solar system. Earth grants, wormhole jumps, and Event Horizon traps are live on the tactical chart.</p>
				<div class="mission-facts">
					<div><strong>28</strong><span>SECTORS</span></div>
					<div><strong>02–04</strong><span>PILOTS</span></div>
					<div><strong>1,500</strong><span>START CR</span></div>
				</div>
			</div>
			<div class="orbital-visual" aria-hidden="true">
				<svg viewBox="0 0 420 300">
					<defs><radialGradient id="orbitGlow"><stop offset="0" stop-color="#4be1ff" stop-opacity=".28" /><stop offset="1" stop-color="#4be1ff" stop-opacity="0" /></radialGradient></defs>
					<circle cx="210" cy="150" r="125" fill="url(#orbitGlow)" />
					<g fill="none" stroke="#2a3852" stroke-width="1">
						<ellipse cx="210" cy="150" rx="170" ry="72" transform="rotate(-18 210 150)" />
						<ellipse cx="210" cy="150" rx="125" ry="125" stroke-dasharray="3 8" />
						<ellipse cx="210" cy="150" rx="80" ry="160" transform="rotate(38 210 150)" />
						<path d="M30 150 H390 M210 15 V285" stroke-dasharray="2 10" />
					</g>
					<circle cx="210" cy="150" r="82" fill="none" stroke="#2a3852" stroke-dasharray="2 7" />
					<circle cx="210" cy="150" r="34" fill="#0a101d" stroke="#4fe3a5" stroke-width="2" />
					<circle cx="210" cy="150" r="25" fill="none" stroke="#4be1ff" stroke-width="1" stroke-dasharray="2 5" />
					<path d="M210 116 L218 143 L245 150 L218 157 L210 184 L202 157 L175 150 L202 143 Z" fill="#4be1ff" opacity=".8" />
					<g fill="#8f7bff"><circle cx="77" cy="102" r="5" /><circle cx="337" cy="198" r="5" /></g>
					<g fill="#ffb84d"><circle cx="323" cy="70" r="4" /><circle cx="90" cy="225" r="4" /></g>
					<g fill="#9aa7c0" font-family="monospace" font-size="9" letter-spacing="2"><text x="28" y="30">ORBITAL TABLE / 00</text><text x="302" y="280">CASSINI LINK · ONLINE</text></g>
				</svg>
			</div>
		</section>

		<section class="configuration-panel" aria-labelledby="fleet-title">
			<Card class="configuration-card">
				<CardHeader class="configuration-header">
					<p class="eyebrow">MISSION PARAMETERS</p>
					<CardTitle id="fleet-title">FLEET CONFIGURATION</CardTitle>
				</CardHeader>
				<CardContent class="configuration-content">
					<div class="count-label"><span>PILOT SEATS</span><span class="mono">HOTSEAT / HUMAN</span></div>
					<div class="count-selector" aria-label="Number of players">
						{#each counts as count (count)}
							<Button
								variant={playerCount === count ? 'default' : 'outline'}
								class="count-button"
								aria-pressed={playerCount === count}
								onclick={() => (playerCount = count)}
							>{count} PILOTS</Button>
						{/each}
					</div>
					<div class="fleet-heading"><span>ASSIGNED HULLS</span><span class="mono">{playerCount} / 04 ACTIVE</span></div>
					<div class="setup-fleet">
						{#each seats.slice(0, playerCount) as seat (seat.name)}
							<div class="setup-seat">
								<div class="seat-hull"><ShipToken hull={seat.hull} color={seat.livery} label={seat.name} /></div>
								<div class="seat-copy"><strong>{seat.name}</strong><span>{seat.hull.toUpperCase()} CLASS</span></div>
								<i style={`background:${seat.livery}`} aria-hidden="true"></i>
							</div>
						{/each}
					</div>
					<div class="launch-note"><span class="status-light"></span> ALL SYSTEMS NOMINAL · AWAITING CLEARANCE</div>
					<Button class="launch-button" onclick={() => onLaunch(playerCount)}>LAUNCH MISSION <span aria-hidden="true">→</span></Button>
				</CardContent>
			</Card>
		</section>
	</div>
	<footer class="setup-footer"><span>ORBITAL FLIGHT DECK / CASSINI TELEMETRY</span><span>NO SERVER · LOCAL HOTSEAT</span></footer>
</main>

<style>
	.setup-screen { position: relative; min-height: 100dvh; overflow: hidden; padding: 26px clamp(18px, 4vw, 64px) 18px; background: radial-gradient(circle at 18% 40%, rgb(75 225 255 / 8%), transparent 32%), radial-gradient(circle at 85% 10%, rgb(143 123 255 / 9%), transparent 30%), var(--background); }
	.setup-grid { position: absolute; inset: 0; pointer-events: none; opacity: .35; background-image: linear-gradient(rgb(42 56 82 / 25%) 1px, transparent 1px), linear-gradient(90deg, rgb(42 56 82 / 25%) 1px, transparent 1px); background-size: 44px 44px; mask-image: linear-gradient(to bottom, black, transparent 85%); }
	.setup-header, .setup-layout, .setup-footer { position: relative; z-index: 1; }
	.setup-header { display: flex; align-items: center; justify-content: space-between; gap: 20px; max-width: 1500px; margin: 0 auto 30px; }
	.brand-lockup { display: flex; align-items: center; gap: 14px; }
	.brand-mark { width: 48px; height: 48px; color: var(--signal-ion); }
	.brand-mark svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.2; }
	.brand-kicker, .eyebrow { margin: 0 0 5px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .16em; }
	.brand-lockup h1 { margin: 0; font-size: clamp(25px, 3vw, 42px); line-height: .95; letter-spacing: .04em; }
	.brand-lockup h1 span { color: var(--signal-ion); }
	:global(.briefing-badge) { color: var(--signal-mint); border-color: var(--border-strong); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.setup-layout { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(340px, .85fr); gap: clamp(20px, 4vw, 64px); max-width: 1500px; margin: 0 auto; }
	.briefing-panel { display: flex; min-width: 0; flex-direction: column; justify-content: center; }
	.briefing-copy { max-width: 650px; }
	.briefing-copy h2 { margin: 12px 0 18px; font-size: clamp(34px, 5vw, 72px); line-height: .94; letter-spacing: -.02em; }
	.briefing-copy h2 span { color: var(--signal-ion); }
	.briefing-description { max-width: 520px; margin: 0; color: var(--muted-foreground); font-size: 15px; line-height: 1.55; }
	.mission-facts { display: flex; gap: 30px; margin-top: 30px; }
	.mission-facts div { display: flex; flex-direction: column; }
	.mission-facts strong { color: var(--foreground); font-family: var(--font-mono); font-size: 25px; font-variant-numeric: tabular-nums; }
	.mission-facts span { margin-top: 4px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .14em; }
	.orbital-visual { width: min(100%, 560px); margin: 20px auto 0; }
	.orbital-visual svg { display: block; width: 100%; height: auto; }
	.configuration-panel { min-width: 0; }
	:global(.configuration-card) { border-color: var(--border-strong); border-radius: 8px; background: linear-gradient(145deg, rgb(255 255 255 / 4%), transparent 40%), var(--card); box-shadow: 0 18px 50px rgb(0 0 0 / 35%), inset 0 1px 0 rgb(233 238 251 / 8%); }
	:global(.configuration-header) { padding: 20px 20px 12px; border-bottom: 1px solid var(--border); }
	:global(.configuration-header h3) { margin: 0; font-size: 21px; letter-spacing: .05em; }
	:global(.configuration-content) { display: flex; flex-direction: column; gap: 17px; padding: 18px 20px 20px; }
	.count-label, .fleet-heading { display: flex; justify-content: space-between; gap: 10px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.mono { color: var(--micro-foreground); font-size: 8px; }
	.count-selector { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
	:global(.count-button) { min-height: 46px; padding: 0 8px; font-family: var(--font-mono); font-size: 11px; }
	.setup-fleet { display: flex; flex-direction: column; gap: 7px; }
	.setup-seat { display: flex; align-items: center; gap: 10px; min-height: 60px; padding: 7px 9px; border: 1px solid var(--border); border-radius: 5px; background: var(--surface-elevated); }
	.seat-hull { width: 38px; height: 38px; flex: none; }
	.seat-copy { display: flex; flex: 1; flex-direction: column; gap: 3px; }
	.seat-copy strong { font-size: 14px; }
	.seat-copy span { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	.setup-seat i { width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 8px currentColor; }
	.launch-note { display: flex; align-items: center; gap: 7px; color: var(--signal-mint); font-family: var(--font-mono); font-size: 8px; letter-spacing: .08em; }
	.status-light { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 8px var(--signal-mint); }
	:global(.launch-button) { min-height: 54px; justify-content: space-between; padding: 0 18px; font-size: 15px; letter-spacing: .08em; box-shadow: 0 0 24px rgb(75 225 255 / 18%); }
	.setup-footer { display: flex; justify-content: space-between; gap: 15px; max-width: 1500px; margin: 28px auto 0; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .12em; }
	@media (max-width: 899px) {
		.setup-screen { overflow: visible; padding: 20px 18px; }
		.setup-header { margin-bottom: 22px; }
		.setup-layout { grid-template-columns: 1fr; gap: 24px; }
		.briefing-copy h2 { font-size: clamp(36px, 8vw, 58px); }
		.orbital-visual { width: min(100%, 480px); }
		.configuration-panel { order: -1; max-width: 600px; width: 100%; margin: 0 auto; }
	}
	@media (max-width: 599px) {
		.setup-header { align-items: flex-start; }
		.brand-mark { width: 38px; height: 38px; }
		.brand-kicker { font-size: 7px; }
		.brand-lockup h1 { font-size: 25px; }
		:global(.briefing-badge) { display: none; }
		.briefing-copy h2 { font-size: 39px; }
		.briefing-description { font-size: 13px; }
		.mission-facts { gap: 20px; margin-top: 22px; }
		.orbital-visual { margin-top: 5px; }
		:global(.configuration-header), :global(.configuration-content) { padding-left: 14px; padding-right: 14px; }
		.count-selector { gap: 5px; }
		:global(.count-button) { font-size: 9px; }
		.setup-footer { flex-direction: column; gap: 6px; margin-top: 20px; font-size: 7px; }
	}
</style>
