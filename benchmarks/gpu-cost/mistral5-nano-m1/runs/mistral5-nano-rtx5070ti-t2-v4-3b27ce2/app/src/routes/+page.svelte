<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { createGame } from '$lib/engine/game';
	import { BOARD_SIZE, STARTING_CREDITS } from '$lib/engine/rules';
	import type { PlayerCount } from '$lib/engine/types';
	import { gameController } from '$lib/stores/game.svelte';
	import { installE2E } from '$lib/testing/e2e';

	const fleetSeats = createGame(4).players;
	let playerCount = $state<PlayerCount>(2);

	$effect(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => gameController.setReducedMotion(media.matches);
		update();
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	});

	$effect(() => {
		if (gameController.screen !== 'board') return;
		return installE2E(gameController);
	});

	$effect(() => () => gameController.destroy());
</script>

{#if gameController.screen === 'setup'}
	<main class="setup-screen">
		<div class="orbital-atmosphere" aria-hidden="true"></div>
		<header class="setup-header">
			<div class="brand-lockup">
				<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
					<circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" stroke-width="2" />
					<ellipse cx="32" cy="32" rx="29" ry="11" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-28 32 32)" />
					<path d="M32 4v9M32 51v9M4 32h9M51 32h9" stroke="currentColor" stroke-width="2" />
				</svg>
				<div>
					<h1>SPACE MONOPOLY</h1>
					<p>ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
				</div>
			</div>
			<span class="system-status"><i></i> FLIGHT SYSTEMS ONLINE</span>
		</header>

		<section class="setup-layout">
			<div class="briefing-column">
				<p class="eyebrow">MISSION BRIEFING / 001</p>
				<h2>Configure your<br /><span>fleet.</span></h2>
				<p class="briefing-copy">Twenty-eight orbital sectors. Two dice. One clockwork race across the star chart. Select your flight complement and launch a local hotseat mission.</p>
				<Card class="mission-parameters">
					<CardHeader><CardTitle>MISSION PARAMETERS</CardTitle></CardHeader>
					<CardContent>
						<div class="parameter-row"><span>FORMAT</span><strong>2–4 PILOTS · HOTSEAT</strong></div>
						<div class="parameter-row"><span>STARTING RESERVE</span><strong>{STARTING_CREDITS.toLocaleString()} CR / SHIP</strong></div>
						<div class="parameter-row"><span>FLIGHT MODEL</span><strong>{BOARD_SIZE} SECTORS · 2D6</strong></div>
					</CardContent>
				</Card>
			</div>

			<Card class="fleet-configuration">
				<CardHeader>
					<div>
						<p class="eyebrow">FLEET CONFIGURATION</p>
						<CardTitle>SELECT FLIGHT COMPLEMENT</CardTitle>
					</div>
					<span class="seat-count">{playerCount} / 4 SEATS</span>
				</CardHeader>
				<CardContent>
					<div class="count-selector" aria-label="Player count">
						{#each [2, 3, 4] as const as count (count)}
							<Button
								variant={playerCount === count ? 'default' : 'outline'}
								aria-pressed={playerCount === count}
								onclick={() => (playerCount = count)}
							>{count} PILOTS</Button>
						{/each}
					</div>
					<div class="seat-grid">
						{#each fleetSeats as seat (seat.id)}
							<div class="fleet-seat-card" class:standby={seat.id >= playerCount} data-seat={seat.id}>
								<div class="seat-art"><ShipToken player={seat} position={0} trackPosition={false} /></div>
								<div class="seat-details">
									<span class="seat-number">SEAT {String(seat.id + 1).padStart(2, '0')}</span>
									<strong>{seat.callsign}</strong>
									<span class="hull-class">{seat.hull.toUpperCase()} · {seat.id >= playerCount ? 'STANDBY' : 'READY'}</span>
								</div>
							</div>
						{/each}
					</div>
					<div class="launch-row">
						<span>LOCAL SIMULATION · NO NETWORK REQUIRED</span>
						<Button class="launch-button" onclick={() => gameController.start(playerCount)}>LAUNCH MISSION</Button>
					</div>
				</CardContent>
			</Card>
		</section>
		<footer class="setup-footer"><span>ORBITAL OPERATIONS DISPATCH</span><span>READY FOR DEPARTURE</span></footer>
	</main>
{:else if gameController.game}
	<main class="game-screen" data-phase={gameController.phase}>
		<header class="game-topbar">
			<div class="brand-lockup compact-brand">
				<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
					<circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" stroke-width="2" />
					<ellipse cx="32" cy="32" rx="29" ry="11" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-28 32 32)" />
				</svg>
				<div><h1>SPACE MONOPOLY</h1><p>TACTICAL STAR CHART · LIVE MISSION</p></div>
			</div>
			<div class="mission-status"><i></i> {gameController.game.players.length} PILOTS · CLOCKWISE VECTOR</div>
		</header>
		<Board
			game={gameController.game}
			players={gameController.visualPlayers}
			positions={gameController.visualPositions}
			phase={gameController.phase}
			fx={gameController.fx}
			earthPulse={gameController.earthPulse}
			flightStep={gameController.flightStep}
		>
			{#snippet hud()}
				<CommandDeck controller={gameController} />
			{/snippet}
		</Board>
	</main>
{/if}

<style>
	.setup-screen,
	.game-screen {
		position: relative;
		min-height: 100dvh;
		overflow-x: hidden;
	}

	.setup-screen {
		display: flex;
		flex-direction: column;
		padding: 24px clamp(18px, 4vw, 64px) 18px;
		background: radial-gradient(ellipse at 75% 15%, rgb(75 225 255 / 7%), transparent 42%), var(--background);
	}

	.orbital-atmosphere {
		position: absolute;
		inset: 0;
		pointer-events: none;
		opacity: .45;
		background-image: linear-gradient(rgb(75 225 255 / 4%) 1px, transparent 1px), linear-gradient(90deg, rgb(75 225 255 / 4%) 1px, transparent 1px);
		background-size: 54px 54px;
		mask-image: linear-gradient(to bottom, black, transparent 85%);
	}

	.setup-header,
	.game-topbar {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 20px;
	}

	.brand-lockup { display: flex; align-items: center; gap: 13px; }
	.brand-mark { width: 52px; height: 52px; flex: 0 0 52px; color: var(--primary); }
	.brand-lockup h1 { margin: 0; font-size: clamp(22px, 2.5vw, 36px); letter-spacing: .08em; line-height: 1; }
	.brand-lockup p { margin: 6px 0 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .14em; }
	.system-status,
	.mission-status { display: flex; align-items: center; gap: 8px; color: var(--signal-mint); font-family: var(--font-mono); font-size: 10px; letter-spacing: .1em; }
	.system-status i,
	.mission-status i { width: 7px; height: 7px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 9px var(--signal-mint); }

	.setup-layout {
		position: relative;
		z-index: 1;
		display: grid;
		grid-template-columns: minmax(250px, .8fr) minmax(480px, 1.35fr);
		gap: clamp(28px, 5vw, 80px);
		align-items: center;
		flex: 1;
		width: 100%;
		max-width: 1400px;
		margin: 0 auto;
		padding: 44px 0 30px;
	}

	.eyebrow { margin: 0 0 12px; color: var(--primary); font-family: var(--font-mono); font-size: 10px; letter-spacing: .16em; }
	.briefing-column h2 { margin: 0; font-size: clamp(40px, 5vw, 76px); font-weight: 600; letter-spacing: -.04em; line-height: .95; }
	.briefing-column h2 span { color: var(--primary); }
	.briefing-copy { max-width: 390px; margin: 24px 0 28px; color: var(--muted-foreground); font-size: 15px; line-height: 1.65; }

	:global(.mission-parameters) { border-color: var(--border-strong); background: rgb(10 16 29 / 85%); }
	:global(.mission-parameters .card-title) { font-size: 13px; letter-spacing: .1em; }
	:global(.mission-parameters .card-content) { display: grid; gap: 10px; }
	.parameter-row { display: grid; gap: 4px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	.parameter-row strong { color: var(--foreground); font-weight: 400; text-align: left; }

	:global(.fleet-configuration) { border-color: var(--border-strong); background: linear-gradient(145deg, rgb(75 225 255 / 5%), transparent 40%), var(--card); box-shadow: 0 25px 70px rgb(0 0 0 / 35%); }
	:global(.fleet-configuration) :global(.card-header) { flex-direction: row; align-items: center; justify-content: space-between; gap: 12px; }
	:global(.fleet-configuration) :global(.card-title) { margin-top: 5px; font-size: 19px; letter-spacing: .05em; }
	.seat-count { color: var(--primary); font-family: var(--font-mono); font-size: 11px; white-space: nowrap; }
	.count-selector { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 18px; }
	.count-selector :global(button) { min-height: 44px; font-family: var(--font-mono); font-size: 11px; letter-spacing: .06em; }
	.seat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
	.fleet-seat-card { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 10px; border: 1px solid var(--border-strong); background: var(--surface-elevated); transition: border-color 180ms, transform 180ms; }
	.fleet-seat-card:not(.standby):hover { border-color: var(--primary); transform: translateY(-2px); }
	.fleet-seat-card.standby { opacity: .38; filter: saturate(.4); }
	.seat-art { width: 48px; height: 48px; flex: 0 0 48px; }
	.seat-details { display: flex; flex-direction: column; min-width: 0; gap: 3px; }
	.seat-number,
	.hull-class { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	.seat-details strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
	.launch-row { display: flex; align-items: center; justify-content: space-between; gap: 15px; margin-top: 22px; }
	.launch-row > span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .08em; }
	.launch-row :global(.launch-button) { min-height: 48px; padding-inline: 24px; background: var(--primary); color: var(--primary-foreground); font-weight: 700; letter-spacing: .08em; }
	.setup-footer { position: relative; z-index: 1; display: flex; justify-content: space-between; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .14em; }

	.game-screen { display: flex; flex-direction: column; height: 100dvh; overflow: hidden; background: radial-gradient(ellipse at center, rgb(75 225 255 / 4%), transparent 60%), var(--background); }
	.game-topbar { flex: 0 0 auto; min-height: 68px; padding: 10px 18px; border-bottom: 1px solid var(--border); background: rgb(6 10 19 / 90%); }
	.compact-brand .brand-mark { width: 42px; height: 42px; flex-basis: 42px; }
	.compact-brand h1 { font-size: 22px; }
	.compact-brand p { font-size: 8px; }
	.game-screen :global(.board-grid) { flex: 1; }

	@media (max-width: 1000px) {
		.setup-layout { grid-template-columns: 1fr; gap: 28px; padding-top: 30px; }
		.briefing-column h2 { font-size: 52px; }
		.briefing-copy { margin: 16px 0; }
	}

	@media (max-width: 760px) {
		.setup-screen { padding: 16px 12px; }
		.setup-header { align-items: flex-start; }
		.brand-mark { width: 40px; height: 40px; flex-basis: 40px; }
		.brand-lockup { gap: 9px; }
		.brand-lockup h1 { font-size: 22px; }
		.brand-lockup p { max-width: 230px; font-size: 7px; line-height: 1.4; }
		.system-status { display: none; }
		.setup-layout { display: block; padding: 20px 0 16px; }
		.briefing-column h2 { font-size: 38px; }
		.briefing-copy { margin: 12px 0; font-size: 12px; line-height: 1.4; }
		:global(.mission-parameters) { display: none; }
		:global(.fleet-configuration) :global(.card-header) { align-items: flex-start; }
		:global(.fleet-configuration) :global(.card-title) { font-size: 16px; }
		.seat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
		.fleet-seat-card { gap: 6px; padding: 7px; }
		.seat-art { width: 38px; height: 38px; flex-basis: 38px; }
		.seat-details strong { font-size: 11px; }
		.hull-class { font-size: 7px; }
		.launch-row { align-items: stretch; flex-direction: column; margin-top: 14px; }
		.launch-row > span { display: none; }
		.launch-row :global(.launch-button) { width: 100%; min-height: 44px; }
		.setup-footer { font-size: 7px; }
		.game-screen { height: 100dvh; min-height: 100dvh; overflow: hidden; }
		.game-topbar { min-height: 56px; padding: 8px 10px; }
		.compact-brand h1 { font-size: 18px; }
		.compact-brand p { display: none; }
		.mission-status { font-size: 8px; letter-spacing: .04em; }
	}
</style>
