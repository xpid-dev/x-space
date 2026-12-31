<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { LIVERY_VARS } from '$lib/components/board/palette';
	import { Button } from '$lib/components/ui/button';
	import { HULL_CALLSIGNS } from '$lib/engine/game';
	import type { HullId } from '$lib/engine/types';
	import { beginMatch } from '$lib/stores/game.svelte';

	const SEAT_OPTIONS: readonly (2 | 3 | 4)[] = [2, 3, 4];
	const ALL_SEATS: readonly HullId[] = [0, 1, 2, 3];

	let selected = $state<2 | 3 | 4>(2);
	const roster = $derived(ALL_SEATS.slice(0, selected));

	function launch(): void {
		beginMatch(selected);
	}
</script>

<main class="setup-screen" data-testid="setup-screen">
	<div class="bridge-backdrop" aria-hidden="true"></div>

	<div class="setup-frame hud-brackets">
		<header class="setup-header">
			<p class="micro setup-kicker">ORBITAL FLIGHT DECK · CASSINI TELEMETRY LINK ACTIVE</p>
			<h1 class="setup-title">SPACE MONOPOLY</h1>
			<p class="setup-sub">Mission Briefing &amp; Fleet Configuration</p>
		</header>

		<section class="fleet-config" aria-label="Fleet configuration">
			<h2 class="micro section-label">SELECT FLEET SIZE</h2>
			<div class="seat-options" role="radiogroup" aria-label="Number of players">
				{#each SEAT_OPTIONS as count (count)}
					<button
						type="button"
						role="radio"
						aria-checked={selected === count}
						class="seat-card"
						class:seat-selected={selected === count}
						onclick={() => {
							selected = count;
						}}
					>
						<span class="seat-count mono">{count}</span>
						<span class="micro seat-label">SEATS</span>
						<span class="seat-hulls">
							{#each ALL_SEATS.slice(0, count) as hull (hull)}
								<span class="seat-hull" style:--livery={LIVERY_VARS[hull]}>
									<ShipToken hull={hull} class="hull-svg" />
								</span>
							{/each}
						</span>
					</button>
				{/each}
			</div>

			<ul class="roster" aria-label="Fleet roster">
				{#each roster as hull (hull)}
					<li class="roster-row" style:--livery={LIVERY_VARS[hull]}>
						<ShipToken hull={hull} class="roster-svg" />
						<span class="roster-name">{HULL_CALLSIGNS[hull]}</span>
						<span class="micro roster-status">READY</span>
					</li>
				{/each}
			</ul>
		</section>

		<div class="setup-actions">
			<Button size="lg" class="launch-cta" onclick={launch}>LAUNCH MISSION</Button>
		</div>

		<footer class="micro setup-footer">
			28-SECTOR RING · HOTSEAT COMMAND · EARTH FLYBY +200 CR MISSION GRANT
		</footer>
	</div>
</main>