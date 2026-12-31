<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import Board from "./Board.svelte";

	/**
	 * Board screen: full-bleed adaptive tactical chart with the Command
	 * Deck reserved in the center void (desktop/tablet) or docked below
	 * the board (phone). Carries the E2E settled-state seams.
	 */
	let docked = $state(false);

	$effect(() => {
		const mq = window.matchMedia("(max-width: 767px)");
		const sync = (): void => {
			docked = mq.matches;
		};
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	});
</script>

<div class="h-dvh w-full overflow-hidden">
	<main
	class="screen-enter flex h-full w-full flex-col overflow-hidden bg-background"
	data-board
	data-busy={gameStore.busy}
	data-resolved-rolls={gameStore.resolvedRolls}
>
	<section class="relative min-h-0 flex-1" aria-label="Tactical star chart">
		<div class="star-chart" aria-hidden="true">
			<i class="chart-ring chart-ring-outer"></i>
			<i class="chart-ring chart-ring-inner"></i>
			<i class="chart-axis chart-axis-h"></i>
			<i class="chart-axis chart-axis-v"></i>
		</div>
		<Board class="absolute inset-0" />

		{#if !docked}
			<div class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center px-[14%] py-[13%]">
				<div class="pointer-events-auto w-full max-w-2xl">
					<CommandDeck />
				</div>
			</div>
		{/if}
	</section>

	{#if docked}
		<div class="shrink-0 border-t border-border-strong bg-card/60 px-2 pb-2 pt-1.5">
			<CommandDeck docked />
		</div>
	{/if}
</main>
</div>

<style>
	/* Faint star-chart texture for the board's center void (behind tiles). */
	.star-chart {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.chart-ring {
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		border-radius: 9999px;
		border: 1px dashed rgba(75, 225, 255, 0.1);
	}
	.chart-ring-outer {
		width: 58%;
		aspect-ratio: 1;
	}
	.chart-ring-inner {
		width: 36%;
		aspect-ratio: 1;
		border-color: rgba(143, 123, 255, 0.12);
	}
	.chart-axis {
		position: absolute;
		background: rgba(42, 56, 82, 0.35);
	}
	.chart-axis-h {
		left: 14%;
		right: 14%;
		top: 50%;
		height: 1px;
	}
	.chart-axis-v {
		top: 14%;
		bottom: 14%;
		left: 50%;
		width: 1px;
	}
</style>