<script lang="ts">
	import { FACE_ROTATION, FACE_TRANSFORM, PIPS } from './diceOrientation';

	let { value, rolling = false, delay = 0 }: { value: number; rolling?: boolean; delay?: number } =
		$props();
</script>

<div class="dice-scene" style="--dice-delay: {delay}ms;">
	<div
		class="dice-cube {rolling ? 'dice-rolling' : ''}"
		style="transform: {rolling ? '' : `${FACE_ROTATION[value]} rotateX(-14deg) rotateY(16deg)`};"
		aria-hidden="true"
	>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="dice-face" style="transform: {FACE_TRANSFORM[face]} translateZ(17px);">
				<div class="grid h-full w-full grid-cols-3 grid-rows-3 p-1.5">
					{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
						<span class="flex items-center justify-center">
							{#if PIPS[face]?.includes(cell)}
								<span class="dice-pip"></span>
							{/if}
						</span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		width: 40px;
		height: 40px;
		perspective: 300px;
	}
	.dice-cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}
	.dice-face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: linear-gradient(145deg, #16233b, #0a101d);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.dice-pip {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
	.dice-rolling {
		animation: dice-tumble 720ms cubic-bezier(0.3, 0.6, 0.4, 1) infinite;
		animation-delay: var(--dice-delay);
	}
	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		33% {
			transform: rotateX(240deg) rotateY(150deg) rotateZ(90deg) translateY(-8px);
		}
		66% {
			transform: rotateX(480deg) rotateY(330deg) rotateZ(200deg) translateY(-3px);
		}
		100% {
			transform: rotateX(720deg) rotateY(540deg) rotateZ(360deg) translateY(0);
		}
	}
</style>
