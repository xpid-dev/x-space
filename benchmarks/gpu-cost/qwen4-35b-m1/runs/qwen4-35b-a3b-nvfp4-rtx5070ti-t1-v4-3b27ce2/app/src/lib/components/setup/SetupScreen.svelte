<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { FLEET } from '$lib/engine/game';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { gameUi } from '$lib/stores/game.svelte';

	let crewSize = $state(2);

	const counts = [2, 3, 4] as const;
	const seats = $derived(FLEET.slice(0, 4));
</script>

<main class="orbital-void setup-screen" data-testid="setup-screen">
	<div class="setup-frame depth-enter flight-deck-panel hud-corners">
		<header class="setup-header">
			<p class="micro-label setup-kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY LINK ACTIVE</p>
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-subtitle">MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
		</header>

		<section class="briefing" aria-label="Mission briefing">
			<p>
				<span class="briefing-key">RING PROTOCOL</span>
				Loop the 28-sector ring clockwise from Earth. Every flyby credits a +200 CR Mission Grant.
			</p>
			<p>
				<span class="briefing-key">ANOMALIES</span>
				Wormholes warp your hull half the ring; the Black Hole holds ships until doubles break the
				horizon or 50 CR of thruster fuel burns it free.
			</p>
			<p>
				<span class="briefing-key">COMMAND</span>
				Hotseat protocol — pass the deck after every roll. Last commander with credits holds the
				orbits.
			</p>
		</section>

		<section aria-label="Fleet configuration">
			<div class="fleet-head">
				<span class="micro-label">FLEET SEATS</span>
				<div class="count-switch" role="group" aria-label="Player count">
					{#each counts as count (count)}
						<button
							type="button"
							class="count-btn"
							class:count-active={crewSize === count}
							aria-pressed={crewSize === count}
							data-testid="fleet-count-{count}"
							onclick={() => (crewSize = count)}
						>
							{count}
						</button>
					{/each}
				</div>
			</div>

			<ul class="seat-grid">
				{#each seats as ship, i (ship.hull)}
					{@const seated = i < crewSize}
					<li
						class="seat-card {seated ? '' : 'seat-standby'}"
						style="--livery: {ship.livery}"
						data-testid="seat-{ship.hull}"
					>
						<div class="seat-hull-box">
							<ShipToken hull={ship.hull} color={ship.livery} />
						</div>
						<span class="seat-callsign">{ship.callsign}</span>
						<span class="seat-livery" style="background: {ship.livery}" aria-hidden="true"></span>
						<span class="micro-label seat-state">{seated ? 'PILOT READY' : 'STANDBY'}</span>
					</li>
				{/each}
			</ul>
		</section>

		<footer class="setup-footer">
			<Button
				data-testid="launch-mission"
				class="h-12 w-full font-display text-base font-bold tracking-[0.18em]"
				onclick={() => gameUi.launch(crewSize)}
			>
				LAUNCH MISSION
			</Button>
			<p class="micro-label setup-footnote">
				2–4 COMMANDERS · HOTSEAT · NO TRADING PROTOCOL IN THIS THEATER
			</p>
		</footer>
	</div>
</main>

<style>
	.setup-screen {
		min-height: 100dvh;
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: clamp(12px, 3vmin, 32px);
		overflow-x: hidden;
	}
	.setup-frame {
		width: min(680px, 100%);
		max-height: calc(100dvh - 24px);
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: clamp(14px, 2.6vmin, 24px);
		padding: clamp(16px, 3.4vmin, 32px);
	}
	.setup-header {
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.setup-kicker {
		color: var(--signal-ion);
	}
	.setup-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 6.4vmin, 52px);
		letter-spacing: 0.08em;
		line-height: 1;
		background: linear-gradient(180deg, var(--foreground), var(--muted-foreground));
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}
	.setup-subtitle {
		font-family: var(--font-mono);
		font-size: clamp(9px, 1.5vmin, 11px);
		letter-spacing: 0.22em;
		color: var(--muted-foreground);
	}
	.briefing {
		display: flex;
		flex-direction: column;
		gap: 6px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: rgba(6, 10, 19, 0.5);
		padding: 10px 12px;
		font-size: 12px;
		line-height: 1.45;
		color: var(--muted-foreground);
	}
	.briefing-key {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		margin-right: 8px;
	}
	.fleet-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 8px;
	}
	.count-switch {
		display: flex;
		gap: 4px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 3px;
		background: rgba(6, 10, 19, 0.6);
	}
	.count-btn {
		flex: 0 0 auto;
		width: 48px;
		height: 44px;
		border-radius: 6px;
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		color: var(--muted-foreground);
		transition: background 140ms ease, color 140ms ease;
		cursor: pointer;
	}
	.count-btn:hover {
		color: var(--foreground);
	}
	.count-active {
		background: var(--signal-ion);
		color: var(--primary-foreground);
		box-shadow: 0 0 10px rgba(75, 225, 255, 0.45);
	}
	.seat-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 8px;
	}
	.seat-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
		border: 1px solid var(--border-strong);
		border-top: 2px solid var(--livery);
		border-radius: 8px;
		background: var(--surface-elevated);
		padding: 10px 6px;
		transition: opacity 160ms ease;
	}
	.seat-standby {
		opacity: 0.35;
	}
	.seat-hull-box {
		width: clamp(30px, 5vmin, 40px);
		height: clamp(30px, 5vmin, 40px);
	}
	.seat-hull-box :global(svg) {
		width: 100%;
		height: 100%;
	}
	.seat-callsign {
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.08em;
		color: var(--foreground);
	}
	.seat-livery {
		width: 26px;
		height: 4px;
		border-radius: 2px;
		box-shadow: 0 0 8px var(--livery);
	}
	.seat-state {
		font-size: 8px;
	}
	.setup-footer {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: center;
	}
	.setup-footnote {
		text-align: center;
	}
</style>