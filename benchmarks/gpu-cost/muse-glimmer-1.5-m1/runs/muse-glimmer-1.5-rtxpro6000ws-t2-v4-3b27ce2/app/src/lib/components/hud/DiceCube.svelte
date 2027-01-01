<script lang="ts">
	interface Props {
		value: number;
		rolling: boolean;
	}
	let { value, rolling }: Props = $props();

	const PIPS: Record<number, [number, number][]> = {
		1: [[50, 50]],
		2: [[28, 28], [72, 72]],
		3: [[28, 28], [50, 50], [72, 72]],
		4: [[28, 28], [72, 28], [28, 72], [72, 72]],
		5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
		6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
	};
	// Face placements (front=1, back=6, right=3, left=4, top=2, bottom=5) and the
	// rotation that brings each value to the front.
	const ROTATION: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg) rotateY(0deg)',
		3: 'rotateX(0deg) rotateY(-90deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(90deg) rotateY(0deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};
	const FACES: { value: number; transform: string }[] = [
		{ value: 1, transform: 'translateZ(22px)' },
		{ value: 6, transform: 'rotateY(180deg) translateZ(22px)' },
		{ value: 3, transform: 'rotateY(90deg) translateZ(22px)' },
		{ value: 4, transform: 'rotateY(-90deg) translateZ(22px)' },
		{ value: 2, transform: 'rotateX(90deg) translateZ(22px)' },
		{ value: 5, transform: 'rotateX(-90deg) translateZ(22px)' },
	];
</script>

<div class="dice-scene" role="img" data-testid="dice-{value}" data-rolling={rolling} aria-label="Die showing {value}">
	<div
		class="dice-cube"
		class:tumbling={rolling}
		style={!rolling ? `transform: ${ROTATION[value] ?? ROTATION[1]}` : ''}
	>
		{#each FACES as face (face.value)}
			<div class="dice-face" style="transform: {face.transform}">
				<svg viewBox="0 0 100 100" aria-hidden="true">
					{#each PIPS[face.value] ?? [] as pip (pip.join('-'))}
						<circle cx={pip[0]} cy={pip[1]} r="9" fill="var(--signal-ion)" />
					{/each}
				</svg>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		width: 44px;
		height: 44px;
		perspective: 260px;
		flex: none;
	}
	.dice-cube {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 170ms ease-out;
	}
	.dice-cube.tumbling {
		animation: dice-tumble 650ms cubic-bezier(0.3, 0.7, 0.4, 1) infinite;
	}
	.dice-face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(160deg, #182640, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.15);
	}
	.dice-face svg {
		width: 82%;
		height: 82%;
	}
	@keyframes dice-tumble {
		from {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		25% {
			transform: rotateX(260deg) rotateY(190deg) rotateZ(40deg) translateY(-10px);
		}
		50% {
			transform: rotateX(520deg) rotateY(380deg) rotateZ(-30deg) translateY(0);
		}
		75% {
			transform: rotateX(780deg) rotateY(570deg) rotateZ(25deg) translateY(-8px);
		}
		to {
			transform: rotateX(1080deg) rotateY(720deg) rotateZ(0deg) translateY(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube {
			transition: none;
			animation: none;
		}
		.dice-cube.tumbling {
			animation: none;
		}
	}
</style>
