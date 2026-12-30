<script lang="ts">
	/**
	 * Mission Briefing & Fleet Configuration — the app's first screen (docs/1-overview.md §4).
	 * Darkened bridge console with orbital-grid atmosphere, configurable fleet seat cards
	 * (callsigns, hulls, liveries), the Fast-Pace Modifiers mission-parameters panel, the
	 * Flight Manual trigger, and the Ion Cyan LAUNCH MISSION CTA (docs/4-milestone-twists.md §2).
	 */
	import { FLEET_SEATS } from '$lib/engine/game';
	import type { AiProfileId, SeatController } from '$lib/engine/ai';
	import type { HullId, PlayerCount } from '$lib/engine/types';
	import { game } from '$lib/stores/game.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Switch } from '$lib/components/ui/switch';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import FleetSeat from '$lib/components/setup/FleetSeat.svelte';

	/** A configurable seat: roster identity + M6 controller/profile (mutable for FleetSeat). */
	interface SeatSetup {
		name: string;
		hull: HullId;
		livery: string;
		controller: SeatController;
		profile: AiProfileId;
	}

	let crew = $state<PlayerCount>(2);
	const crewOptions = [2, 3, 4] as const;

	/** Mutable roster seed for the configured seats (FleetSeat mutates these objects). */
	let seats = $state<SeatSetup[]>(
		FLEET_SEATS.map((seat) => ({
			...seat,
			controller: 'human',
			profile: 'conservative',
		})),
	);

	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);

	const modifiers = $derived({ quickStart, turnLimit, hostileTakeover });

	/** Saved-mission readout for the Resume panel (M4 persistence). */
	const saved = $derived(game.savedMatch);
	const savedAge = $derived.by(() => {
		if (!saved) {
			return '';
		}
		const minutes = Math.max(0, Math.round((Date.now() - saved.savedAt) / 60_000));
		if (minutes < 1) {
			return 'JUST NOW';
		}
		if (minutes < 60) {
			return `${minutes} MIN AGO`;
		}
		const hours = Math.round(minutes / 60);
		return hours < 48 ? `${hours} H AGO` : `${Math.round(hours / 24)} D AGO`;
	});
	const savedComplete = $derived(saved?.state.winnerId !== null && saved !== null);

	function launch(): void {
		const roster = seats.slice(0, crew).map((seat) => ({
			...seat,
			name: seat.name.trim() === '' ? seat.name : seat.name.trim().toUpperCase(),
		}));
		const aiSeats = roster.map(({ controller, profile }) => ({ controller, profile }));
		game.start(crew, roster, modifiers, aiSeats);
	}
</script>

