<script lang="ts">
	import { faceOrientation } from '$lib/choreography';

	interface Props {
		value: number;
		rolling: boolean;
	}
	const { value, rolling }: Props = $props();

	const pips: Record<number, readonly [number, number][]> = {
		1: [[50, 50]],
		2: [[28, 28], [72, 72]],
		3: [[26, 26], [50, 50], [74, 74]],
		4: [[28, 28], [72, 28], [28, 72], [72, 72]],
		5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
		6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]]
	};
	const faces = [1, 2, 3, 4, 5, 6];
	const faceTransform: Record<number, string> = {
		1: 'rotateY(0deg) translateZ(22px)',
		6: 'rotateY(180deg) translateZ(22px)',
		2: 'rotateY(90deg) translateZ(22px)',
		5: 'rotateY(-90deg) translateZ(22px)',
		3: 'rotateX(90deg) translateZ(22px)',
		4: 'rotateX(-90deg) translateZ(22px)'
	};
</script>

<div class="dice-scene" aria-hidden="true">
	<div class="dice-cube {rolling ? 'dice-cube--rolling' : ''}" style="transform: {faceOrientation(value)}">
		{#each faces as face (face)}
			<div class="dice-face" style="transform: {faceTransform[face]}">
				<svg viewBox="0 0 100 100" class="h-full w-full">
					{#each pips[face] as [cx, cy] (cx + '-' + cy)}
						<circle {cx} {cy} r="9" class="pip" />
					{/each}
				</svg>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene { perspective: 320px; width: 44px; height: 44px; display: grid; place-items: center; }
	.dice-cube { position: relative; width: 44px; height: 44px; transform-style: preserve-3d; transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
	.dice-cube--rolling { animation: dice-tumble 720ms cubic-bezier(0.3, 0.7, 0.4, 1) forwards; }
	.dice-face {
		position: absolute; inset: 0; backface-visibility: hidden;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid #2a3852; border-radius: 7px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pip { fill: var(--signal-ion, #4be1ff); }
	@keyframes dice-tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0); }
		25% { transform: rotateX(210deg) rotateY(140deg) rotateZ(40deg) translateY(-10px); }
		50% { transform: rotateX(460deg) rotateY(320deg) rotateZ(-30deg) translateY(2px); }
		75% { transform: rotateX(640deg) rotateY(470deg) rotateZ(20deg) translateY(-6px); }
		100% { transform: rotateX(720deg) rotateY(540deg) rotateZ(0deg) translateY(0); }
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube { transition: none; }
		.dice-cube--rolling { animation: none; }
	}
</style>
