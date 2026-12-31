<script lang="ts">
	import type { DieValue } from '$lib/engine/types';
	import { choreography } from '$lib/stores/choreography.svelte';

	// Physical CSS 3D cube dice (DESIGN-BRIEF §5 beat 1): the tumbler wrapper
	// runs the tumble keyframes while each cube holds its settled orientation.
	const FACE_ORIENT: Record<DieValue, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		6: 'rotateY(180deg)',
		3: 'rotateY(-90deg)',
		4: 'rotateY(90deg)',
		5: 'rotateX(-90deg)',
		2: 'rotateX(90deg)',
	};

	const PIPS: Record<DieValue, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const FACES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
	const SLOTS: readonly number[] = [0, 1];

	const dice = $derived(choreography.dice);
	const tumbling = $derived(choreography.tumbling);
	const locked = $derived(choreography.locked);
	const timings = $derived(choreography.timings);
	const total = $derived(dice !== null ? dice[0] + dice[1] : null);
	const trayLabel = $derived(
		dice !== null ? `Dice tray: ${String(dice[0])} and ${String(dice[1])}` : 'Dice tray: idle',
	);
</script>

<div class="dice-tray" data-testid="dice-tray" role="group" aria-label={trayLabel}>
	{#each SLOTS as slot (slot)}
		{@const value = dice?.[slot]}
		<div class="dice-slot" class:recoil={locked}>
			<div
				class="dice-tumbler"
				class:tumbling={tumbling}
				style:animation-duration={`${timings.tumble}ms`}
			>
				<div
					class="dice-cube"
					style:transform={value !== undefined
						? FACE_ORIENT[value]
						: 'rotateX(-18deg) rotateY(24deg)'}
				>
					{#each FACES as face (face)}
						<div class={`die-face face-${face}`}>
							{#each PIPS[face] as cell (cell)}
								<span
									class="pip"
									class:pip-amber={face === 1}
									style:grid-area={`${Math.floor(cell / 3) + 1} / ${(cell % 3) + 1}`}
								></span>
							{/each}
						</div>
					{/each}
				</div>
			</div>
		</div>
	{/each}
	{#if locked && total !== null}
		<div class="dice-total mono" data-testid="dice-total" aria-hidden="true">
			<span class="dice-total-label micro">TOTAL</span>
			{total}
		</div>
	{/if}
</div>