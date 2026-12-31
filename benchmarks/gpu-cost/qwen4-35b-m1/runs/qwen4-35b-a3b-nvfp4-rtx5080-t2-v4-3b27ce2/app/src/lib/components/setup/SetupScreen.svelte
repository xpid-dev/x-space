<script lang="ts">
	import { gameSession, type PlayerCount } from '$lib/stores/game.svelte';
	import { Button } from '$lib/components/ui/button';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { cn } from '$lib/utils';
	import type { ShipClass } from '$lib/engine/types';

	let playerCount = $state<PlayerCount>(2);

	const SEATS: { ship: ShipClass; name: string; color: string; role: string }[] = [
		{ ship: 'vanguard', name: 'VANGUARD', color: '#4be1ff', role: 'Delta-wing interceptor' },
		{ ship: 'cassini', name: 'CASSINI', color: '#4fe3a5', role: 'Dish-array probe' },
		{ ship: 'helios', name: 'HELIOS', color: '#ffb84d', role: 'Twin-nacelle clipper' },
		{ ship: 'aegis', name: 'AEGIS', color: '#8f7bff', role: 'Hexagonal cruiser' },
	];

	function selectSeat(index: number): void {
		// Crew size floors at 2: seat 0 alone would mean a 1-commander
		// match, which createGame() rejects. VANGUARD always deploys.
		playerCount = Math.max(2, index + 1) as PlayerCount;
	}

	function launch(): void {
		gameSession.start(playerCount);
	}
</script>

