<script lang="ts">
	import type { DiceRoll } from '../../engine/types';

	interface Props {
		dice: DiceRoll | null;
		rolling: boolean;
		/** Tumble + settle hold duration in ms. */
		tumbleMs: number;
		/** Changes per roll to retrigger the tumble from a clean state. */
		rollSeq: number;
	}

	let { dice, rolling, tumbleMs, rollSeq }: Props = $props();

	/** Pip cells (3×3 grid positions) per die face. */
	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8]
	};

	/** Cube rotation that brings die face `value` to the front. */
	const FACE_ROTATION: Record<number, string> = {
		1: 'rotateY(0deg)',
		6: 'rotateY(180deg)',
		3: 'rotateY(-90deg)',
		4: 'rotateY(90deg)',
		2: 'rotateX(-90deg)',
		5: 'rotateX(90deg)'
	};

	// Face placement inside the cube (opposite faces sum to 7).
	const faces = [
		{ value: 1, transform: 'translateZ(calc(var(--die) / 2))' },
		{ value: 6, transform: 'rotateY(180deg) translateZ(calc(var(--die) / 2))' },
		{ value: 3, transform: 'rotateY(90deg) translateZ(calc(var(--die) / 2))' },
		{ value: 4, transform: 'rotateY(-90deg) translateZ(calc(var(--die) / 2))' },
		{ value: 2, transform: 'rotateX(90deg) translateZ(calc(var(--die) / 2))' },
		{ value: 5, transform: 'rotateX(-90deg) translateZ(calc(var(--die) / 2))' }
	];

	const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

	function restTransform(value: number | undefined): string {
		if (value === undefined) return 'rotateX(-18deg) rotateY(24deg)';
		return FACE_ROTATION[value] ?? 'rotateY(0deg)';
	}
</script>

<div class="tray" data-testid="dice-tray" data-rolling={rolling ? 'true' : 'false'}>
	{#key rollSeq}
		<div class="pair">
			{#each [0, 1] as idx (idx)}
				{@const value = dice ? dice.dice[idx] : undefined}
				<div
					class="cube"
					class:tumbling={rolling}
					class:landed={!rolling && dice !== null}
					style="--die-tumble: {tumbleMs}ms"
					style:transform={rolling ? undefined : restTransform(value)}
				>
					{#each faces as face (face.value)}
						<div class="face" style:transform={face.transform}>
							{#each CELLS as cell (cell)}
								<span class="pip" class:cell={PIPS[face.value]?.includes(cell) ?? false}></span>
							{/each}
						</div>
					{/each}
				</div>
			{/each}
		</div>
	{/key}
	<div class="total" data-testid="dice-total">
		{rolling || dice === null ? '--' : `Σ ${dice.total}`}
	</div>
</div>

<style>
	.tray {
		--die: clamp(30px, 9vmin, 46px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 10px 14px 8px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background:
			radial-gradient(90% 120% at 50% -10%, rgba(75, 225, 255, 0.07), transparent 60%),
			linear-gradient(180deg, #050810, #0b1322);
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.8),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06),
			0 1px 0 rgba(233, 238, 251, 0.05);
	}

	.pair {
		display: flex;
		gap: calc(var(--die) * 0.42);
		perspective: 460px;
		height: calc(var(--die) * 1.35);
		align-items: center;
	}

	.cube {
		position: relative;
		width: var(--die);
		height: var(--die);
		transform-style: preserve-3d;
		transition: transform 220ms cubic-bezier(0.24, 1.6, 0.4, 1);
		will-change: transform;
	}

	.cube.tumbling {
		animation: tumble-a var(--die-tumble) cubic-bezier(0.3, 0.1, 0.4, 1) both;
	}

	.pair > :nth-child(2).cube.tumbling {
		animation-name: tumble-b;
		animation-delay: 40ms;
	}

	.cube.landed {
		animation: landing-recoil 200ms ease-out;
	}

	@keyframes tumble-a {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
		}
		55% {
			transform: rotateX(430deg) rotateY(-290deg) rotateZ(160deg) translateZ(calc(var(--die) * 0.55));
		}
		82% {
			transform: rotateX(680deg) rotateY(-540deg) rotateZ(240deg) translateZ(calc(var(--die) * -0.12));
		}
		100% {
			transform: rotateX(720deg) rotateY(-560deg) rotateZ(260deg) translateZ(0);
		}
	}

	@keyframes tumble-b {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
		}
		55% {
			transform: rotateX(-380deg) rotateY(330deg) rotateZ(-140deg) translateZ(calc(var(--die) * 0.6));
		}
		82% {
			transform: rotateX(-640deg) rotateY(580deg) rotateZ(-220deg) translateZ(calc(var(--die) * -0.1));
		}
		100% {
			transform: rotateX(-720deg) rotateY(620deg) rotateZ(-250deg) translateZ(0);
		}
	}

	@keyframes landing-recoil {
		0% {
			scale: 1 0.82;
		}
		60% {
			scale: 1.04 1.06;
		}
		100% {
			scale: 1 1;
		}
	}

	.face {
		position: absolute;
		inset: 0;
		border-radius: 18%;
		border: 1px solid #22304a;
		background:
			radial-gradient(120% 120% at 30% 20%, rgba(233, 238, 251, 0.14), transparent 45%),
			linear-gradient(160deg, #131f36, #0a1120);
		box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.55);
		display: grid;
		grid-template: repeat(3, 1fr) / repeat(3, 1fr);
		padding: 14%;
		backface-visibility: hidden;
	}

	.pip {
		border-radius: 9999px;
		/* invisible spacer cells keep the 3×3 grid stable */
		background: transparent;
	}

	.pip.cell {
		background: radial-gradient(circle at 35% 30%, #d9f6ff, var(--signal-ion) 65%);
		box-shadow: 0 0 6px rgba(75, 225, 255, 0.75);
	}

	.pair > :nth-child(2) .pip.cell {
		background: radial-gradient(circle at 35% 30%, #ffe9c9, var(--signal-amber) 65%);
		box-shadow: 0 0 6px rgba(255, 184, 77, 0.7);
	}

	.total {
		font-family: var(--font-mono);
		font-size: clamp(11px, 2.6vmin, 15px);
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
		text-shadow: 0 0 10px rgba(75, 225, 255, 0.45);
	}

	@media (prefers-reduced-motion: reduce) {
		.cube,
		.cube.tumbling,
		.cube.landed {
			animation: none;
			transition: none;
		}
	}
</style>
