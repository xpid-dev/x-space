<script lang="ts">
	import { PLAYER_LIVERIES } from "$lib/components/board/art";
	import FleetToken from "$lib/components/board/FleetToken.svelte";
	import { Button } from "$lib/components/ui/button";
	import { CALLSIGNS, HULL_CLASSES } from "$lib/engine/game";
	import { startGame } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";

	let fleetSize = $state(2);
	const sizes = [2, 3, 4];
	const previewFleet = $derived(HULL_CLASSES.slice(0, fleetSize));

	function liveryFor(index: number): string {
		return PLAYER_LIVERIES[index] ?? "var(--signal-ion)";
	}
</script>

<main class="setup-screen relative flex min-h-dvh flex-col items-center justify-center overflow-hidden p-4 md:p-8">
	<div class="setup-backdrop" aria-hidden="true"></div>

	<div class="setup-panel relative w-full max-w-xl">
		<header class="setup-header">
			<p class="setup-kicker">ORBITAL FLIGHT DECK · MISSION BRIEFING</p>
			<h1 class="setup-title">SPACE&nbsp;MONOPOLY</h1>
			<p class="setup-sub">
				28 sectors · hotseat pass-and-play · Wormholes, Black Hole &amp; the Earth Mission Grant
			</p>
		</header>

		<section class="setup-params" aria-label="Fleet configuration">
			<h2 class="setup-params-title">FLEET SEATS</h2>
			<div class="seat-picker" role="radiogroup" aria-label="Number of pilots">
				{#each sizes as n (n)}
					<button
						type="button"
						role="radio"
						aria-checked={fleetSize === n}
						class="seat-option"
						class:seat-option-active={fleetSize === n}
						onclick={() => (fleetSize = n)}
						data-testid={`seat-${n}`}
					>
						<span class="seat-count">{n}</span>
						<span class="seat-label">PILOTS</span>
					</button>
				{/each}
			</div>

			<ul class="fleet-preview">
				{#each previewFleet as hull, index (hull)}
					<li class="fleet-seat">
						<span class="fleet-seat-token">
							<FleetToken hullClass={hull} livery={liveryFor(index)} label={CALLSIGNS[hull]} />
						</span>
						<span class="fleet-seat-name">{CALLSIGNS[hull]}</span>
						<span class="fleet-seat-role">HUMAN PILOT</span>
					</li>
				{/each}
			</ul>
		</section>

		<Button
			class="launch-cta h-13 w-full text-base font-bold tracking-[0.18em]"
			onclick={() => startGame(fleetSize)}
			data-testid="launch-mission"
		>
			LAUNCH MISSION
		</Button>

		<p class={cn("setup-foot")}>
			Telemetry-only POC · no trading until the Orbital Auctions charter (M7)
		</p>
	</div>
</main>

<style>
	.setup-screen {
		background:
			radial-gradient(90% 60% at 50% -10%, color-mix(in srgb, var(--signal-violet) 12%, transparent), transparent 65%),
			radial-gradient(70% 50% at 85% 110%, color-mix(in srgb, var(--signal-ion) 8%, transparent), transparent 60%),
			var(--background);
	}

	.setup-backdrop {
		position: absolute;
		inset: 0;
		background-image:
			linear-gradient(color-mix(in srgb, var(--signal-ion) 5%, transparent) 1px, transparent 1px),
			linear-gradient(90deg, color-mix(in srgb, var(--signal-ion) 5%, transparent) 1px, transparent 1px);
		background-size: 44px 44px;
		mask-image: radial-gradient(75% 65% at 50% 45%, black 30%, transparent 100%);
	}

	.setup-panel {
		display: flex;
		flex-direction: column;
		gap: 18px;
		padding: 22px 18px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background:
			radial-gradient(130% 80% at 50% -10%, rgba(75, 225, 255, 0.06), transparent 55%),
			color-mix(in srgb, var(--card) 92%, transparent);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 18px 50px rgba(0, 0, 0, 0.6);
		backdrop-filter: blur(2px);
	}

	/* HUD corner brackets */
	.setup-panel::before,
	.setup-panel::after {
		content: "";
		position: absolute;
		width: 18px;
		height: 18px;
		border-color: var(--signal-ion);
		border-style: solid;
		opacity: 0.7;
	}
	.setup-panel::before {
		top: -1px;
		left: -1px;
		border-width: 2px 0 0 2px;
	}
	.setup-panel::after {
		bottom: -1px;
		right: -1px;
		border-width: 0 2px 2px 0;
	}

	.setup-header {
		text-align: center;
	}

	.setup-kicker {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.28em;
		color: var(--signal-ion);
	}

	.setup-title {
		margin-top: 6px;
		font-size: clamp(30px, 7vw, 44px);
		font-weight: 700;
		line-height: 1.05;
		letter-spacing: 0.08em;
		color: var(--foreground);
		text-shadow: 0 0 24px color-mix(in srgb, var(--signal-ion) 30%, transparent);
	}

	.setup-sub {
		margin-top: 8px;
		font-family: var(--font-mono);
		font-size: 10.5px;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		text-wrap: balance;
	}

	.setup-params {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: color-mix(in srgb, var(--surface-elevated) 55%, transparent);
	}

	.setup-params-title {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
	}

	.seat-picker {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}

	.seat-option {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		min-height: 56px;
		justify-content: center;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--secondary);
		color: var(--secondary-foreground);
		cursor: pointer;
		transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease;
	}

	.seat-option:hover {
		border-color: color-mix(in srgb, var(--signal-ion) 45%, transparent);
	}

	.seat-option-active {
		border-color: var(--signal-ion);
		background: color-mix(in srgb, var(--signal-ion) 10%, var(--secondary));
		box-shadow:
			0 0 12px color-mix(in srgb, var(--signal-ion) 30%, transparent),
			inset 0 1px 0 rgba(233, 238, 251, 0.1);
	}

	.seat-count {
		font-family: var(--font-mono);
		font-size: 20px;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		color: var(--foreground);
	}

	.seat-label {
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.2em;
		color: var(--muted-foreground);
	}

	.fleet-preview {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.fleet-seat {
		display: flex;
		flex: 1 1 120px;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: color-mix(in srgb, var(--card) 80%, transparent);
	}

	.fleet-seat-token {
		width: 26px;
		height: 26px;
		flex: none;
	}

	.fleet-seat-name {
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.06em;
		color: var(--foreground);
	}

	.fleet-seat-role {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.launch-cta {
		box-shadow:
			0 0 18px color-mix(in srgb, var(--signal-ion) 35%, transparent),
			inset 0 1px 0 rgba(233, 238, 251, 0.35);
	}

	.setup-foot {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.1em;
		text-align: center;
		color: var(--micro-foreground);
	}
</style>