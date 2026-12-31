<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { BOARD_SIZE, createGame, STARTING_CREDITS } from '$lib/engine/game';
	import type { PlayerCount } from '$lib/engine/types';

	let {
		playerCount,
		onCountChange,
		onLaunch,
	}: {
		playerCount: PlayerCount;
		onCountChange: (count: PlayerCount) => void;
		onLaunch: () => void;
	} = $props();

	const counts = [2, 3, 4] as const;
	let previewPlayers = $derived(createGame(playerCount).players);
</script>

<main class="setup-screen">
	<div class="setup-shell">
		<header class="setup-header">
			<div class="brand-lockup">
				<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
					<circle cx="32" cy="32" r="10" fill="none" stroke="currentColor" stroke-width="2" />
					<ellipse cx="32" cy="32" rx="29" ry="12" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-28 32 32)" />
					<path d="M32 4v8M32 52v8M4 32h8M52 32h8" stroke="currentColor" stroke-width="1.5" />
					<circle cx="32" cy="32" r="3" fill="currentColor" />
				</svg>
				<div>
					<p class="eyebrow">ORBITAL OPERATIONS / CASSINI TELEMETRY</p>
					<h1>SPACE <span>MONOPOLY</span></h1>
					<p class="subtitle">Mission Briefing &amp; Fleet Configuration</p>
				</div>
			</div>
			<div class="header-status"><span class="status-dot"></span> FLIGHT DECK ONLINE <strong>v1.0</strong></div>
		</header>

		<div class="setup-grid">
			<Card class="setup-panel mission-panel">
				<CardHeader>
					<p class="eyebrow">01 / MISSION PARAMETERS</p>
					<CardTitle>THE {BOARD_SIZE}-SECTOR RING</CardTitle>
				</CardHeader>
				<CardContent>
					<p class="mission-copy">Chart a course through the solar system. Pass Earth for a mission grant, thread the wormholes, and keep your hull clear of the event horizon.</p>
					<div class="mission-stats">
						<div><span>SECTORS</span><strong>{BOARD_SIZE}</strong></div>
						<div><span>START RESERVE</span><strong>{STARTING_CREDITS.toLocaleString()} CR</strong></div>
						<div><span>MODE</span><strong>HOTSEAT</strong></div>
					</div>
					<div class="mission-note"><span class="note-line"></span><p>Standard flight profile<br /><small>No speed modifiers engaged</small></p></div>
				</CardContent>
			</Card>

			<Card class="setup-panel fleet-panel">
				<CardHeader class="fleet-header">
					<div>
						<p class="eyebrow">02 / FLEET SEATS</p>
						<CardTitle>SELECT COMMAND COMPLEMENT</CardTitle>
					</div>
					<div class="count-selector" role="group" aria-label="Number of players">
						{#each counts as count (count)}
							<Button
								class="count-button"
								variant={playerCount === count ? 'default' : 'outline'}
								aria-pressed={playerCount === count}
								onclick={() => onCountChange(count)}
							>
								{count} PILOTS
							</Button>
						{/each}
					</div>
				</CardHeader>
				<CardContent>
					<div class="seat-grid">
						{#each previewPlayers as player (player.id)}
							<div class="seat-card" style={`--player-livery: ${player.livery};`}>
								<div class="seat-ship"><ShipToken {player} /></div>
								<div class="seat-copy">
									<span>SEAT {String(player.id + 1).padStart(2, '0')} / HUMAN</span>
									<strong>{player.name}</strong>
									<small>{player.hull.toUpperCase()} CLASS</small>
								</div>
								<span class="seat-signal"></span>
							</div>
						{/each}
					</div>
				</CardContent>
			</Card>
		</div>

		<footer class="setup-footer">
			<p><span class="status-dot"></span> ALL SYSTEMS NOMINAL <span class="footer-separator">/</span> AWAITING LAUNCH AUTHORIZATION</p>
			<Button class="launch-button" onclick={onLaunch}>LAUNCH MISSION <span aria-hidden="true">→</span></Button>
		</footer>
	</div>
</main>

<style>
	.setup-screen {
		min-height: 100dvh;
		padding: clamp(1rem, 3vw, 2.5rem);
		background:
			linear-gradient(rgba(75, 225, 255, 0.025) 1px, transparent 1px),
			linear-gradient(90deg, rgba(75, 225, 255, 0.025) 1px, transparent 1px),
			 radial-gradient(circle at 75% 15%, rgba(143, 123, 255, 0.12), transparent 35%),
			var(--background);
		background-size: 42px 42px, 42px 42px, auto, auto;
	}
	.setup-shell {
		display: flex;
		flex-direction: column;
		gap: clamp(1.2rem, 3vh, 2.2rem);
		width: min(100%, 1280px);
		min-height: calc(100dvh - clamp(2rem, 6vw, 5rem));
		margin: 0 auto;
	}
	.setup-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		padding-bottom: 1.2rem;
		border-bottom: 1px solid var(--border-strong);
	}
	.brand-lockup {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.brand-mark {
		width: 4.5rem;
		height: 4.5rem;
		color: var(--signal-ion);
		filter: drop-shadow(0 0 12px rgba(75, 225, 255, 0.2));
	}
	.eyebrow {
		margin: 0 0 0.35rem;
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 0.62rem;
		letter-spacing: 0.14em;
	}
	h1 {
		margin: 0;
		font-size: clamp(2rem, 4.5vw, 4rem);
		font-weight: 700;
		letter-spacing: 0.04em;
		line-height: 0.95;
	}
	h1 span {
		color: var(--signal-ion);
	}
	.subtitle {
		margin: 0.65rem 0 0;
		color: var(--muted-foreground);
		font-size: 0.9rem;
		letter-spacing: 0.08em;
	}
	.header-status {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding-top: 0.4rem;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		white-space: nowrap;
	}
	.header-status strong {
		color: var(--foreground);
		font-weight: 400;
	}
	.status-dot {
		display: inline-block;
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--signal-mint);
		box-shadow: 0 0 8px var(--signal-mint);
	}
	.setup-grid {
		display: grid;
		grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.5fr);
		gap: 1rem;
		flex: 1;
	}
	:global(.setup-panel) {
		border-color: var(--border-strong);
		background: linear-gradient(145deg, rgba(17, 27, 47, 0.96), rgba(6, 10, 19, 0.96));
		box-shadow: 0 16px 40px rgba(0, 0, 0, 0.3), inset 0 1px rgba(233, 238, 251, 0.07);
	}
	:global(.setup-panel h3) {
		font-size: clamp(1rem, 1.7vw, 1.35rem);
		letter-spacing: 0.05em;
	}
	.mission-copy {
		margin: 0;
		color: var(--muted-foreground);
		font-size: 0.85rem;
		line-height: 1.55;
	}
	.mission-stats {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
		margin-top: 1.5rem;
	}
	.mission-stats div {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.65rem 0.4rem;
		border-top: 1px solid var(--border-strong);
		border-bottom: 1px solid var(--border);
	}
	.mission-stats span,
	.seat-copy span,
	.seat-copy small {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 0.52rem;
		letter-spacing: 0.08em;
	}
	.mission-stats strong {
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-weight: 400;
	}
	.mission-note {
		display: flex;
		gap: 0.65rem;
		align-items: center;
		margin-top: 1.5rem;
	}
	.note-line {
		width: 2px;
		height: 2.2rem;
		background: var(--signal-amber);
	}
	.mission-note p {
		margin: 0;
		font-size: 0.75rem;
	}
	.mission-note small {
		color: var(--muted-foreground);
	}
	:global(.fleet-header) {
		display: flex;
		flex-direction: row;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.count-selector {
		display: flex;
		gap: 0.35rem;
	}
	:global(.count-button) {
		min-height: 2.5rem;
		padding: 0.45rem 0.65rem;
		font-family: var(--font-mono);
		font-size: 0.6rem;
	}
	.seat-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.65rem;
	}
	.seat-card {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 6.5rem;
		padding: 0.8rem;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		background: rgba(6, 10, 19, 0.65);
	}
	.seat-card::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 2px;
		background: var(--player-livery);
	}
	.seat-ship {
		width: 3.5rem;
		height: 3.5rem;
		flex: 0 0 auto;
		color: var(--player-livery);
	}
	.seat-copy {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.seat-copy strong {
		font-size: 1rem;
		letter-spacing: 0.04em;
	}
	.seat-signal {
		position: absolute;
		right: 0.65rem;
		top: 0.65rem;
		width: 0.35rem;
		height: 0.35rem;
		background: var(--player-livery);
	}
	.setup-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}
	.setup-footer p {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		margin: 0;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 0.56rem;
		letter-spacing: 0.08em;
	}
	.footer-separator {
		color: var(--border-strong);
	}
	:global(.launch-button) {
		min-width: 14rem;
		min-height: 3.25rem;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		font-size: 0.85rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		box-shadow: 0 0 24px rgba(75, 225, 255, 0.18);
	}
	:global(.launch-button span) {
		font-size: 1.2rem;
	}
	@media (max-width: 800px) {
		.setup-grid {
			grid-template-columns: 1fr;
		}
		.header-status {
			display: none;
		}
	}
	@media (max-width: 600px) {
		.setup-screen {
			padding: 0.85rem;
		}
		.setup-shell {
			min-height: calc(100dvh - 1.7rem);
			gap: 0.65rem;
		}
		.setup-grid {
			gap: 0.65rem;
		}
		.brand-mark {
			width: 3rem;
			height: 3rem;
		}
		.brand-lockup {
			gap: 0.65rem;
		}
		h1 {
			font-size: 2rem;
		}
		.subtitle {
			font-size: 0.72rem;
		}
		:global(.fleet-header) {
			flex-direction: column;
		}
		.count-selector {
			width: 100%;
		}
		:global(.count-button) {
			flex: 1;
			min-height: 2.75rem;
			padding: 0.35rem;
			font-size: 0.54rem;
		}
		.seat-grid {
			grid-template-columns: 1fr;
		}
		.seat-card {
			min-height: 4.5rem;
			padding: 0.65rem;
		}
		.setup-footer {
			align-items: stretch;
			flex-direction: column;
		}
		.setup-footer p {
			font-size: 0.48rem;
		}
		:global(.launch-button) {
			width: 100%;
			min-height: 3.25rem;
		}
	}
</style>
