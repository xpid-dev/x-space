<script lang="ts">
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { FLEET_ROSTER } from "$lib/engine/game";
	import { gameStore } from "$lib/stores/game.svelte";

	let playerCount = $state<"2" | "3" | "4">("2");

	const SIZES = ["2", "3", "4"] as const;

	function launch(): void {
		gameStore.start(Number(playerCount) as 2 | 3 | 4);
	}
</script>

<!-- Mission Briefing & Fleet Configuration — the mandatory first screen. -->
<main class="setup-screen">
	<div class="setup-atmosphere" aria-hidden="true"></div>
	<div class="setup-inner">
		<header class="setup-header">
			<p class="micro-label">ORBITAL OPERATIONS · CASSINI TELEMETRY LINK ONLINE</p>
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-subtitle">28-SECTOR TACTICAL CHART · MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
		</header>

		<Card class="hud-corners setup-card">
			<CardHeader>
				<CardTitle class="setup-card-title">MISSION BRIEFING</CardTitle>
				<CardDescription class="setup-card-desc">
					Fleet command: loop the 28-sector ring clockwise from Earth. Wormholes 07 ↔ 21 fold half
					the chart; the Black Hole at 14 holds ships in the Event Horizon — roll doubles or burn
					50 CR thruster fuel to break free. Earth flybys credit +200 CR.
				</CardDescription>
			</CardHeader>
			<CardContent class="setup-content">
				<fieldset class="fleet-size">
					<legend class="micro-label fleet-size-legend">FLEET SIZE</legend>
					<div class="size-options" role="radiogroup" aria-label="Number of players">
						{#each SIZES as size (size)}
							<label class="size-option" data-size={size}>
								<input type="radio" name="fleet-size" value={size} bind:group={playerCount} />
								<span class="size-option-label">{size} PLAYERS</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<div class="seat-grid" aria-label="Fleet seats">
					{#each FLEET_ROSTER as seat, index (seat.callsign)}
						{@const seated = index < Number(playerCount)}
						<div
							class="seat-card"
							class:seat-active={seated}
							style:--livery={seat.livery}
							data-seat={index + 1}
						>
							<span class="seat-hull" aria-hidden="true"><ShipToken hull={seat.hull} /></span>
							<span class="seat-meta">
								<span class="seat-callsign">{seat.callsign}</span>
								<span class="seat-hullclass">{seat.hull.toUpperCase()} CLASS</span>
							</span>
							<span class="seat-state" data-seat-state={seated ? "ready" : "standby"}>
								{seated ? "READY" : "STANDBY"}
							</span>
						</div>
					{/each}
				</div>
			</CardContent>
			<CardFooter class="setup-footer">
				<Button class="launch-cta" onclick={launch}>LAUNCH MISSION</Button>
			</CardFooter>
		</Card>

		<p class="setup-foot micro-label">HOTSEAT COMMAND · NO SERVER UPLINK · STATIC CHART BUILD</p>
	</div>
</main>

<style>
	.setup-screen {
		position: relative;
		min-height: 100dvh;
		width: 100%;
		overflow-x: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: clamp(12px, 3vmin, 32px);
	}

	.setup-atmosphere {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 70% at 50% 8%, rgba(75, 225, 255, 0.07) 0%, transparent 60%),
			radial-gradient(70% 55% at 82% 92%, rgba(143, 123, 255, 0.08) 0%, transparent 62%),
			repeating-linear-gradient(0deg, rgba(27, 37, 55, 0.32) 0 1px, transparent 1px 56px),
			repeating-linear-gradient(90deg, rgba(27, 37, 55, 0.32) 0 1px, transparent 1px 56px),
			var(--background);
	}

	.setup-inner {
		position: relative;
		width: 100%;
		max-width: 860px;
		display: flex;
		flex-direction: column;
		gap: clamp(12px, 2.4vmin, 22px);
		animation: screen-enter 340ms cubic-bezier(0.3, 0.6, 0.3, 1);
	}

	/* Reduced motion: same scoped selector wins on order (see app.css note). */
	@media (prefers-reduced-motion: reduce) {
		.setup-inner {
			animation: none;
		}
	}

	.setup-header {
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.setup-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 7vmin, 56px);
		letter-spacing: 0.12em;
		line-height: 1;
		color: var(--foreground);
		text-shadow: 0 0 26px rgba(75, 225, 255, 0.28);
	}

	.setup-subtitle {
		font-family: var(--font-mono);
		font-size: clamp(9px, 1.6vmin, 12px);
		letter-spacing: 0.18em;
		color: var(--muted-foreground);
	}

	.fleet-size {
		border: none;
		margin: 0;
		padding: 0;
	}

	.fleet-size-legend {
		margin-bottom: 8px;
	}

	.size-options {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}

	.size-option {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--muted);
		cursor: pointer;
		transition: border-color 120ms, background 120ms, box-shadow 120ms;
	}

	.size-option input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.size-option-label {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: clamp(11px, 1.7vmin, 14px);
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.size-option:has(:checked) {
		border-color: color-mix(in srgb, var(--signal-ion) 65%, var(--border-strong));
		background: color-mix(in srgb, var(--signal-ion) 10%, var(--surface-elevated));
		box-shadow: 0 0 14px rgba(75, 225, 255, 0.22);
	}

	.size-option:has(:checked) .size-option-label {
		color: var(--signal-ion);
	}

	.size-option:has(:focus-visible) {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.seat-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
	}

	@media (min-width: 900px) {
		.seat-grid {
			grid-template-columns: repeat(4, 1fr);
		}
	}

	.seat-card {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		padding: 6px 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: color-mix(in srgb, var(--background) 45%, var(--muted));
		transition: border-color 160ms, background 160ms;
	}

	/* Standby seats are de-emphasized via hull dimming and label color only —
	   never whole-card opacity, which would drop text below AA contrast. */
	.seat-card:not(.seat-active) .seat-hull {
		opacity: 0.5;
		filter: saturate(0.35);
	}

	.seat-active {
		border-color: color-mix(in srgb, var(--livery) 55%, var(--border-strong));
		background: color-mix(in srgb, var(--livery) 8%, var(--surface-elevated));
	}

	.seat-hull {
		width: clamp(20px, 2.8vmin, 24px);
		height: clamp(20px, 2.8vmin, 24px);
		flex: none;
		color: var(--livery);
	}

	.seat-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.2;
	}

	.seat-callsign {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(10px, 1.5vmin, 13px);
		letter-spacing: 0.08em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.seat-hullclass {
		font-family: var(--font-mono);
		font-size: clamp(7.5px, 1.1vmin, 9.5px);
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.seat-state {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: clamp(7.5px, 1.1vmin, 9.5px);
		letter-spacing: 0.14em;
		color: var(--signal-mint);
	}

	.seat-state[data-seat-state="standby"] {
		color: var(--muted-foreground);
	}

	.setup-foot {
		text-align: center;
	}
</style>