<script lang="ts">
	import { gameStore } from '$lib/stores/game.svelte';
	import { FLEET } from '$lib/engine/game';
	import type { AiProfileId, HullClass, SeatController } from '$lib/engine/types';
	import { Button } from '../ui/button';
	import SeatCard from './SeatCard.svelte';
	import ModifierPanel from './ModifierPanel.svelte';

	/** Mutable mirror of GameModifiers for the toggle controls. */
	type ModifierDraft = {
		quickStart: boolean;
		turnLimit: boolean;
		hostileTakeover: boolean;
	};

	/** Mutable seat draft — structurally a SeatConfig (M6: + seat control). */
	interface SeatDraft {
		name: string;
		hull: HullClass;
		livery: string;
		controller: SeatController;
		aiProfile: AiProfileId | null;
	}

	let crewSize = $state<2 | 3 | 4>(2);

	/** Mutable seat drafts; only the first `crewSize` seats launch. Seats
	 *  default to Human commanders (the pre-M6 behaviour). */
	let seats = $state<SeatDraft[]>(
		FLEET.map((seat) => ({
			name: seat.name,
			hull: seat.hull,
			livery: seat.livery,
			controller: 'human',
			aiProfile: null,
		})),
	);
	let modifiers = $state<ModifierDraft>({
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false,
	});

	const CREW_SIZES = [2, 3, 4] as const;

	function launch(): void {
		gameStore.startGame(crewSize, {
			seats: seats.slice(0, crewSize),
			modifiers,
		});
	}

	function toggleModifier(key: keyof ModifierDraft): void {
		modifiers[key] = !modifiers[key];
	}
</script>

