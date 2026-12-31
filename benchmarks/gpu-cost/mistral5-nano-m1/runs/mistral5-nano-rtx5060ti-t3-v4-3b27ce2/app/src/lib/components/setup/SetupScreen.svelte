<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { createGame } from '$lib/engine/game';
	import { game } from '$lib/stores/game.svelte';

	const seats = createGame(4).players;
	const counts = [2, 3, 4] as const;
</script>

<main class="setup-screen">
	<section class="setup-shell" aria-labelledby="setup-title">
		<header class="setup-header">
			<div class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></div>
			<div>
				<p class="eyebrow">CASSINI TELEMETRY / MISSION 01</p>
				<h1 id="setup-title">SPACE <span>MONOPOLY</span></h1>
				<p class="subtitle">ORBITAL FLIGHT DECK · TACTICAL STAR CHART</p>
			</div>
			<Badge variant="outline" class="badge">2–4 CREW</Badge>
		</header>

		<div class="setup-grid">
			<Card class="briefing-panel">
				<div class="panel-kicker">MISSION BRIEFING</div>
				<h2>Claim the orbital ring.</h2>
				<p class="briefing-copy">
					Two to four commanders. One clockwise circuit. Roll the dice, cross Earth for
					mission grants, and outmaneuver the gravity wells.
				</p>
				<div class="parameter-list">
					<div><span>STARTING RESERVE</span><strong>1,500 CR</strong></div>
					<div><span>EARTH MISSION GRANT</span><strong class="mint">+200 CR</strong></div>
					<div><span>TACTICAL RING</span><strong>28 SECTORS</strong></div>
					<div><span>MODE</span><strong>HOTSEAT</strong></div>
				</div>
				<div class="briefing-note">
					<span class="note-line"></span>
					<p>Wormholes fold the ring. The Black Hole holds until doubles or 50 CR fuel.</p>
				</div>
			</Card>

			<Card class="fleet-panel">
				<div class="fleet-panel-heading">
					<div>
						<div class="panel-kicker">FLEET CONFIGURATION</div>
						<h2>Select mission crew</h2>
					</div>
					<span class="seat-count">{game.playerCount} SEATS</span>
				</div>
				<div class="count-picker" aria-label="Number of players">
					{#each counts as count (count)}
						<Button
							variant={game.playerCount === count ? 'default' : 'outline'}
							onclick={() => (game.playerCount = count)}
							aria-pressed={game.playerCount === count}
							class="h-12 min-w-12 count-button"
							data-testid={`player-count-${count}`}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>
				<div class="seat-grid">
					{#each seats as seat, index (seat.id)}
						<div class="seat-card" class:available={index < game.playerCount}>
							<div class="seat-topline">
								<span>SEAT 0{index + 1}</span>
								<span class="livery-swatch" style={`background: ${seat.livery}`}></span>
							</div>
							<div class="seat-ship">
								<ShipToken player={seat} position={0} active={index === 0} testId={`seat-ship-${seat.id}`} />
							</div>
							<strong>{seat.callsign}</strong>
							<span class="hull-label">{seat.hull.toUpperCase()} HULL</span>
						</div>
					{/each}
				</div>
			</Card>
		</div>

		<footer class="setup-footer">
			<div class="footer-telemetry"><span class="status-dot"></span>FLIGHT SYSTEMS NOMINAL · LOCAL HOTSEAT</div>
			<Button
				onclick={() => game.launch(game.playerCount)}
				class="h-12 min-w-44 launch-button"
				data-testid="launch-mission"
			>
				LAUNCH MISSION <span aria-hidden="true">→</span>
			</Button>
		</footer>
	</section>
</main>

<style>
	.setup-screen {
		min-height: 100dvh;
		background:
			radial-gradient(circle at 80% 10%, rgb(143 123 255 / 9%), transparent 30%),
			radial-gradient(circle at 10% 85%, rgb(75 225 255 / 6%), transparent 32%),
			var(--background);
		display: grid;
		place-items: center;
		padding: 24px;
	}

	.setup-shell { width: min(1120px, 100%); }
	.setup-header { display: flex; align-items: center; gap: 18px; margin-bottom: 24px; }

	.brand-mark {
		position: relative;
		width: 54px;
		height: 54px;
		border: 1px solid var(--signal-ion);
		transform: rotate(45deg);
	}

	.brand-mark span { position: absolute; background: var(--signal-ion); }
	.brand-mark span:nth-child(1) { width: 30px; height: 2px; top: 25px; left: 11px; }
	.brand-mark span:nth-child(2) { width: 2px; height: 30px; top: 11px; left: 25px; }
	.brand-mark span:nth-child(3) { width: 8px; height: 8px; top: 22px; left: 22px; background: var(--signal-amber); }

	.eyebrow,
	.panel-kicker {
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.16em;
	}

	.setup-header h1 {
		margin: 3px 0 0;
		font-size: clamp(28px, 4vw, 48px);
		letter-spacing: 0.04em;
		line-height: 1;
	}

	.setup-header h1 span { color: var(--signal-ion); }
	.subtitle { margin: 8px 0 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.12em; }
	.setup-header :global(.badge) { margin-left: auto; }
	.setup-grid { display: grid; grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr); gap: 16px; }

	.setup-grid :global(.briefing-panel),
	.setup-grid :global(.fleet-panel) {
		padding: 22px;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px rgb(233 238 251 / 8%), 0 14px 35px rgb(0 0 0 / 35%);
	}

	.setup-grid h2 { margin: 8px 0 10px; font-size: 23px; letter-spacing: 0.02em; }
	.briefing-copy { max-width: 42ch; color: var(--muted-foreground); font-size: 14px; line-height: 1.55; }

	.parameter-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1px;
		margin-top: 24px;
		background: var(--border);
		border: 1px solid var(--border);
	}

	.parameter-list div { display: flex; flex-direction: column; gap: 5px; padding: 12px; background: var(--card); }
	.parameter-list span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: 0.08em; }
	.parameter-list strong { font-family: var(--font-mono); font-size: 14px; font-variant-numeric: tabular-nums; }
	.parameter-list strong.mint { color: var(--signal-mint); }
	.briefing-note { display: flex; gap: 10px; margin-top: 22px; color: var(--muted-foreground); font-size: 12px; line-height: 1.45; }
	.note-line { flex: none; width: 2px; background: var(--signal-amber); }
	.briefing-note p { margin: 0; }
	.fleet-panel-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
	.seat-count { color: var(--signal-amber); font-family: var(--font-mono); font-size: 10px; white-space: nowrap; }
	.count-picker { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; margin: 16px 0; }
	:global(.count-button) { font-family: var(--font-mono); font-size: 10px; }
	.seat-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }

	.seat-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 0;
		padding: 9px 5px;
		background: var(--muted);
		border: 1px dashed var(--border);
		transition: opacity 160ms ease, border-color 160ms ease;
	}

	.seat-card.available { background: var(--surface-elevated); border-style: solid; border-color: var(--border-strong); }
	.seat-card:first-child.available { border-color: var(--signal-ion); }
	.seat-topline { display: flex; align-items: center; justify-content: space-between; width: 100%; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; }
	.livery-swatch { width: 8px; height: 8px; }
	.seat-ship { display: grid; place-items: center; height: 54px; }
	.seat-ship :global(.ship-token) { width: 44px; height: 44px; }
	.seat-card > strong { font-size: 10px; white-space: nowrap; }
	.hull-label { margin-top: 3px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 7px; }
	.setup-footer { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 20px; }
	.footer-telemetry { display: flex; align-items: center; gap: 7px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.08em; }
	.status-dot { width: 6px; height: 6px; background: var(--signal-mint); box-shadow: 0 0 7px var(--signal-mint); }
	:global(.launch-button) { font-weight: 700; letter-spacing: 0.06em; }

	@media (max-width: 700px) {
		.setup-screen { display: block; padding: 10px; }
		.setup-header { gap: 12px; margin-bottom: 10px; }
		.brand-mark { width: 38px; height: 38px; }
		.brand-mark span:nth-child(1) { width: 22px; left: 7px; top: 17px; }
		.brand-mark span:nth-child(2) { height: 22px; left: 17px; top: 7px; }
		.brand-mark span:nth-child(3) { left: 15px; top: 15px; }
		.setup-header h1 { font-size: 27px; }
		.setup-header :global(.badge), .subtitle { display: none; }
		.setup-grid { grid-template-columns: 1fr; gap: 10px; }
		.setup-grid :global(.briefing-panel), .setup-grid :global(.fleet-panel) { padding: 12px; }
		.setup-grid h2 { margin: 6px 0 8px; font-size: 20px; }
		.parameter-list { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 15px; }
		.parameter-list div { padding: 7px; }
		.parameter-list span { font-size: 11px; }
		.parameter-list strong { font-size: 12px; }
		.briefing-copy, .briefing-note { display: none; }
		.seat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.seat-card { padding: 7px 6px; }
		.seat-ship { height: 38px; }
		.seat-ship :global(.ship-token) { width: 38px; height: 38px; }
		.seat-card > strong { font-size: 11px; }
		.hull-label { font-size: 11px; }
		.seat-topline { font-size: 10px; }
		.setup-footer { align-items: stretch; flex-direction: column; margin-top: 10px; }
		.footer-telemetry { justify-content: center; font-size: 11px; }
		.eyebrow, .panel-kicker { font-size: 11px; }
		:global(.count-button) { font-size: 12px; }
		:global(.launch-button) { width: 100%; }
	}

	@media (prefers-reduced-motion: reduce) {
		.seat-card { transition: none; }
	}
</style>
