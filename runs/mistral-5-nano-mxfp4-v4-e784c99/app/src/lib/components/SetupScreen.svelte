<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { Switch } from '$lib/components/ui/switch';
	import GraphicsModeControl from '$lib/components/hud/GraphicsModeControl.svelte';
	import type { GraphicsCapabilities, GraphicsMode } from '$lib/stores/graphics';
	import { HULL_CLASSES, SHIP_LIVERIES, defaultPlayerSetup } from '$lib/engine/game';
	import type { AiProfile, GameSetup, PlayerCount, PlayerSetup, SeatController, SpeedModifiers } from '$lib/engine/types';

	type SeatDraft = PlayerSetup & { id: number };

	let {
		onLaunch,
		onHelp,
		graphicsMode,
		graphicsCapabilities,
		onGraphicsModeChange,
	}: {
		onLaunch: (count: PlayerCount, setup: GameSetup) => void;
		onHelp: () => void;
		graphicsMode: GraphicsMode;
		graphicsCapabilities: GraphicsCapabilities;
		onGraphicsModeChange: (mode: GraphicsMode) => void;
	} = $props();
	let selectedCount = $state<PlayerCount>(2);
	const counts: readonly PlayerCount[] = [2, 3, 4];
	let seats = $state<SeatDraft[]>(Array.from({ length: 4 }, (_, id) => ({ ...defaultPlayerSetup(id), id })));
	let modifiers = $state<SpeedModifiers>({ quickStart: false, turnLimit: false, hostileTakeover: false });
	let visibleSeats = $derived(seats.slice(0, selectedCount));
	let invalid = $derived(visibleSeats.some((player) => !player.name.trim()));

	function setController(player: SeatDraft, controller: SeatController): void {
		player.controller = controller;
	}

	function setProfile(player: SeatDraft, profile: AiProfile): void {
		player.controller = { type: 'ai', profile };
	}

	function launch(): void {
		if (invalid) return;
		onLaunch(selectedCount, {
			players: visibleSeats.map((player) => ({
				name: player.name.trim(),
				hull: player.hull,
				livery: player.livery,
				controller: player.controller.type === 'ai'
					? { type: 'ai', profile: player.controller.profile }
					: { type: 'human' },
			})),
			modifiers: { ...modifiers },
		});
	}
</script>

<main
	class="setup-screen"
	data-graphics-mode={graphicsMode}
	data-motion={!graphicsCapabilities.reducedMotion && graphicsCapabilities.canvas ? 'enabled' : 'disabled'}