<main class="setup-screen">
	<div class="setup-atmo" aria-hidden="true"></div>

	<div class="setup-panel">
		<header class="setup-header">
			<p class="setup-kicker"><span class="kw">ORBITAL FLIGHT DECK ·</span> <span class="kw">MISSION BRIEFING</span></p>
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-sub">
				A 28-sector orbital ring loops from Earth past two wormholes and the Black Hole —
				hotseat command for 2–4 commanders, human or AI pilots.
			</p>
		</header>

		<section class="fleet-config" aria-label="Fleet configuration">
			<div class="fleet-head">
				<h2 class="section-label">FLEET CONFIGURATION</h2>
				<Button class="manual-btn" variant="outline" onclick={() => gameStore.openHelp()}>
					FLIGHT MANUAL
				</Button>
			</div>

			<div class="crew-row" role="group" aria-label="Crew size">
				<span class="crew-label">CREW SIZE</span>
				{#each CREW_SIZES as count (count)}
					<Button
						class="crew-btn"
						variant={crewSize === count ? 'default' : 'outline'}
						aria-pressed={crewSize === count}
						onclick={() => {
							crewSize = count;
						}}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>

			<div class="seat-grid">
				{#each seats.slice(0, crewSize) as seat, index (index)}
					<SeatCard seatId={index} {seat} />
				{/each}
			</div>
		</section>

		<div class="launch-row">
			<Button class="launch-btn" onclick={launch}>LAUNCH MISSION</Button>
		</div>

		<ModifierPanel {modifiers} onToggle={toggleModifier} />

		<p class="setup-foot">LOCAL HOTSEAT · NO UPLINK REQUIRED · SECTOR RING 00–27</p>
	</div>
</main>

<style>
	.setup-screen {
		position: relative;
		height: 100dvh;
		width: 100%;
		/* Flex + auto-margin child centers without clipping tall panels
		   (align-items:center would strand the top off-screen on phones). */
		display: flex;
		padding: 16px;
		overflow-y: auto;
		overflow-x: hidden;
	}

	/* Darkened bridge console atmosphere: orbital grid + reticle rings. */
	.setup-atmo {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 70% at 50% -10%, rgba(75, 225, 255, 0.07), transparent 60%),
			radial-gradient(70% 60% at 85% 110%, rgba(143, 123, 255, 0.06), transparent 55%),
			linear-gradient(rgba(27, 37, 55, 0.35) 1px, transparent 1px),
			linear-gradient(90deg, rgba(27, 37, 55, 0.35) 1px, transparent 1px);
		background-size:
			100% 100%,
			100% 100%,
			44px 44px,
			44px 44px;
	}

	.setup-atmo::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 78vmin;
		height: 78vmin;
		transform: translate(-50%, -50%);
		border-radius: 50%;
		border: 1px solid rgba(75, 225, 255, 0.1);
		box-shadow:
			0 0 0 34px rgba(75, 225, 255, 0.03),
			0 0 0 35px rgba(75, 225, 255, 0.07);
	}

	.setup-panel {
		position: relative;
		z-index: 1;
		width: min(720px, 100%);
		margin: auto;
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 28px 24px;
		border-radius: 14px;
		background:
			linear-gradient(165deg, rgba(233, 238, 251, 0.05), transparent 30%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 24px 60px rgba(0, 0, 0, 0.6);
	}

	.setup-header {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.setup-kicker {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}

	/* QA-6: wrap only at the “·” separators — phrases stay intact on phones. */
	.kw {
		white-space: nowrap;
	}

	.setup-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 6vw, 44px);
		letter-spacing: 0.1em;
		line-height: 1;
		color: var(--foreground);
		text-shadow: 0 0 24px rgba(75, 225, 255, 0.25);
	}

	.setup-sub {
		font-size: 13px;
		line-height: 1.5;
		color: var(--muted-foreground);
		max-width: 56ch;
	}

	.fleet-config {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.fleet-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
	}

	.section-label {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 8px;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.2em;
		color: var(--muted-foreground);
	}

	:global(.manual-btn) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.14em;
		font-size: 11px;
		color: var(--signal-ion);
		border-color: var(--signal-ion);
	}

	.crew-row {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}

	.crew-label {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		margin-right: 4px;
	}

	:global(.crew-btn) {
		min-height: 44px;
		min-width: 96px;
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.1em;
		font-size: 12px;
	}

	.seat-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 10px;
	}

	.launch-row {
		display: flex;
		justify-content: center;
	}

	/* QA-2: the launch CTA rides directly under the fleet configuration so
	   the default 2-seat briefing keeps it above the phone fold; the
	   optional (default-off) modifiers follow as a scroll-down footnote. */

	:global(.launch-btn) {
		min-height: 52px;
		min-width: min(320px, 100%);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 16px;
		letter-spacing: 0.22em;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		box-shadow:
			0 0 22px rgba(75, 225, 255, 0.4),
			inset 0 1px 0 rgba(255, 255, 255, 0.45);
	}

	:global(.launch-btn:hover) {
		background: var(--primary-hover);
	}

	.setup-foot {
		font-family: var(--font-mono);
		font-size: 9.5px;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
		text-align: center;
	}

	/* QA-2/QA-5 (phones): compress the briefing so the default 2-seat
	   configuration keeps LAUNCH MISSION above the fold, and give CREW
	   SIZE its own label row so the segmented control never wraps mid-
	   row. All touch targets stay ≥ 44px. */
	@media (max-width: 559px) {
		.setup-screen {
			padding: 10px;
		}

		.setup-panel {
			padding: 16px 12px;
			gap: 12px;
		}

		.setup-header {
			gap: 4px;
		}

		.setup-sub {
			font-size: 12px;
			line-height: 1.4;
		}

		.fleet-config {
			gap: 8px;
		}

		.crew-row {
			gap: 6px;
		}

		.crew-label {
			flex: 1 0 100%;
			margin-right: 0;
		}

		:global(.crew-btn) {
			flex: 1 1 0;
			min-width: 0;
			padding-inline: 4px;
			font-size: 11px;
			letter-spacing: 0.06em;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		* {
			transition: none;
			animation: none;
		}
	}
</style>
