<script lang="ts">
	import { SHIP_ICONS } from "$lib/card-copy";
	import { game } from "$lib/stores/game.svelte";

	/**
	 * Hotseat turn-handoff banner: a non-intrusive strip inside the HUD card so
	 * it never covers tiles or primary buttons at any viewport. Auto-dismisses
	 * on a timer; the two-phase leaving flag lets the exit animation play.
	 */
	const handoff = $derived(game.handoff);
	let leaving = $state(false);

	// Re-armed on every new handoff (seq change); timers clean up on switch/unmount.
	$effect(() => {
		const current = handoff;
		if (!current) {
			leaving = false;
			return;
		}
		leaving = false;
		const leaveAt = setTimeout(() => {
			leaving = true;
		}, 2300);
		const dismissAt = setTimeout(() => {
			game.dismissHandoff();
		}, 2550);
		return () => {
			clearTimeout(leaveAt);
			clearTimeout(dismissAt);
		};
	});

	const ShipIcon = $derived(
		handoff ? SHIP_ICONS[handoff.iconIndex % SHIP_ICONS.length] : undefined,
	);
</script>

{#if handoff}
	<div
		class="hud-handoff"
		class:hud-handoff--leaving={leaving}
		style="--ship: var(--ship-{handoff.colorIndex + 1})"
		data-testid="turn-handoff"
		aria-live="polite"
	>
		{#if ShipIcon}
			<ShipIcon class="hud-handoff-icon" size="14px" aria-hidden="true" />
		{/if}
		<span class="hud-handoff-text">
			<span class="hud-handoff-label">Your move</span>
			<span class="hud-handoff-name">{handoff.name}</span>
		</span>
	</div>
{/if}
