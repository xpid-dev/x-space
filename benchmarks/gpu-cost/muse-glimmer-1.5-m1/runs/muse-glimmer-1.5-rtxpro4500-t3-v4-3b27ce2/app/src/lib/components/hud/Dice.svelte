<script lang="ts">
	interface Props {
		faces: [number, number];
		rolling: boolean;
		/** Key change re-triggers the tumble animation per roll. */
		rollId: number;
	}

	let { faces, rolling, rollId }: Props = $props();

	// Inverse rotations that bring each face to the viewer.
	const FACE_ROTATION: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(-90deg) rotateY(0deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(90deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};

	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	// Face placement: opposite faces sum to 7 (1/6, 2/5, 3/4).
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateY(0deg) translateZ(calc(var(--die) / 2))",
		6: "rotateY(180deg) translateZ(calc(var(--die) / 2))",
		3: "rotateY(90deg) translateZ(calc(var(--die) / 2))",
		4: "rotateY(-90deg) translateZ(calc(var(--die) / 2))",
		2: "rotateX(90deg) translateZ(calc(var(--die) / 2))",
		5: "rotateX(-90deg) translateZ(calc(var(--die) / 2))",
	};
</script>

<div class="dice-tray" data-testid="dice-tray" aria-label="Dice tray">
	{#each [0, 1] as i (i)}
		<div class="die-stage">
			{#key `${rollId}-${i}`}
				{@const faceValue = faces[i] ?? 1}
				<div
					class="die"
					class:rolling
					data-testid="dice-cube"
					data-face={faceValue}
					style:transform={rolling ? undefined : FACE_ROTATION[faceValue]}
				>
					{#each [1, 2, 3, 4, 5, 6] as face (face)}
						<div class="die-face" style:transform={FACE_TRANSFORM[face]}>
							<div class="pips">
								{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
									<span class="pip" class:on={(PIPS[face] ?? []).includes(cell)}></span>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			{/key}
		</div>
	{/each}
	<div class="total mono" aria-live="polite">{faces[0]} + {faces[1]} = {faces[0] + faces[1]}</div>
</div>

<style>
	.dice-tray {
		--die: clamp(44px, 11vw, 58px);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(10px, 3vw, 18px);
		padding: 10px 8px;
		background: radial-gradient(ellipse at center, #0d1526 0%, #070c17 75%);
		border: 1px solid #1b2537;
		border-radius: 8px;
		box-shadow: inset 0 3px 10px rgba(0, 0, 0, 0.7);
		perspective: 500px;
	}
	.die-stage {
		width: var(--die);
		height: var(--die);
		perspective: 500px;
	}
	.die {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 220ms ease-out;
	}
	.die.rolling {
		animation: dice-tumble 720ms cubic-bezier(0.25, 0.6, 0.35, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		.die,
		.die.rolling {
			animation: none;
			transition: none;
		}
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid #2a3852;
		border-radius: 8px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: 68%;
		height: 68%;
	}
	.pip {
		width: 72%;
		height: 72%;
		justify-self: center;
		align-self: center;
		border-radius: 999px;
		background: transparent;
	}
	.pip.on {
		background: #4be1ff;
		box-shadow: 0 0 5px rgba(75, 225, 255, 0.8);
	}
	.total {
		font-size: clamp(12px, 2.4vw, 15px);
		font-variant-numeric: tabular-nums;
		color: #ffb84d;
		min-width: 5.5em;
		text-align: center;
	}
	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		30% {
			transform: rotateX(380deg) rotateY(300deg) rotateZ(120deg) translateY(-14px);
		}
		65% {
			transform: rotateX(720deg) rotateY(600deg) rotateZ(260deg) translateY(0);
		}
		85% {
			transform: rotateX(760deg) rotateY(640deg) rotateZ(290deg) translateY(-4px);
		}
		100% {
			transform: rotateX(720deg) rotateY(630deg) rotateZ(300deg) translateY(0);
		}
	}
</style>
