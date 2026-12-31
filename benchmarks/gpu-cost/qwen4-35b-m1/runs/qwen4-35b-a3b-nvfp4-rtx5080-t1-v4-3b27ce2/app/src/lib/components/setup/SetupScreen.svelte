<script lang="ts">
	/**
	 * Mission Briefing & Fleet Configuration — the app's first screen.
	 * Choose 2–4 fleet seats (hull class + callsign + livery preview) and
	 * LAUNCH MISSION. Milestone 3 extends this with custom names and speed
	 * modifiers. There is no path straight to the board.
	 */
	import type { PlayerCount } from '$lib/engine/types';
	import { DEFAULT_FLEET } from '$lib/engine/board';
	import { HULLS } from '$lib/view/fleet';

	import { Button } from '$lib/components/ui/button';
	import ShipToken from '../board/ShipToken.svelte';
	import CornerTicks from '../hud/CornerTicks.svelte';

	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();

	let seats = $state<2 | 3 | 4>(2);

	const seatOptions: readonly { count: 2 | 3 | 4; label: string }[] = [
		{ count: 2, label: '2' },
		{ count: 3, label: '3' },
		{ count: 4, label: '4' },
	];

	// Roster card i selects i+1 commanders, clamped to the valid fleet size:
	// card 1 collapses onto the 2-seat minimum, so `seats` can never leave the
	// 2–4 range that LAUNCH MISSION sends to the engine (REV-1/QA-2 — the old
	// unchecked `(index + 1) as 2 | 3 | 4` cast made a 1-seat launch reachable,
	// throwing RangeError in createGame and leaving the CTA looking dead).
	function selectSeat(index: number): void {
		const requested = index + 1;
		if (requested <= 2) {
			seats = 2;
		} else if (requested === 3) {
			seats = 3;
		} else {
			seats = 4;
		}
	}
</script>

