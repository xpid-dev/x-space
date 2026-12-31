<script lang="ts">
	import { startGame, gameStore } from '../../stores/game.svelte';
	import { FLEET } from '../board/fleet';
	import { Button } from '../ui/button';
	import { Card } from '../ui/card';
	import ShipSvg from '../board/ShipSvg.svelte';

	const playerCount = $derived(gameStore.playerCount);

	function selectSeat(seatId: number): void {
		gameStore.playerCount = Math.min(4, Math.max(2, seatId + 1)) as 2 | 3 | 4;
	}
</script>

<main class="setup-screen starfield-void">
	<div class="setup-frame">
		<header class="title-block">
			<p class="subtitle micro">ORBITAL FLIGHT DECK // CASSINI TELEMETRY LINK ACTIVE</p>
			<h1 class="title">SPACE MONOPOLY</h1>
			<p class="tagline">28 sectors. One orbit. Fastest fleet takes the solar system.</p>
		</header>

		<Card class="p-4">
			<h2 class="panel-title">MISSION BRIEFING</h2>
			<ul class="briefing-list">
				<li>
					<span class="brief-dot" style="background: var(--corner-earth);"></span>
					<strong>Earth (00)</strong> — Mission Grant +200 CR on pass or landing.
				</li>
				<li>
					<span class="brief-dot" style="background: var(--corner-wormhole);"></span>
					<strong>Wormholes (07 ↔ 21)</strong> — landing warps you half the ring forward.
				</li>
				<li>
					<span class="brief-dot" style="background: var(--corner-blackhole);"></span>
					<strong>Black Hole (14)</strong> — Event Horizon lock. Roll doubles or burn 50 CR fuel.
				</li>
			</ul>
		</Card>

		<Card class="p-4">
			<h2 class="panel-title">FLEET CONFIGURATION</h2>
			<p class="panel-hint micro">Select a seat to set fleet size (2–4 commanders, hotseat).</p>
			<div class="seat-grid">
				{#each FLEET as slot (slot.id)}
					{@const selected = slot.id + 1 === playerCount}
					{@const open = slot.id < playerCount}
					<button
						type="button"
						class="seat"
						class:selected
						class:closed={!open}
						aria-pressed={selected}
						aria-label="Seat {slot.id + 1}: {slot.callsign}, {open ? (selected ? 'LAUNCH SEAT' : 'READY') : 'STANDBY'}"
						data-testid="seat-{slot.id}"
						onclick={() => selectSeat(slot.id)}
					>
						<span class="seat-hull" style="color: {slot.color};">
							<ShipSvg hull={slot.hull} color={slot.color} />
						</span>
						<span class="seat-callsign">{slot.callsign}</span>
						<span class="seat-status micro">{open ? (selected ? 'LAUNCH SEAT' : 'READY') : 'STANDBY'}</span>
						<span class="seat-livery" style="background: {slot.color};"></span>
					</button>
				{/each}
			</div>
		</Card>

		<div class="launch-row">
			<Button
				size="lg"
				class="h-[52px] w-full max-w-[380px] text-base font-bold tracking-[0.24em] shadow-[0_0_22px_rgba(75,225,255,0.35),inset_0_1px_0_rgba(233,238,251,0.35)]"
				data-testid="launch-mission"
				onclick={() => startGame(playerCount)}
			>
				LAUNCH MISSION
			</Button>
			<p class="launch-hint micro">{playerCount} COMMANDERS · HOTSEAT · 1500 CR STARTING RESERVE</p>
		</div>
	</div>
</main>

<style>
	.setup-screen {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px 14px;
		overflow-x: hidden;
	}

	.setup-frame {
		width: 100%;
		max-width: 680px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.title-block {
		text-align: center;
	}

	.micro {
		font-family: var(--font-mono);
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}

	.subtitle {
		font-size: 10px;
		color: var(--signal-ion);
		margin-bottom: 8px;
	}

	.title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(34px, 7vw, 56px);
		line-height: 1;
		letter-spacing: 0.08em;
		color: var(--foreground);
		text-shadow: 0 0 28px rgba(75, 225, 255, 0.25);
	}

	.tagline {
		margin-top: 8px;
		font-size: 13px;
		color: var(--muted-foreground);
		letter-spacing: 0.04em;
	}

	.panel-title {
		font-family: var(--font-display);
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
		margin-bottom: 8px;
	}

	.panel-hint {
		font-size: 10px;
		color: var(--micro-foreground);
		margin-bottom: 10px;
	}

	.briefing-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 12.5px;
		color: var(--muted-foreground);
		letter-spacing: 0.02em;
	}

	.briefing-list strong {
		color: var(--foreground);
		font-weight: 600;
	}

	.brief-dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 2px;
		margin-right: 8px;
		transform: rotate(45deg);
	}

	.seat-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
	}

	@media (min-width: 560px) {
		.seat-grid {
			grid-template-columns: repeat(4, 1fr);
		}
	}

	.seat {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 10px 6px 12px;
		min-height: 96px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.5);
		cursor: pointer;
		transition:
			border-color 140ms ease,
			box-shadow 140ms ease,
			transform 140ms ease;
	}

	.seat:hover {
		border-color: var(--border-strong);
		transform: translateY(-1px);
	}

	.seat.selected {
		border-color: var(--signal-ion);
		box-shadow:
			0 0 14px rgba(75, 225, 255, 0.28),
			inset 0 0 12px rgba(75, 225, 255, 0.07);
	}

	.seat.closed {
		/* Keep text at full contrast; communicate standby via the dimmed shell only. */
		background: rgba(4, 7, 14, 0.62);
		border-color: rgba(35, 53, 77, 0.72);
	}

	.seat.closed .seat-livery {
		opacity: 0.35;
	}

	.seat-hull {
		width: 34px;
		height: 34px;
	}

	.seat-callsign {
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.12em;
		color: var(--foreground);
	}

	.seat-status {
		font-size: 8.5px;
		color: var(--micro-foreground);
	}

	.seat-livery {
		position: absolute;
		bottom: 4px;
		left: 22%;
		right: 22%;
		height: 3px;
		border-radius: 2px;
		opacity: 0.9;
	}

	.launch-row {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
	}

	.launch-hint {
		font-size: 9.5px;
		color: var(--micro-foreground);
		text-align: center;
	}
</style>