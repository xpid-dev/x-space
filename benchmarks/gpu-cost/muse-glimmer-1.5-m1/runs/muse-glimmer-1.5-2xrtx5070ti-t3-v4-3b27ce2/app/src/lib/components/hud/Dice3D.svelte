<script lang="ts">
	import { DICE_MS, DICE_SETTLE_MS } from '$lib/choreography.js';

	let { values, rolling = false }: { values: [number, number] | null; rolling?: boolean } = $props();

	const PIP_LAYOUT: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	// Faces: front=1, back=6, right=3, left=4, top=2, bottom=5 (opposites sum to 7).
	const FACE_TRANSFORM: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg) rotateY(0deg)',
		3: 'rotateX(0deg) rotateY(-90deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(90deg) rotateY(0deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};
	const SETTLE_ROTATION: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(90deg) rotateY(0deg)',
		3: 'rotateX(0deg) rotateY(90deg)',
		4: 'rotateX(0deg) rotateY(-90deg)',
		5: 'rotateX(-90deg) rotateY(0deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};
	const FACES = [1, 2, 3, 4, 5, 6] as const;
	const displayValues = $derived<[number | null, number | null]>(values ?? [null, null]);
</script>

<div class="dice-tray flex items-center justify-center gap-4 sm:gap-5" aria-live="polite">
	{#each displayValues as value, i (i)}
		<div class="die-scene">
			<div
				class="die"
				class:rolling
				style="transform: {rolling || !value ? '' : SETTLE_ROTATION[value]}; transition-duration: {DICE_SETTLE_MS}ms;{rolling ? ` animation-duration: ${DICE_MS}ms;` : ''}"
				role="img"
				aria-label="Die {i + 1}: {value ? `${value}` : 'not rolled'}"
			>
				{#each FACES as face (face)}
					<div class="die-face" style="transform: {FACE_TRANSFORM[face]} translateZ(28px);">
						<div class="pips">
							{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
								<span class="pip" class:on={(PIP_LAYOUT[face] ?? []).includes(cell)}></span>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if values}
		<div class="font-mono text-xl font-bold tabular-nums" style="color: var(--signal-ion);">
			{values[0] + values[1]}
		</div>
	{/if}
</div>

<style>
	.dice-tray {
		perspective: 500px;
	}
	.die-scene {
		width: 56px;
		height: 56px;
		perspective: 500px;
	}
	.die {
		position: relative;
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
		/* Durations come from $lib/choreography.ts via inline styles. */
		transition: transform ease-out;
	}
	.die.rolling {
		animation: tumble cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.14);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 10px);
		grid-template-rows: repeat(3, 10px);
		gap: 2px;
	}
	.pip {
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 6px rgba(75, 225, 255, 0.8);
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		35% {
			transform: rotateX(420deg) rotateY(310deg) rotateZ(140deg) translateZ(10px);
		}
		70% {
			transform: rotateX(680deg) rotateY(640deg) rotateZ(300deg);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.die {
			transition: none;
		}
		.die.rolling {
			animation: none;
		}
	}
</style>
