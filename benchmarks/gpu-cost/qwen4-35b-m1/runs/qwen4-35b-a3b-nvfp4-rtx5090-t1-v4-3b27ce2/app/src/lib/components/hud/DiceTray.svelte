<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";

	const dice = $derived(gameStore.dice);
	const phase = $derived(gameStore.dicePhase);
	const tumbling = $derived(phase === "tumbling");
	const total = $derived(dice ? dice[0] + dice[1] : null);

	// Resting orientation per face value: brings that face toward the viewer.
	const REST: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(0deg) rotateY(-90deg)",
		3: "rotateX(-90deg) rotateY(0deg)",
		4: "rotateX(90deg) rotateY(0deg)",
		5: "rotateX(0deg) rotateY(90deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};

	const FACES = [1, 2, 3, 4, 5, 6];
	const CELLS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
	const PIPS: Record<number, readonly number[]> = {
		1: [5],
		2: [1, 9],
		3: [1, 5, 9],
		4: [1, 3, 7, 9],
		5: [1, 3, 5, 7, 9],
		6: [1, 3, 4, 6, 7, 9],
	};
</script>

<div class="dice-tray" data-testid="dice-tray">
	<div class="dice-pair">
		{#each [0, 1] as i (i)}
			{@const value = dice?.[i] ?? 1}
			<div class="die-slot" class:die-slot-recoil={tumbling}>
				<div
					class="die"
					class:die-tumbling={tumbling}
					style="--rest: {REST[value] ?? REST[1]}; --tumble-ms: {gameStore.diceTumbleMs}ms;"
					data-die={value}
				>
					{#each FACES as face (face)}
						<div class={cn("die-face", `face-${face}`)}>
							{#each CELLS as cell (cell)}
								<span class="die-pip-cell">
									{#if PIPS[face]?.includes(cell)}
										<span
											class="die-pip"
											class:die-pip-accent={face === 1 && cell === 5}
										></span>
									{/if}
								</span>
							{/each}
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div
		class="dice-total"
		class:dice-total-locked={phase === "settled" && dice !== null}
		data-testid="dice-total"
	>
		{dice !== null && total !== null ? `TOTAL ${total}` : "STANDBY"}
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		perspective: 480px;
		background:
			radial-gradient(120% 100% at 50% 0%, rgba(75, 225, 255, 0.06), transparent 60%),
			linear-gradient(180deg, #05080f, var(--card));
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.7),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06);
	}

	.dice-pair {
		display: flex;
		gap: 16px;
	}

	.die-slot {
		--die: 42px;
		width: var(--die);
		height: var(--die);
	}

	.die {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transform: var(--rest);
	}

	.die-tumbling {
		animation: dice-tumble var(--tumble-ms, 700ms) cubic-bezier(0.3, 0.1, 0.2, 1) both;
	}

	.die-slot-recoil {
		animation: dice-recoil var(--tumble-ms, 700ms) ease-out both;
	}

	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 13%;
		border-radius: 6px;
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
		background: linear-gradient(150deg, var(--surface-bezel), var(--surface-elevated));
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.1),
			inset 0 -2px 4px rgba(0, 0, 0, 0.5);
	}

	.face-1 {
		transform: translateZ(calc(var(--die) / 2));
	}
	.face-6 {
		transform: rotateY(180deg) translateZ(calc(var(--die) / 2));
	}
	.face-2 {
		transform: rotateY(90deg) translateZ(calc(var(--die) / 2));
	}
	.face-5 {
		transform: rotateY(-90deg) translateZ(calc(var(--die) / 2));
	}
	.face-3 {
		transform: rotateX(90deg) translateZ(calc(var(--die) / 2));
	}
	.face-4 {
		transform: rotateX(-90deg) translateZ(calc(var(--die) / 2));
	}

	.die-pip-cell {
		display: grid;
		place-items: center;
	}

	.die-pip {
		width: 68%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px color-mix(in srgb, var(--signal-ion) 70%, transparent);
	}

	.die-pip-accent {
		background: var(--signal-amber);
		box-shadow: 0 0 4px color-mix(in srgb, var(--signal-amber) 70%, transparent);
	}

	.dice-total {
		font-family: var(--font-mono);
		font-size: 10px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
		padding: 2px 8px;
		border-radius: 3px;
		border: 1px solid transparent;
	}

	.dice-total-locked {
		color: var(--signal-ion);
		border-color: color-mix(in srgb, var(--signal-ion) 45%, transparent);
		background: color-mix(in srgb, var(--signal-ion) 8%, transparent);
	}

	@media (prefers-reduced-motion: reduce) {
		.die-tumbling,
		.die-slot-recoil {
			animation: none;
		}
	}
</style>