<main class="setup" data-setup-screen>
	<div class="reticles" aria-hidden="true">
		<span class="reticle reticle--a"></span>
		<span class="reticle reticle--b"></span>
		<span class="reticle reticle--c"></span>
	</div>

	<div class="briefing">
		<header class="lockup">
			<h1 class="title">SPACE&nbsp;MONOPOLY</h1>
			<p class="subtitle font-mono">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		</header>

		<p class="mission-text">
			Mission briefing: circumnavigate the 28-sector orbital ring. Earth flybays credit
			<span class="grant font-mono">+200 CR</span>, wormholes
			<span class="warp font-mono">7 ↔ 21</span> warp half the board, and the Black Hole at
			<span class="hazard font-mono">14</span> holds ships until doubles break the lock.
			First commander to outfly the fleet owns the sector lanes.
		</p>

		<section class="fleet" aria-label="Fleet configuration">
			<h2 class="fleet-title font-mono">FLEET SEATS — SELECT CREW SIZE</h2>
			<div class="seats" role="radiogroup" aria-label="Number of commanders">
				{#each SEATS as seat, index (seat.ship)}
					{@const selected = index < playerCount}
					{@const isLead = index === playerCount - 1}
					<button
						type="button"
						role="radio"
						aria-checked={selected}
						class={cn('seat', selected && 'seat--active', isLead && 'seat--lead')}
						style:--livery={seat.color}
						onclick={() => selectSeat(index)}
						data-seat={index}
					>
						<ShipToken ship={seat.ship} color={seat.color} size={34} active={isLead} />
						<span class="seat-name font-mono">{seat.name}</span>
						<span class="seat-role">{seat.role}</span>
						<span class="seat-state font-mono">{selected ? (isLead ? 'LEAD' : 'READY') : 'STANDBY'}</span>
					</button>
				{/each}
			</div>
			<p class="seat-count font-mono" aria-live="polite">{String(playerCount)} COMMANDERS DEPLOYED</p>
		</section>

		<div class="launch-row">
			<Button size="lg" class="launch font-mono" onclick={launch} data-action="launch">
				LAUNCH MISSION
			</Button>
		</div>
	</div>
</main>

<style>
	.setup {
		position: relative;
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 24px 16px calc(24px + env(safe-area-inset-bottom));
		overflow: hidden;
		background:
			radial-gradient(85% 60% at 50% 12%, rgb(143 123 255 / 0.07), transparent 60%),
			radial-gradient(60% 45% at 85% 85%, rgb(75 225 255 / 0.05), transparent 55%),
			var(--background);
		animation: deck-enter 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	/* 3D depth-settled screen entrance (DESIGN-BRIEF §5.8). */
	@keyframes deck-enter {
		from {
			opacity: 0;
			transform: perspective(900px) rotateX(8deg) scale(0.985) translateY(10px);
		}
		to {
			opacity: 1;
			transform: perspective(900px) rotateX(0deg) scale(1) translateY(0);
		}
	}

	.reticles {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.reticle {
		position: absolute;
		border-radius: 999px;
		border: 1px solid rgb(42 56 82 / 0.5);
	}

	.reticle--a {
		width: 72vmax;
		height: 72vmax;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		border-style: dashed;
		opacity: 0.5;
	}

	.reticle--b {
		width: 46vmax;
		height: 46vmax;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		opacity: 0.6;
	}

	.reticle--c {
		width: 104vmax;
		height: 104vmax;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		opacity: 0.3;
	}

	.briefing {
		position: relative;
		width: min(760px, 100%);
		display: flex;
		flex-direction: column;
		gap: 22px;
		padding: 28px 24px;
		border-radius: 14px;
		background:
			linear-gradient(180deg, rgb(233 238 251 / 0.045), transparent 16%),
			color-mix(in srgb, var(--card) 94%, black);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgb(233 238 251 / 0.09),
			0 24px 60px rgb(0 0 0 / 0.6);
	}

	/* HUD corner-bracket reticles on the briefing panel. */
	.briefing::before,
	.briefing::after {
		content: '';
		position: absolute;
		width: 18px;
		height: 18px;
		border-color: var(--signal-ion);
		border-style: solid;
		opacity: 0.75;
	}

	.briefing::before {
		top: -1px;
		left: -1px;
		border-width: 2px 0 0 2px;
	}

	.briefing::after {
		bottom: -1px;
		right: -1px;
		border-width: 0 2px 2px 0;
	}

	.lockup {
		text-align: center;
	}

	.title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 7vw, 52px);
		letter-spacing: 0.14em;
		line-height: 1;
		background: linear-gradient(180deg, #ffffff, var(--signal-ion) 55%, #1f7f96);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		text-shadow: 0 0 32px rgb(75 225 255 / 0.25);
	}

	.subtitle {
		margin: 8px 0 0;
		font-size: clamp(9px, 2.4vw, 12px);
		letter-spacing: 0.3em;
		color: var(--muted-foreground);
	}

	.mission-text {
		margin: 0;
		text-align: center;
		font-size: 13px;
		line-height: 1.65;
		color: var(--muted-foreground);
	}

	.mission-text .grant {
		color: var(--signal-mint);
	}

	.mission-text .warp {
		color: var(--signal-violet);
	}

	.mission-text .hazard {
		color: var(--signal-crimson);
	}

	.fleet {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.fleet-title {
		margin: 0;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
		text-align: center;
	}

	.seats {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 10px;
	}

	@media (min-width: 640px) {
		.seats {
			grid-template-columns: repeat(4, 1fr);
		}
	}

	.seat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 14px 8px 10px;
		min-height: 44px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: color-mix(in srgb, var(--surface-elevated) 80%, black);
		cursor: pointer;
		transition:
			border-color 160ms ease,
			background 160ms ease,
			transform 160ms ease,
			opacity 160ms ease;
		opacity: 0.45;
	}

	.seat--active {
		opacity: 1;
		border-color: color-mix(in srgb, var(--livery) 55%, var(--border));
		background:
			linear-gradient(180deg, color-mix(in srgb, var(--livery) 10%, transparent), transparent 60%),
			color-mix(in srgb, var(--surface-elevated) 88%, black);
		box-shadow:
			inset 0 1px 0 rgb(233 238 251 / 0.07),
			0 0 18px color-mix(in srgb, var(--livery) 18%, transparent);
	}

	.seat--lead {
		transform: translateY(-2px);
	}

	.seat:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.seat-name {
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--foreground);
	}

	.seat-role {
		font-size: 9.5px;
		letter-spacing: 0.04em;
		color: var(--micro-foreground);
		text-align: center;
		line-height: 1.3;
	}

	.seat-state {
		font-size: 8.5px;
		font-weight: 700;
		letter-spacing: 0.2em;
		color: color-mix(in srgb, var(--livery) 75%, white);
	}

	.seat-count {
		margin: 0;
		text-align: center;
		font-size: 10px;
		letter-spacing: 0.24em;
		color: var(--signal-ion);
	}

	.launch-row {
		display: flex;
		justify-content: center;
	}

	/* Child Button root: scoped selectors can't reach it. */
	:global(.launch) {
		min-height: 48px;
		min-width: min(320px, 100%);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 15px;
		letter-spacing: 0.22em;
		box-shadow:
			0 0 24px rgb(75 225 255 / 0.3),
			inset 0 1px 0 rgb(255 255 255 / 0.25);
	}

	@media (prefers-reduced-motion: reduce) {
		.setup {
			animation: none;
		}
		.seat {
			transition: none;
		}
	}
</style>