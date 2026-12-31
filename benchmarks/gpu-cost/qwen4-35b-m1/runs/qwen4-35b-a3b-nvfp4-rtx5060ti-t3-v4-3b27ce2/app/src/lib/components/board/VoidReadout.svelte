<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { choreographer } from "$lib/motion/choreography.svelte";

	// Compact telemetry readout for the board's center void in the docked
	// (phone) layout, where the Command Deck sits below the ring. Decorative
	// mirror of the deck's commander line — the deck stays the a11y source.
	let active = $derived(gameStore.activePlayer);
	let turn = $derived(gameStore.game?.turn ?? 1);
	let lastRoll = $derived(
		choreographer.dice.faces
			? choreographer.dice.faces[0] + choreographer.dice.faces[1]
			: null,
	);
</script>

{#if active}
	<div class="void-readout" aria-hidden="true" style:--livery={active.livery}>
		<div class="vo-line vo-turn">TURN {String(turn).padStart(2, "0")}</div>
		<div class="vo-line vo-callsign">{active.callsign}</div>
		<div class="vo-line vo-credits">{active.credits.toLocaleString("en-US")} CR</div>
		{#if lastRoll !== null}
			<div class="vo-line vo-roll">LAST ROLL {String(lastRoll).padStart(2, "0")}</div>
		{/if}
	</div>
{/if}

<style>
	.void-readout {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		text-align: center;
		pointer-events: none;
		z-index: 5;
	}

	.vo-line {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}

	.vo-turn {
		font-size: clamp(8px, 2.2cqw, 11px);
		color: var(--micro-foreground);
	}

	.vo-callsign {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(13px, 4.2cqw, 20px);
		letter-spacing: 0.1em;
		color: var(--livery);
		text-shadow: 0 0 12px color-mix(in srgb, var(--livery) 45%, transparent);
	}

	.vo-credits {
		font-size: clamp(9px, 2.6cqw, 13px);
		color: var(--signal-mint);
	}

	.vo-roll {
		font-size: clamp(8px, 2.2cqw, 11px);
		color: var(--signal-ion);
	}
</style>