<main class="setup" data-testid="setup-screen">
	<div class="setup-frame">
		<header class="brief-head">
			<p class="kicker font-mono">ORBITAL OPERATIONS · CASSINI TELEMETRY</p>
			<h1 class="title">SPACE&nbsp;MONOPOLY</h1>
			<p class="subtitle font-mono">28-SECTOR TACTICAL STAR CHART · MISSION BRIEFING</p>
		</header>

		<p class="briefing">
			Dispatch: flight decks are spinning up for an orbital campaign — every seat flies human
			or AI Pilot. Dock your ships at Earth (Sector 00), run the perimeter ring clockwise,
			and mind the Wormholes at Sectors 07/21 — the Black Hole at Sector 14 does not forgive.
		</p>

		{#if saved}
			<section class="resume" aria-labelledby="resume-heading" data-testid="resume-panel">
				<h2 class="section-title resume-title" id="resume-heading">SAVED MISSION DETECTED</h2>
				<p class="resume-copy font-mono" data-testid="resume-summary">
					{savedComplete ? 'MATCH COMPLETE' : 'IN PROGRESS'} · ROUND
					{String(saved.state.round).padStart(2, '0')} · {saved.state.players.length} COMMANDERS ·
					{savedAge}
				</p>
				<div class="resume-actions">
					<Button
						class="min-h-12 flex-1 font-display font-bold tracking-[0.16em] shadow-[0_0_22px_rgba(75,225,255,0.35)]"
						data-testid="resume-mission"
						onclick={() => game.resume()}
					>
						RESUME MISSION
					</Button>
					<Button
						variant="outline"
						class="min-h-12 flex-1 border-border-strong tracking-[0.14em] text-[color:var(--foreground)] hover:bg-accent hover:text-foreground"
						data-testid="discard-save"
						onclick={() => game.discardSave()}
					>
						START NEW GAME
					</Button>
				</div>
			</section>
		{/if}

		<section class="seats" aria-labelledby="seats-heading">
			<h2 class="section-title" id="seats-heading">FLEET SEATS</h2>
			<div class="seat-grid" style:--seats={crew}>
				{#each seats.slice(0, crew) as seat, i (i)}
					<FleetSeat {seat} index={i} />
				{/each}
			</div>
		</section>

		<section class="crew" aria-labelledby="crew-heading">
			<h2 class="section-title" id="crew-heading">COMMANDERS</h2>
			<div class="crew-options" role="group" aria-label="Number of commanders">
				{#each crewOptions as option (option)}
					<Button
						variant={crew === option ? 'default' : 'outline'}
						aria-pressed={crew === option}
						class="min-h-11 font-display font-semibold tracking-[0.12em] text-[clamp(11px,2vmin,14px)]"
						data-testid={`crew-${option}`}
						onclick={() => {
							crew = option;
						}}
					>
						{option} PLAYERS
					</Button>
				{/each}
			</div>
		</section>

		<section class="parameters" aria-labelledby="parameters-heading">
			<h2 class="section-title" id="parameters-heading">
				MISSION PARAMETERS <span class="param-sub">· FAST-PACE MODIFIERS</span>
			</h2>
			<div class="param-list">
				<label class="param" for="mod-quickstart">
					<span class="param-copy">
						<span class="param-name">QUICK START</span>
						<span class="param-desc font-mono">Deal 2 unclaimed sectors to every commander at launch.</span>
					</span>
					<Switch id="mod-quickstart" bind:checked={quickStart} class="mod-switch" data-testid="modifier-quickstart" />
				</label>
				<label class="param" for="mod-turnlimit">
					<span class="param-copy">
						<span class="param-name">TURN LIMIT</span>
						<span class="param-desc font-mono">Match ends after round 20 — highest net worth wins.</span>
					</span>
					<Switch id="mod-turnlimit" bind:checked={turnLimit} class="mod-switch" data-testid="modifier-turnlimit" />
				</label>
				<label class="param" for="mod-takeover">
					<span class="param-copy">
						<span class="param-name">HOSTILE TAKEOVER</span>
						<span class="param-desc font-mono">Buy a rival's un-upgraded planet out at 2× list price.</span>
					</span>
					<Switch id="mod-takeover" bind:checked={hostileTakeover} class="mod-switch" data-testid="modifier-hostile-takeover" />
				</label>
			</div>
			<div class="param">
				<span class="param-copy">
					<span class="param-name">GRAPHICS MODE</span>
					<span class="param-desc font-mono">
						Enhanced Visuals adds a parallax starfield, stage depth, and warp/accretion
						set-pieces. Reduced motion forces Classic.
					</span>
				</span>
				<GraphicsToggle />
			</div>
		</section>

		<div class="launch-row">
			<Button
				variant="outline"
				class="min-h-11 flex-none border-border-strong px-4 tracking-[0.16em] text-[color:var(--foreground)] hover:bg-accent hover:text-foreground"
				data-testid="setup-help"
				onclick={() => game.toggleHelp()}
			>
				FLIGHT MANUAL
			</Button>
			<Button
				class="min-h-12 flex-1 font-display font-bold tracking-[0.22em] text-[clamp(15px,2.8vmin,20px)] shadow-[0_0_26px_rgba(75,225,255,0.4)] motion-safe:hover:shadow-[0_0_34px_rgba(75,225,255,0.55)]"
				data-testid="launch-mission"
				onclick={launch}
			>
				LAUNCH MISSION
			</Button>
		</div>

		<p class="foot font-mono">
			<span class="foot-phrase">2–4 COMMANDERS · HUMAN OR AI PILOT</span>
			<span class="foot-phrase">EARTH DOCK 00</span>
			<span class="foot-phrase">+200 CR FLYBY GRANT</span>
		</p>
	</div>
</main>

<style>
	@import './setup-screen.css';

	/* The modifier-switch skins target a child-component root, so parent scope
	   can't reach them and Biome rejects :global in plain .css files — these
	   rules stay inline. Everything else lives in setup-screen.css. */
	/* Modifier switch: the OFF track must read as a machined, unlit control —
	   visible border + light thumb — never an invisible dark pill (QA review).
	   Specificity outranks the shadcn data-state utilities (0-2-1 > 0-2-0). */
	:global(button.mod-switch[data-state='unchecked']) {
		border-color: var(--border-strong);
		background-color: color-mix(in srgb, var(--secondary) 60%, var(--background));
	}

	:global(button.mod-switch > span) {
		background: var(--muted-foreground);
	}

	:global(button.mod-switch[data-state='checked']) {
		border-color: color-mix(in srgb, var(--signal-ion) 55%, var(--border-strong));
		background-color: color-mix(in srgb, var(--signal-ion) 20%, var(--background));
	}

	:global(button.mod-switch[data-state='checked'] > span) {
		background: var(--signal-ion);
		box-shadow: 0 0 8px rgba(75, 225, 255, 0.45);
	}

	/* QA-4: the modifier switch hit area grows to the 44x44px touch minimum on
	   coarse pointers / phone widths while the visible pill stays compact — the
	   background clips to the content box (32x16, exactly the thumb travel),
	   so the switch looks unchanged but the button box clears the gate.
	   `button.` prefix outranks the h-5/w-9 utilities regardless of order. */
	@media (pointer: coarse), (max-width: 480px) {
		:global(button.mod-switch) {
			width: 44px;
			height: 44px;
			padding: 12px 4px;
			flex: none;
			background-clip: content-box;
		}

		/* QA-5: breathing room between a wrapped parameter description and its switch. */
		.param {
			gap: 16px;
		}
	}

</style>