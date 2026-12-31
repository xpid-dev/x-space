<script lang="ts">
	import type { PlayerCount } from "$lib/engine/types";
	import { DEFAULT_FLEET } from "$lib/engine/game";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import HullGlyph from "./icons/HullGlyph.svelte";

	const COUNTS: readonly PlayerCount[] = [2, 3, 4];
	let fleetSize = $state<PlayerCount>(2);
	const seats = $derived(DEFAULT_FLEET.slice(0, fleetSize));
</script>

<main class="setup-screen" data-setup-screen>
	<div class="setup-backdrop" aria-hidden="true"></div>

	<div class="setup-content">
		<header class="setup-header">
			<p class="setup-kicker">ORBITAL FLIGHT DECK · TACTICAL STAR CHART</p>
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-subtitle">28 SECTORS · 2–4 COMMANDERS · FAST-PACE HOTSEAT</p>
		</header>

		<section class="setup-briefing" aria-label="Mission briefing">
			<h2 class="setup-section-title">MISSION BRIEFING</h2>
			<p class="setup-brief-copy">
				Commanders launch from <strong>Earth (Sector 00)</strong> and loop the 28-sector ring
				clockwise. Passing or landing on Earth credits a
				<span class="text-signal-mint">+200 CR</span> mission grant. Wormholes at sectors
				<span class="text-signal-violet">07 ↔ 21</span> warp your ship half the ring — the Beta
				warp passes Earth and pays out. Land on the
				<span class="text-signal-crimson">Black Hole (14)</span> and you're caught in the Event
				Horizon: roll doubles, burn 50 CR fuel, or wait for turn-3 auto-ignition.
			</p>
		</section>

		<section class="setup-fleet" aria-label="Fleet configuration">
			<h2 class="setup-section-title">FLEET CONFIGURATION</h2>
			<div class="fleet-count" role="group" aria-label="Select fleet size">
				{#each COUNTS as count (count)}
					<Button
						variant={count === fleetSize ? "default" : "outline"}
						aria-pressed={count === fleetSize}
						class="h-12 w-24 font-mono text-sm tracking-[0.14em]"
						onclick={() => {
							fleetSize = count;
						}}
					>
						{count} SEATS
					</Button>
				{/each}
			</div>
			<ul class="fleet-seats">
				{#each seats as seat (seat.name)}
					<li class="fleet-seat" style="--livery: {seat.livery}">
						<span class="seat-hull">
							<HullGlyph hull={seat.hull} livery={seat.livery} size={30} />
						</span>
						<span class="seat-id">
							<span class="seat-name">{seat.name}</span>
							<span class="seat-class">{seat.hull.toUpperCase()} CLASS</span>
						</span>
						<span class="seat-swatch" aria-hidden="true"></span>
					</li>
				{/each}
			</ul>
		</section>

		<div class="setup-launch">
			<Button
				class="h-14 w-full max-w-[340px] text-base font-bold tracking-[0.22em] shadow-[0_0_24px_rgba(75,225,255,0.4)]"
				onclick={() => gameStore.start(fleetSize)}
			>
				LAUNCH MISSION
			</Button>
		</div>

		<footer class="setup-footer">SECTOR RING v1 · STATIC SPA · HOTSEAT LINK STABLE</footer>
	</div>
</main>

<style>
	.setup-screen {
		position: relative;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: clamp(16px, 4vh, 40px) clamp(14px, 4vw, 32px);
		overflow-x: hidden;
		animation: screen-enter 340ms ease-out;
	}

	@keyframes screen-enter {
		0% {
			opacity: 0;
			/* Depth settle via translateZ only — rotateX + perspective would
			   project the near edge wider than the viewport mid-flight. */
			transform: perspective(900px) translateZ(-60px) scale(0.99);
		}
		100% {
			opacity: 1;
			transform: perspective(900px) translateZ(0) scale(1);
		}
	}

	/* Darkened bridge console: orbital grid + reticle atmosphere. */
	.setup-backdrop {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 60% at 50% -10%, rgba(75, 225, 255, 0.07) 0%, transparent 60%),
			radial-gradient(60% 45% at 85% 110%, rgba(143, 123, 255, 0.06) 0%, transparent 65%),
			repeating-linear-gradient(0deg, transparent 0 47px, rgba(27, 37, 55, 0.5) 47px 48px),
			repeating-linear-gradient(90deg, transparent 0 47px, rgba(27, 37, 55, 0.5) 47px 48px),
			var(--background);
	}

	.setup-content {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: clamp(14px, 2.6vh, 24px);
		width: 100%;
		max-width: 560px;
	}

	.setup-header {
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.setup-kicker {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.3em;
		color: var(--signal-ion);
	}

	.setup-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 7vw, 44px);
		line-height: 1.02;
		letter-spacing: 0.06em;
		color: var(--foreground);
		text-shadow: 0 0 26px rgba(75, 225, 255, 0.25);
	}

	.setup-subtitle {
		margin: 0;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		letter-spacing: 0.22em;
		color: var(--muted-foreground);
	}

	/* Narrow phones: tighten microtype so the kicker/subline stay on one line. */
	@media (max-width: 480px) {
		.setup-kicker {
			font-size: 8.5px;
			letter-spacing: 0.16em;
		}

		.setup-subtitle {
			font-size: 9px;
			letter-spacing: 0.14em;
		}
	}

	.setup-briefing,
	.setup-fleet {
		border: 1px solid var(--border);
		border-radius: 10px;
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.03), transparent 30%),
			var(--card);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			0 8px 26px rgba(0, 0, 0, 0.45);
		padding: 14px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.setup-section-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 11px;
		letter-spacing: 0.24em;
		color: var(--signal-ion);
	}

	.setup-brief-copy {
		margin: 0;
		font-size: 12.5px;
		line-height: 1.55;
		color: var(--muted-foreground);
	}

	.setup-brief-copy strong {
		color: var(--foreground);
		font-weight: 600;
	}

	.fleet-count {
		display: flex;
		gap: 8px;
		justify-content: center;
		flex-wrap: wrap;
	}

	.fleet-seats {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.fleet-seat {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 10px;
		padding: 7px 10px;
		border-radius: 8px;
		border: 1px solid color-mix(in srgb, var(--livery) 30%, var(--border));
		background:
			linear-gradient(90deg, color-mix(in srgb, var(--livery) 7%, transparent), transparent 55%),
			var(--surface-elevated);
		animation: seat-in 260ms ease-out;
	}

	@keyframes seat-in {
		0% {
			opacity: 0;
			transform: translateY(6px);
		}
		100% {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.seat-hull {
		display: inline-flex;
		filter: drop-shadow(0 0 5px color-mix(in srgb, var(--livery) 50%, transparent));
	}

	.seat-id {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.seat-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 13px;
		letter-spacing: 0.08em;
		color: var(--foreground);
	}

	.seat-class {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
	}

	.seat-swatch {
		width: 10px;
		height: 26px;
		border-radius: 3px;
		background: linear-gradient(180deg, var(--livery), color-mix(in srgb, var(--livery) 45%, transparent));
		box-shadow: 0 0 8px color-mix(in srgb, var(--livery) 45%, transparent);
	}

	.setup-launch {
		display: flex;
		justify-content: center;
	}

	.setup-footer {
		text-align: center;
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
	}

	@media (prefers-reduced-motion: reduce) {
		.setup-screen,
		.fleet-seat {
			animation: none;
		}
	}
</style>