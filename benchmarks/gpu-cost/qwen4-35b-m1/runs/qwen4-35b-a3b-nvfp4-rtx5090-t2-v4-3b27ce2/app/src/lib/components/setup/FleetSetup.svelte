<script lang="ts">
	import { game } from '../../stores/game.svelte';
	import { FLEET } from '../board/geometry';
	import HullIcon from '../board/HullIcon.svelte';
	import { Button } from '../ui/button';
	import { Card } from '../ui/card';

	let playerCount = $state(2);

	const hullOrder = ['vanguard', 'cassini', 'helios', 'aegis'] as const;
	const seats = $derived(hullOrder.slice(0, playerCount));

	const briefing = [
		'28 sectors ring the Sol perimeter — Earth (00) is the launch pad and mission-grant checkpoint.',
		'Wormhole Alpha (07) and Beta (21) are linked: landing on one slingshots your ship 14 sectors forward.',
		'The Black Hole (14) locks your hull in the event horizon — roll doubles or burn 50 CR thruster fuel.',
		'Pass or land on Earth to bank a +200 CR mission grant. Highest reserve when the run ends wins.'
	];
</script>

<main class="setup" data-testid="setup-screen">
	<div class="atmosphere" aria-hidden="true"></div>
	<div class="console">
		<header class="lockup">
			<p class="kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
			<h1 class="title">SPACE MONOPOLY</h1>
			<p class="subtitle">MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
		</header>

		<div class="panels">
			<Card class="setup-card fleet-card" data-testid="fleet-config">
				<h2 class="panel-title">FLEET CONFIGURATION</h2>
				<div class="count-row" role="group" aria-label="Player count">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={playerCount === count ? 'default' : 'outline'}
							class="count-btn"
							aria-pressed={playerCount === count}
							data-testid={`players-${count}`}
							onclick={() => {
								playerCount = count;
							}}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>
				<ul class="seats">
					{#each seats as hull, i (hull)}
						<li class="seat" style:border-color={FLEET[hull].color}>
							<span class="seat-hull" style:color={FLEET[hull].color} style:filter="drop-shadow(0 0 6px {FLEET[hull].glow})">
								<HullIcon {hull} class="h-full w-full" />
							</span>
							<span class="seat-meta">
								<span class="seat-callsign">{FLEET[hull].label}-1</span>
								<span class="seat-role">COMMANDER {i + 1} · HOTSEAT</span>
							</span>
						</li>
					{/each}
				</ul>
				<Button
					class="launch"
					size="lg"
					data-testid="launch-mission"
					onclick={() => game.start(playerCount)}
				>
					LAUNCH MISSION
				</Button>
			</Card>

			<Card class="setup-card brief-card">
				<h2 class="panel-title">MISSION BRIEFING</h2>
				<ul class="brief">
					{#each briefing as line (line)}
						<li class="brief-line">{line}</li>
					{/each}
				</ul>
				<p class="footnote">
					<span class="foot-tag">M1 POC</span>
					Movement, wormholes &amp; Black Hole mechanics — economy and cards land in later milestones.
				</p>
			</Card>
		</div>
	</div>
</main>

<style>
	.setup {
		position: relative;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px 14px;
		overflow-x: hidden;
	}

	.atmosphere {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(70% 55% at 18% 8%, rgba(75, 225, 255, 0.09), transparent 60%),
			radial-gradient(60% 50% at 85% 90%, rgba(143, 123, 255, 0.1), transparent 60%),
			radial-gradient(45% 40% at 70% 20%, rgba(255, 184, 77, 0.05), transparent 60%),
			linear-gradient(rgba(27, 37, 55, 0.35) 1px, transparent 1px),
			linear-gradient(90deg, rgba(27, 37, 55, 0.35) 1px, transparent 1px);
		background-size:
			auto,
			auto,
			auto,
			56px 56px,
			56px 56px;
		mask-image: radial-gradient(85% 85% at 50% 45%, black 55%, transparent 100%);
	}

	.console {
		position: relative;
		width: min(860px, 100%);
		display: flex;
		flex-direction: column;
		gap: 18px;
	}

	.lockup {
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.kicker {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.32em;
		color: var(--signal-ion);
		margin: 0;
	}

	.title {
		margin: 0;
		font-size: clamp(30px, 7vw, 54px);
		font-weight: 700;
		letter-spacing: 0.14em;
		line-height: 1;
		background: linear-gradient(180deg, #ffffff, #9fb4d8 70%, #6d84ad);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		text-shadow: 0 0 34px rgba(75, 225, 255, 0.25);
	}

	.subtitle {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.22em;
		color: var(--muted-foreground);
	}

	.panels {
		display: grid;
		grid-template-columns: 1fr;
		gap: 14px;
	}

	@media (min-width: 760px) {
		.panels {
			grid-template-columns: 1.1fr 0.9fr;
		}
	}

	:global(.setup-card) {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 18px;
		border-color: var(--border-strong);
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.045), transparent 22%),
			var(--card);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 16px 40px rgba(0, 0, 0, 0.55);
	}

	.panel-title {
		margin: 0;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--foreground);
		border-bottom: 1px solid var(--border);
		padding-bottom: 8px;
	}

	.count-row {
		display: flex;
		gap: 8px;
	}

	:global(.count-btn) {
		flex: 1;
		min-height: 44px;
		font-family: var(--font-mono);
		letter-spacing: 0.1em;
		font-size: 12px;
	}

	.seats {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.seat {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px;
		border: 1px solid;
		border-radius: var(--radius-md);
		background:
			linear-gradient(90deg, rgba(233, 238, 251, 0.04), transparent 55%),
			var(--surface-elevated);
	}

	.seat-hull {
		width: 30px;
		height: 30px;
		flex: none;
	}

	.seat-meta {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.seat-callsign {
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.1em;
	}

	.seat-role {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
	}

	:global(.launch) {
		min-height: 52px;
		font-weight: 700;
		letter-spacing: 0.2em;
		box-shadow:
			0 0 26px rgba(75, 225, 255, 0.4),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	.brief {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.brief-line {
		position: relative;
		padding-left: 16px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--muted-foreground);
	}

	.brief-line::before {
		content: '';
		position: absolute;
		left: 0;
		top: 6px;
		width: 7px;
		height: 7px;
		border: 1px solid var(--signal-ion);
		transform: rotate(45deg);
	}

	.footnote {
		margin: 0;
		margin-top: auto;
		font-family: var(--font-mono);
		font-size: 9.5px;
		letter-spacing: 0.06em;
		line-height: 1.6;
		color: var(--micro-foreground);
	}

	.foot-tag {
		color: var(--signal-amber);
		border: 1px solid rgba(255, 184, 77, 0.4);
		border-radius: 4px;
		padding: 1px 5px;
		margin-right: 6px;
	}
</style>
