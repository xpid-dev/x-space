<script lang="ts">
	let { faces, rolling, total }: { faces: readonly [number, number]; rolling: boolean; total: number | null } = $props();

	const PIPS: Record<number, number[][]> = {
		1: [[1, 1]],
		2: [[0, 0], [2, 2]],
		3: [[0, 0], [1, 1], [2, 2]],
		4: [[0, 0], [0, 2], [2, 0], [2, 2]],
		5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
		6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
	};
	// Face placement: 1 front, 2 right, 3 top, 4 bottom, 5 left, 6 back.
	const FACE_TRANSFORMS: Record<number, string> = {
		1: 'rotateY(0deg) translateZ(26px)',
		2: 'rotateY(90deg) translateZ(26px)',
		3: 'rotateX(90deg) translateZ(26px)',
		4: 'rotateX(-90deg) translateZ(26px)',
		5: 'rotateY(-90deg) translateZ(26px)',
		6: 'rotateY(180deg) translateZ(26px)',
	};
	const FRONT_ROTATION: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(0deg) rotateY(-90deg)',
		3: 'rotateX(-90deg) rotateY(0deg)',
		4: 'rotateX(90deg) rotateY(0deg)',
		5: 'rotateX(0deg) rotateY(90deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};
</script>

<div class="dice-tray" role="group" aria-label="Dice tray">
	{#each faces as face, i (i)}
		<div class="die-scene">
			<div class="die {rolling ? 'die--tumbling' : ''}" style="--die-rotation: {FRONT_ROTATION[face]}">
				{#each [1, 2, 3, 4, 5, 6] as value (value)}
					<div class="die-face" style="transform: {FACE_TRANSFORMS[value]}">
						{#each PIPS[value] as pip (pip.join('-'))}
							<span class="pip" style="grid-column: {(pip[0] ?? 0) + 1}; grid-row: {(pip[1] ?? 0) + 1}"></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if total !== null}
		<p class="dice-total" aria-live="polite">TOTAL {total}</p>
	{/if}
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 0.6rem;
		background: #05080f;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		box-shadow: inset 0 3px 10px rgb(0 0 0 / 0.7);
		perspective: 500px;
	}
	.die-scene {
		width: 52px;
		height: 52px;
		perspective: 500px;
	}
	.die {
		position: relative;
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
		transition: transform 240ms ease-out;
	}
	.die:not(.die--tumbling) {
		transform: var(--die-rotation);
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 5px;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
	}
	.pip {
		width: 70%;
		height: 70%;
		place-self: center;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgb(75 225 255 / 0.6);
	}
	.dice-total {
		font-family: var(--font-mono);
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-amber);
		font-variant-numeric: tabular-nums;
	}
	@media (prefers-reduced-motion: no-preference) {
		.die--tumbling {
			animation: tumble 700ms linear;
		}
		@keyframes tumble {
			from {
				transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
			}
			25% {
				transform: rotateX(200deg) rotateY(140deg) rotateZ(60deg) translateZ(10px);
			}
			55% {
				transform: rotateX(480deg) rotateY(360deg) rotateZ(160deg) translateZ(6px);
			}
			to {
				transform: rotateX(720deg) rotateY(540deg) rotateZ(270deg) translateZ(0);
			}
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.die {
			transition: none;
		}
	}
</style>
