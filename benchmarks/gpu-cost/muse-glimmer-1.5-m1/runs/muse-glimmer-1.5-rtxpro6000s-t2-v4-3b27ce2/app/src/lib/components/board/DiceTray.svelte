<script lang="ts">
	import { DICE_MS, reducedMotion } from './choreo.js';

	// Face -> cube orientation (opposite faces sum to 7): 1 front, 6 back,
	// 3 right, 4 left, 5 top, 2 bottom.
	const FACE_ROTATION: Record<number, [number, number]> = {
		1: [0, 0],
		6: [0, 180],
		3: [0, -90],
		4: [0, 90],
		5: [-90, 0],
		2: [90, 0],
	};

	let {
		values,
		rolling,
	}: {
		values: readonly [number, number] | null;
		rolling: boolean;
	} = $props();

	let cubeEls: (HTMLDivElement | null)[] = $state([null, null]);

	function pips(value: number): [number, number][] {
		const grid: Record<number, [number, number][]> = {
			1: [[1, 1]],
			2: [[0, 0], [2, 2]],
			3: [[0, 0], [1, 1], [2, 2]],
			4: [[0, 0], [0, 2], [2, 0], [2, 2]],
			5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
			6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
		};
		return grid[value] ?? [];
	}

	function showFace(el: HTMLDivElement, value: number): void {
		const [x, y] = FACE_ROTATION[value] as [number, number];
		el.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
	}

	$effect(() => {
		if (!values) {
			// Idle pose: show distinct pip faces before the first roll.
			cubeEls.forEach((el, i) => {
				if (el) showFace(el, i === 0 ? 5 : 3);
			});
			return;
		}
		if (!rolling) return;
		if (reducedMotion()) {
			cubeEls.forEach((el, i) => {
				if (el) showFace(el, values[i] as number);
			});
			return;
		}
		cubeEls.forEach((el, i) => {
			if (!el) return;
			const [x, y] = FACE_ROTATION[values[i] as number] as [number, number];
			const animation = el.animate(
				[
					{ transform: `rotateX(${x - 720}deg) rotateY(${y - 1080}deg) rotateZ(40deg)` },
					{ transform: `rotateX(${x}deg) rotateY(${y}deg) rotateZ(0deg)` },
				],
				{ duration: DICE_MS, easing: 'cubic-bezier(0.22, 0.9, 0.32, 1)', fill: 'forwards' },
			);
			return () => animation.cancel();
		});
	});
</script>

<div class="tray" role="group" aria-label="Dice tray">
	{#each [0, 1] as i (i)}
		<div class="die-scene">
			<div
				class="die"
				bind:this={cubeEls[i]}
				role="img"
				aria-label={values ? `Die ${i + 1}: ${values[i]}` : `Die ${i + 1}: not rolled`}
			>
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="face face-{face}">
						{#each pips(face) as [gx, gy] (gx + '-' + gy)}
							<span class="pip" style="grid-row:{gy + 1}; grid-column:{gx + 1}"></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if values}
		<div class="total" aria-live="polite">TOTAL {values[0] + values[1]}</div>
	{/if}
</div>

<style>
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 0.6rem;
		background: #05080f;
		border: 1px solid var(--border-strong);
		border-radius: 0.5rem;
		box-shadow: inset 0 3px 10px rgba(0, 0, 0, 0.7);
		perspective: 400px;
	}
	.die-scene {
		width: 3rem;
		height: 3rem;
		perspective: 400px;
	}
	.die {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 18%;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
	}
	.face-1 { transform: translateZ(1.5rem); }
	.face-6 { transform: rotateY(180deg) translateZ(1.5rem); }
	.face-3 { transform: rotateY(90deg) translateZ(1.5rem); }
	.face-4 { transform: rotateY(-90deg) translateZ(1.5rem); }
	.face-5 { transform: rotateX(90deg) translateZ(1.5rem); }
	.face-2 { transform: rotateX(-90deg) translateZ(1.5rem); }
	.pip {
		width: 70%;
		height: 70%;
		place-self: center;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
	.total {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		color: var(--signal-amber);
		letter-spacing: 0.08em;
	}
	@media (prefers-reduced-motion: reduce) {
		.die {
			transition: none;
		}
	}
</style>