<main class="setup-screen">
	<div class="setup-atmosphere" aria-hidden="true"></div>

	<section class="setup-panel">
		<CornerTicks />

		<header class="setup-header">
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-subtitle">ORBITAL FLIGHT DECK // CASSINI TELEMETRY</p>
		</header>

		<p class="setup-briefing">
			Mission briefing: 28 sectors ring the Sol perimeter. Fly clockwise from
			<em>Earth</em>, bank the +200 CR Mission Grant on every Earth pass, ride the
			Wormhole Alpha ⇄ Beta vector, and pray the Event Horizon doesn't hold your
			ship. Select your fleet, commander.
		</p>

		<div class="setup-seats-label">
			<span>FLEET SEATS</span>
			<span class="setup-seats-hint">SELECT 2 – 4 COMMANDERS</span>
		</div>

		<div class="setup-seats" role="group" aria-label="Fleet seats">
			{#each HULLS as hull, index (hull.id)}
				{@const fleet = DEFAULT_FLEET[index]}
				<button
					type="button"
					aria-pressed={index < seats}
					class="seat-card"
					class:seat-active={index < seats}
					class:seat-dimmed={index >= seats}
					style:--livery={fleet?.livery ?? 'var(--signal-ion)'}
					onclick={() => selectSeat(index)}
					data-testid={`seat-${index + 1}`}
				>
					<span class="seat-hull"><ShipToken hull={hull.id} livery={fleet?.livery ?? '#4be1ff'} /></span>
					<span class="seat-callsign">{fleet?.name ?? `SEAT ${index + 1}`}</span>
					<span class="seat-class">{hull.label}</span>
					<span class="seat-blurb">{hull.blurb}</span>
					<span class="seat-livery" aria-hidden="true"></span>
				</button>
			{/each}
		</div>

		<div class="setup-count-row" role="group" aria-label="Seat count shortcuts">
			{#each seatOptions as option (option.count)}
				<Button
					type="button"
					variant={seats === option.count ? 'default' : 'outline'}
					size="sm"
					class="count-chip"
					aria-pressed={seats === option.count}
					onclick={() => {
						seats = option.count;
					}}
				>
					{option.label} SEATS
				</Button>
			{/each}
		</div>

		<Button type="button" size="lg" class="launch-cta" onclick={() => onLaunch(seats)} data-testid="launch-mission">
			LAUNCH MISSION
		</Button>

		<p class="setup-footnote">
			Hotseat protocol — pass the console between turns. Flight manual and custom
			livery arrive in later mission builds.
		</p>
	</section>
</main>

<style>
	.setup-screen {
		position: relative;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px 14px;
		overflow-x: hidden;
	}

	.setup-atmosphere {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 60% at 50% -10%, rgba(143, 123, 255, 0.12), transparent 60%),
			radial-gradient(70% 50% at 85% 110%, rgba(75, 225, 255, 0.08), transparent 55%),
			radial-gradient(50% 40% at 12% 90%, rgba(79, 227, 165, 0.05), transparent 60%);
	}

	.setup-panel {
		position: relative;
		width: 100%;
		max-width: 760px;
		display: flex;
		flex-direction: column;
		gap: 18px;
		padding: 30px 26px 26px;
		border-radius: 14px;
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.05), rgba(233, 238, 251, 0) 22%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.09),
			0 24px 70px rgba(0, 0, 0, 0.6);
	}

	.setup-header {
		text-align: center;
	}

	.setup-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 6vw, 46px);
		letter-spacing: 0.16em;
		line-height: 1;
		color: var(--foreground);
		text-shadow: 0 0 24px rgba(75, 225, 255, 0.25);
	}

	.setup-subtitle {
		margin-top: 8px;
		font-family: var(--font-mono);
		font-size: 10.5px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}

	.setup-briefing {
		font-size: 13px;
		line-height: 1.55;
		color: var(--muted-foreground);
		text-align: center;
		max-width: 60ch;
		margin: 0 auto;
	}

	.setup-briefing em {
		color: var(--signal-mint);
		font-style: normal;
		font-weight: 600;
	}

	.setup-seats-label {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.14em;
		color: var(--foreground);
		border-bottom: 1px solid var(--border);
		padding-bottom: 6px;
	}

	.setup-seats-hint {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.setup-seats {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 10px;
	}

	@media (max-width: 640px) {
		.setup-seats {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.seat-card {
			transition: none;
		}
		.seat-card:hover {
			transform: none;
		}
	}

	.seat-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 14px 8px 10px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: color-mix(in srgb, var(--surface-elevated) 70%, transparent);
		cursor: pointer;
		transition:
			border-color 160ms ease,
			box-shadow 160ms ease,
			opacity 160ms ease,
			transform 160ms ease;
		min-height: 44px;
	}

	.seat-card:hover {
		transform: translateY(-1px);
	}

	.seat-active {
		border-color: color-mix(in srgb, var(--livery) 70%, transparent);
		box-shadow:
			0 0 14px color-mix(in srgb, var(--livery) 30%, transparent),
			inset 0 0 12px color-mix(in srgb, var(--livery) 10%, transparent);
	}

	.seat-dimmed {
		opacity: 0.38;
	}

	.seat-hull {
		width: 42px;
		height: 42px;
		filter: drop-shadow(0 0 8px color-mix(in srgb, var(--livery) 50%, transparent));
	}

	.seat-callsign {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 12px;
		letter-spacing: 0.1em;
		color: var(--foreground);
	}

	.seat-class {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.seat-blurb {
		font-size: 9.5px;
		color: var(--micro-foreground);
		text-align: center;
		line-height: 1.3;
	}

	.seat-livery {
		width: 60%;
		height: 3px;
		border-radius: 2px;
		background: var(--livery);
		margin-top: 4px;
		box-shadow: 0 0 6px color-mix(in srgb, var(--livery) 60%, transparent);
	}

	.setup-count-row {
		display: flex;
		gap: 8px;
		justify-content: center;
	}

	.setup-count-row :global(.count-chip) {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.12em;
		min-width: 84px;
		min-height: 44px;
	}

	.setup-panel :global(.launch-cta) {
		align-self: center;
		min-width: 260px;
		min-height: 48px;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 15px;
		letter-spacing: 0.2em;
		box-shadow:
			0 0 22px rgba(75, 225, 255, 0.4),
			inset 0 1px 0 rgba(233, 238, 251, 0.4);
	}

	.setup-footnote {
		font-family: var(--font-mono);
		font-size: 9.5px;
		letter-spacing: 0.06em;
		color: var(--micro-foreground);
		text-align: center;
	}
</style>