>
	<div class="setup-atmosphere" aria-hidden="true"></div>
	<header class="setup-header">
		<div class="brand-mark" aria-hidden="true"><span></span><span></span></div>
		<div><p class="eyebrow">ORBITAL FLIGHT DECK // CASSINI TELEMETRY</p><h1>SPACE <span>MONOPOLY</span></h1><p class="subtitle">TACTICAL STAR CHART · HUMAN + AI MISSION CONTROL</p></div>
		<div class="header-actions"><Badge variant="outline">PROTOCOL 03</Badge><Button variant="outline" class="manual-button" onclick={onHelp}>FLIGHT MANUAL</Button></div>
	</header>

	<div class="setup-grid">
		<section class="briefing-panel">
			<Card class="setup-panel briefing-card">
				<div class="panel-kicker"><span>01</span> MISSION BRIEFING</div><h2>Claim the orbital ring.</h2>
				<p class="briefing-copy">Twenty-eight sectors. Two dice. One clockwise race through the solar system. Earth grants a +200 CR Mission Grant; wormholes rewrite the flight plan.</p>
				<div class="briefing-stats"><div><strong>28</strong><span>SECTORS</span></div><div><strong>2D6</strong><span>FLIGHT VECTOR</span></div><div><strong>200</strong><span>EARTH GRANT</span></div></div>
				<div class="sector-legend"><span><i class="legend-dot earth"></i>EARTH / GRANT</span><span><i class="legend-dot warp"></i>WORMHOLE / 07 ↔ 21</span><span><i class="legend-dot hazard"></i>BLACK HOLE / TRAP</span></div>
			</Card>
			<Card class="setup-panel parameters-card">
				<div class="panel-kicker"><span>02</span> MISSION PARAMETERS</div>
				<div class="parameter-row"><span>MODE</span><strong>{visibleSeats.every((player) => player.controller.type === 'ai') ? 'ALL-AI SPECTATOR' : visibleSeats.some((player) => player.controller.type === 'ai') ? 'HUMAN + AI' : 'LOCAL HOTSEAT'}</strong></div><div class="parameter-row"><span>STARTING RESERVE</span><strong>1,500 CR</strong></div>
				<p class="parameter-note">Configure each hull, callsign, livery, and pilot. AI Pilots act autonomously; optional modifiers are off unless enabled.</p>
				<div class="modifier-list">
					<div class="modifier-row"><div><strong>QUICK START</strong><p>Deal two random unowned planets or moons to every seat, free.</p></div><div class="modifier-control"><span class="modifier-state" aria-hidden="true">{modifiers.quickStart ? 'ON' : 'OFF'}</span><Switch bind:checked={modifiers.quickStart} aria-label="Quick Start" /></div></div>
					<div class="modifier-row"><div><strong>TURN LIMIT</strong><p>After round 20, highest canonical net worth wins; lowest seat breaks ties.</p></div><div class="modifier-control"><span class="modifier-state" aria-hidden="true">{modifiers.turnLimit ? 'ON' : 'OFF'}</span><Switch bind:checked={modifiers.turnLimit} aria-label="Turn Limit" /></div></div>
					<div class="modifier-row"><div><strong>HOSTILE TAKEOVER</strong><p>Buy an opponent’s tier-0 planet for 2× base price; mortgage is preserved.</p></div><div class="modifier-control"><span class="modifier-state" aria-hidden="true">{modifiers.hostileTakeover ? 'ON' : 'OFF'}</span><Switch bind:checked={modifiers.hostileTakeover} aria-label="Hostile Takeover" /></div></div>
				</div>
				<div class="graphics-setting">
					<GraphicsModeControl
						mode={graphicsMode}
						onChange={onGraphicsModeChange}
						disabled={graphicsCapabilities.reducedMotion || !graphicsCapabilities.canvas}
						disabledReason={graphicsCapabilities.reducedMotion ? 'Reduced motion requires Classic HUD' : 'Canvas is unavailable'}
					/>
				</div>
			</Card>
		</section>

		<section class="fleet-panel">
			<Card class="setup-panel fleet-card">
				<div class="fleet-heading"><div><div class="panel-kicker"><span>03</span> FLEET CONFIGURATION</div><h2>Select mission complement</h2></div><Badge variant="secondary">{selectedCount} SEATS</Badge></div>
				<div class="count-selector" role="group" aria-label="Player count">{#each counts as count (count)}<Button variant={selectedCount === count ? 'default' : 'outline'} class="count-button" aria-pressed={selectedCount === count} onclick={() => (selectedCount = count)}>{count} PILOTS</Button>{/each}</div>
				<div class="seat-grid">
					{#each visibleSeats as player (player.id)}
						<div class="seat-card" style={`--livery: ${player.livery};`} data-setup-seat={player.id}>
							<div class="seat-topline"><span>SEAT 0{player.id + 1}</span><span>{player.controller.type === 'ai' ? 'AI PILOT' : 'HUMAN'}</span></div>
							<div class="controller-picker" role="group" aria-label={`Seat ${player.id + 1} controller`}>
								<button type="button" class:selected={player.controller.type === 'human'} aria-pressed={player.controller.type === 'human'} data-controller="human" onclick={() => setController(player, { type: 'human' })}>HUMAN</button>
								<button type="button" class:selected={player.controller.type === 'ai'} aria-pressed={player.controller.type === 'ai'} data-controller="ai" onclick={() => setController(player, { type: 'ai', profile: player.controller.type === 'ai' ? player.controller.profile : 'conservative' })}>AI PILOT</button>
							</div>
							{#if player.controller.type === 'ai'}
								<div class="profile-picker" role="group" aria-label={`Seat ${player.id + 1} AI profile`}>
									<button type="button" class:selected={player.controller.profile === 'conservative'} aria-pressed={player.controller.profile === 'conservative'} data-profile="conservative" onclick={() => setProfile(player, 'conservative')}>CONSERVATIVE</button>
									<button type="button" class:selected={player.controller.profile === 'aggressive'} aria-pressed={player.controller.profile === 'aggressive'} data-profile="aggressive" onclick={() => setProfile(player, 'aggressive')}>AGGRESSIVE</button>
								</div>
								<p class="profile-note">{player.controller.profile === 'conservative' ? 'Keeps a 500 CR reserve; favors safe pairs.' : 'Commits with a 200 CR reserve; favors pairs and warp gates.'}</p>
							{/if}
							<div class="seat-ship"><ShipToken {player} space={0} context="setup" active /></div>
							<label class="callsign"><span>CALLSIGN</span><input bind:value={player.name} maxlength="32" aria-label={`Seat ${player.id + 1} callsign`} /></label>
							<label class="hull-select"><span>HULL ICON</span><select bind:value={player.hull} aria-label={`Seat ${player.id + 1} hull`}>{#each HULL_CLASSES as hull (hull)}<option value={hull}>{hull.toUpperCase()}</option>{/each}</select></label>
							<div class="livery-picker" role="group" aria-label={`Seat ${player.id + 1} livery`}>{#each SHIP_LIVERIES as livery (livery)}<button type="button" class="swatch" class:selected={player.livery === livery} style={`--swatch: ${livery};`} aria-label={`Seat ${player.id + 1} livery ${livery}`} aria-pressed={player.livery === livery} onclick={() => (player.livery = livery)}></button>{/each}</div>
						</div>
					{/each}
				</div>
				<div class="launch-row"><div><span class="micro-label">FLIGHT CLEARANCE</span><strong>{invalid ? 'CALLSIGNS REQUIRED' : 'ALL SYSTEMS NOMINAL'}</strong></div><Button class="launch-button" disabled={invalid} onclick={launch}>LAUNCH MISSION</Button></div>
			</Card>
		</section>
	</div>
	<footer class="setup-footer"><span>{graphicsMode === 'enhanced' ? 'Cassini Operations · Enhanced Flight Deck' : 'Cassini Operations · Static Flight Deck'}</span><span>NO UPLINK REQUIRED</span></footer>
</main>

<style>
	.setup-screen { position: relative; min-height: 100dvh; padding: 28px clamp(16px, 4vw, 64px) 18px; overflow-x: hidden; background: radial-gradient(circle at 78% 12%, rgb(143 123 255 / 10%), transparent 28%), radial-gradient(circle at 12% 85%, rgb(75 225 255 / 7%), transparent 30%), var(--background); }
	.setup-atmosphere { position: absolute; inset: 0; pointer-events: none; opacity: .22; background-image: linear-gradient(rgb(75 225 255 / 8%) 1px, transparent 1px), linear-gradient(90deg, rgb(75 225 255 / 8%) 1px, transparent 1px); background-size: 54px 54px; mask-image: linear-gradient(to bottom, black, transparent 85%); }
	.setup-header, .setup-grid, .setup-footer { position: relative; z-index: 1; max-width: 1400px; margin-inline: auto; }
	.setup-header { display: flex; align-items: center; gap: 18px; padding-bottom: 28px; border-bottom: 1px solid var(--border-strong); }
	.brand-mark { position: relative; flex: 0 0 58px; width: 58px; height: 58px; border: 1px solid var(--signal-ion); border-radius: 50%; box-shadow: 0 0 20px rgb(75 225 255 / 15%); }
	.brand-mark span:first-child { position: absolute; inset: 12px; border: 1px dashed var(--signal-violet); border-radius: 50%; }
	.brand-mark span:last-child { position: absolute; left: 26px; top: 5px; width: 5px; height: 48px; background: var(--signal-ion); transform: rotate(35deg); }
	.eyebrow, .subtitle, .panel-kicker, .micro-label { font-family: var(--font-mono); letter-spacing: .14em; }
	.eyebrow { margin: 0 0 7px; color: var(--signal-ion); font-size: 10px; }
	h1 { margin: 0; font-size: clamp(30px, 4.5vw, 58px); line-height: .9; letter-spacing: .04em; }
	h1 span { color: var(--signal-ion); }
	.subtitle { margin: 10px 0 0; color: var(--muted-foreground); font-size: 10px; }
	.header-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
	.header-actions :global(.manual-button) { min-height: 44px; font-family: var(--font-mono); font-size: 10px; }
	.setup-grid { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 20px; padding-top: 26px; }
	.briefing-panel, .fleet-panel { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	:global(.setup-panel) { border-color: var(--border-strong); background: linear-gradient(145deg, rgb(17 27 47 / 94%), rgb(10 16 29 / 96%)); box-shadow: inset 0 1px 0 rgb(233 238 251 / 7%), 0 10px 25px rgb(0 0 0 / 25%); }
	:global(.briefing-card), :global(.parameters-card), :global(.fleet-card) { padding: 22px; }
	.panel-kicker { display: flex; align-items: center; gap: 8px; color: var(--signal-ion); font-size: 10px; }
	.panel-kicker span { display: inline-grid; place-items: center; width: 22px; height: 22px; border: 1px solid var(--border-strong); color: var(--muted-foreground); font-size: 9px; }
	:global(.briefing-card) h2, .fleet-heading h2 { margin: 18px 0 10px; font-size: clamp(21px, 2.2vw, 30px); line-height: 1; }
	.briefing-copy { max-width: 46ch; margin: 0; color: var(--muted-foreground); font-size: 13px; line-height: 1.55; }
	.briefing-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 24px; }
	.briefing-stats div { padding: 12px 8px; border: 1px solid var(--border); background: rgb(6 10 19 / 45%); }
	.briefing-stats strong { display: block; color: var(--signal-mint); font-family: var(--font-mono); font-size: 22px; font-variant-numeric: tabular-nums; }
	.briefing-stats span { display: block; margin-top: 5px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.sector-legend { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 20px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	.sector-legend span { display: flex; align-items: center; gap: 5px; }
	.legend-dot { width: 6px; height: 6px; border-radius: 50%; }
	.legend-dot.earth { background: var(--signal-mint); }.legend-dot.warp { background: var(--signal-violet); }.legend-dot.hazard { background: var(--signal-crimson); }
	.parameter-row { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 10px; }
	.parameter-row span { color: var(--micro-foreground); }.parameter-row strong { color: var(--foreground); font-weight: 400; text-align: right; }
	.parameter-note { margin: 14px 0; color: var(--muted-foreground); font-size: 12px; line-height: 1.45; }
	.modifier-list { display: flex; flex-direction: column; gap: 8px; }
	.modifier-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px; border: 1px solid var(--border); background: rgb(6 10 19 / 35%); }
	.modifier-row strong { color: var(--signal-ion); font-family: var(--font-mono); font-size: 10px; letter-spacing: .08em; }.modifier-row p { margin: 4px 0 0; color: var(--muted-foreground); font-size: 11px; line-height: 1.35; }
	.modifier-control { display: flex; align-items: center; gap: 8px; }
	.modifier-state { min-width: 22px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; text-align: right; }
	.modifier-row :global(button) { flex: 0 0 auto; }
	.modifier-row :global(button[data-state]) { position: relative; width: 44px; height: 44px; min-width: 44px; min-height: 44px; padding: 0; border: 0; background: transparent; box-shadow: none; }
	.modifier-row :global(button[data-state]::before) { content: ''; position: absolute; top: 12px; left: 4px; width: 36px; height: 20px; border: 2px solid var(--border-strong); border-radius: 999px; background: var(--surface-elevated); box-shadow: inset 0 1px 3px rgb(0 0 0 / 45%); }
	.modifier-row :global(button[data-state='checked']::before) { border-color: var(--signal-ion); background: var(--signal-ion); }
	.modifier-row :global(button[data-state] > span) { position: absolute; top: 14px; left: 6px; width: 16px; height: 16px; border-radius: 50%; background: var(--muted-foreground); box-shadow: 0 1px 3px rgb(0 0 0 / 55%); transform: none; }
	.modifier-row :global(button[data-state='checked'] > span) { background: var(--background); transform: translateX(16px); }
	.graphics-setting { margin-top: 12px; }
	:global(.fleet-card) { flex: 1; }.fleet-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }.fleet-heading h2 { margin-bottom: 0; font-size: 22px; }
	.count-selector { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 22px 0 16px; }.count-selector :global(.count-button) { min-height: 44px; height: 44px; font-family: var(--font-mono); font-size: 10px; letter-spacing: .08em; }
	.seat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	.seat-card { min-width: 0; padding: 12px; border: 1px solid color-mix(in srgb, var(--livery) 42%, var(--border)); border-radius: 5px; background: rgb(6 10 19 / 50%); }
	.seat-topline { display: flex; justify-content: space-between; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.controller-picker, .profile-picker { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 8px; }
	.controller-picker button, .profile-picker button { min-height: 44px; padding: 4px; border: 1px solid var(--border-strong); border-radius: 3px; background: var(--background); color: var(--muted-foreground); font: 9px var(--font-mono); letter-spacing: .04em; cursor: pointer; }
	.controller-picker button.selected, .profile-picker button.selected { border-color: var(--signal-ion); color: var(--signal-ion); background: rgb(75 225 255 / 8%); }
	.profile-picker button { min-height: 44px; font-size: 8px; }
	.profile-note { min-height: 28px; margin: 6px 0 0; color: var(--muted-foreground); font-size: 10px; line-height: 1.35; }
	.seat-ship { width: 58px; height: 58px; margin: 8px auto; }.callsign, .hull-select { display: flex; flex-direction: column; gap: 4px; margin-top: 7px; }.callsign span, .hull-select span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	.callsign input, .hull-select select { width: 100%; min-height: 44px; padding: 6px 8px; border: 1px solid var(--border-strong); border-radius: 3px; outline: none; background: var(--background); color: var(--foreground); font: inherit; font-size: 12px; }.callsign input:focus, .hull-select select:focus { border-color: var(--signal-ion); }
	.livery-picker { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; }.swatch { flex: 0 0 44px; width: 44px; height: 44px; padding: 0; border: 2px solid transparent; border-radius: 50%; background: var(--swatch); cursor: pointer; }.swatch.selected { border-color: var(--foreground); box-shadow: 0 0 0 2px var(--background), 0 0 0 3px var(--swatch); }
	.launch-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--border-strong); }.launch-row > div { display: flex; flex-direction: column; gap: 5px; }.launch-row strong { color: var(--signal-mint); font-family: var(--font-mono); font-size: 10px; }.launch-row :global(.launch-button) { min-height: 48px; height: 48px; padding-inline: 22px; font-size: 12px; letter-spacing: .09em; }
	.setup-footer { display: flex; justify-content: space-between; gap: 12px; padding-top: 24px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	@media (max-width: 900px) { .setup-grid { grid-template-columns: 1fr; } }
	@media (max-width: 639px) { .setup-screen { padding: 20px 16px; }.setup-header { padding-bottom: 20px; flex-wrap: wrap; }.header-actions { flex: 0 0 100%; margin-left: 0; justify-content: flex-end; }.brand-mark { flex-basis: 46px; width: 46px; height: 46px; }.brand-mark span:last-child { left: 20px; height: 38px; }.header-actions > :global(.badge) { display: none; }.header-actions :global(.manual-button) { padding: 0 10px; font-size: 9px; } :global(.briefing-card), :global(.parameters-card), :global(.fleet-card) { padding: 16px; }.briefing-stats { margin-top: 16px; }.seat-ship { width: 48px; height: 48px; } }
	@media (max-width: 430px) { .setup-header { gap: 12px; }h1 { font-size: 32px; }.eyebrow, .subtitle { font-size: 10px; }.briefing-copy { font-size: 12px; }.briefing-stats span, .sector-legend, .setup-footer { font-size: 10px; }.sector-legend { gap: 8px; }.callsign span, .hull-select span { font-size: 9px; }.profile-picker button { font-size: 9px; }.fleet-heading h2 { font-size: 19px; }.seat-grid { grid-template-columns: 1fr; gap: 7px; }.seat-card { padding: 12px; }.swatch { width: 44px; height: 44px; }.livery-picker { gap: 7px; }.launch-row { align-items: stretch; flex-direction: column; }.launch-row :global(.launch-button) { width: 100%; } }
</style>
