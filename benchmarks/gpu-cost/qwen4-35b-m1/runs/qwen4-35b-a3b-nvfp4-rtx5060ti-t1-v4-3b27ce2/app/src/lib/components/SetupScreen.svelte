<script lang="ts">
	import { callsignFor } from '$lib/engine/game';
	import type { PlayerCount, ShipHull } from '$lib/engine/types';
	import { Button } from '$lib/components/ui/button';
	import { game } from '$lib/stores/game.svelte';
	import { liveryOf } from './board/fleet';
	import ShipToken from './board/ShipToken.svelte';

	let crew = $state<PlayerCount>(2);

	const HULLS: readonly ShipHull[] = ['vanguard', 'cassini', 'helios', 'aegis'];
	const OPTIONS: readonly PlayerCount[] = [2, 3, 4];
	const seats = $derived(HULLS.slice(0, crew));
</script>

<main class="setup-screen">
	<div class="atmosphere" aria-hidden="true">
		<div class="atmosphere-grid"></div>
		<div class="atmosphere-glow"></div>
	</div>

	<div class="setup-panel">
		<header class="setup-header">
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-subtitle">ORBITAL FLIGHT DECK · CASSINI TELEMETRY · 28-SECTOR TACTICAL RING</p>
		</header>

		<section class="mission-panel" aria-label="Mission briefing and fleet configuration">
			<h2 class="panel-title">MISSION BRIEFING — FLEET CONFIGURATION</h2>
			<p class="panel-brief">
				Commanders share this console hotseat. Roll the ion dice, fly the sector ring sector by
				sector, ride the wormholes, and survive the Black Hole's event horizon. First to break
				the economy wins the orbit — but tonight, we just fly.
			</p>

			<div class="crew-select" role="group" aria-label="Fleet size">
				{#each OPTIONS as option (option)}
					<Button
						variant="outline"
						class="crew-card"
						aria-pressed={crew === option}
						onclick={() => {
							crew = option;
						}}
					>
						<span class="crew-count">{option}</span>
						<span class="crew-label">PLAYERS</span>
					</Button>
				{/each}
			</div>

			<ul class="fleet-roster" aria-label="Fleet roster">
				{#each seats as hull, seat (hull)}
					<li class="roster-row">
						<span class="roster-ship"><ShipToken {hull} /></span>
						<span class="roster-name">{callsignFor(hull, seat)}</span>
						<span class="roster-swatch" style="--swatch: {liveryOf(hull).color};"></span>
						<span class="roster-seat">SEAT {seat + 1}</span>
					</li>
				{/each}
			</ul>
		</section>

		<Button class="launch-cta" size="lg" onclick={() => game.start(crew)}>LAUNCH MISSION</Button>

		<footer class="setup-foot">HOTSEAT COMMAND · 2–4 COMMANDERS · STATIC SPA · NO UPLINK REQUIRED</footer>
	</div>
</main>

<style>
	.setup-screen {
		position: relative;
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
		overflow: hidden;
	}

	@media (prefers-reduced-motion: no-preference) {
		.setup-screen {
			animation: xs-screen-enter 340ms cubic-bezier(0.2, 0.7, 0.3, 1);
		}
	}

	.atmosphere {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.atmosphere-grid {
		position: absolute;
		inset: 0;
		background-image:
			linear-gradient(rgba(75, 225, 255, 0.05) 1px, transparent 1px),
			linear-gradient(90deg, rgba(75, 225, 255, 0.05) 1px, transparent 1px);
		background-size: 44px 44px;
		mask-image: radial-gradient(75% 65% at 50% 42%, black 30%, transparent 100%);
	}

	.atmosphere-glow {
		position: absolute;
		inset: 0;
		background:
			radial-gradient(52% 40% at 50% 30%, rgba(75, 225, 255, 0.09), transparent 70%),
			radial-gradient(40% 34% at 82% 84%, rgba(143, 123, 255, 0.08), transparent 70%);
	}

	.setup-panel {
		position: relative;
		width: min(560px, 100%);
		display: flex;
		flex-direction: column;
		gap: 18px;
		padding: 28px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-lg);
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.05), transparent 18%),
			color-mix(in srgb, var(--card) 94%, transparent);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 18px 50px rgba(0, 0, 0, 0.6);
	}

	.setup-header {
		text-align: center;
	}

	.setup-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(26px, 6vw, 40px);
		letter-spacing: 0.14em;
		line-height: 1.05;
		color: var(--foreground);
		text-shadow: 0 0 24px rgba(75, 225, 255, 0.25);
	}

	.setup-subtitle {
		margin-top: 8px;
		font-family: var(--font-mono);
		font-size: clamp(8px, 2.2vw, 10px);
		letter-spacing: 0.16em;
		color: var(--signal-ion);
	}

	.mission-panel {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--surface-elevated) 62%, transparent);
	}

	.panel-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 12px;
		letter-spacing: 0.18em;
		color: var(--foreground);
	}

	.panel-brief {
		font-size: 12px;
		line-height: 1.55;
		color: var(--muted-foreground);
	}

	.crew-select {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}

	:global(.crew-card) {
		min-height: 64px;
		flex-direction: column;
		gap: 2px;
		border-color: var(--border-strong);
		background: color-mix(in srgb, var(--surface-elevated) 70%, transparent);
	}

	:global(.crew-card[aria-pressed='true']) {
		border-color: var(--signal-ion);
		box-shadow: 0 0 14px rgba(75, 225, 255, 0.25);
		background: color-mix(in srgb, var(--signal-ion) 10%, var(--surface-elevated));
	}

	.crew-count {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		font-size: 20px;
		line-height: 1;
		color: var(--foreground);
	}

	.crew-label {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.fleet-roster {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.roster-row {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: rgba(6, 10, 19, 0.35);
	}

	.roster-ship {
		width: 22px;
		height: 22px;
		flex: none;
		display: block;
	}

	.roster-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.08em;
		color: var(--foreground);
	}

	.roster-swatch {
		width: 12px;
		height: 12px;
		border-radius: 3px;
		background: var(--swatch);
		box-shadow: 0 0 6px var(--swatch);
		margin-left: auto;
	}

	.roster-seat {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.12em;
		color: var(--micro-foreground);
	}

	:global(.launch-cta) {
		min-height: 52px;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 15px;
		letter-spacing: 0.22em;
		box-shadow: 0 0 26px rgba(75, 225, 255, 0.35);
	}

	.setup-foot {
		text-align: center;
		font-family: var(--font-mono);
		font-size: 8.5px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
</style>
