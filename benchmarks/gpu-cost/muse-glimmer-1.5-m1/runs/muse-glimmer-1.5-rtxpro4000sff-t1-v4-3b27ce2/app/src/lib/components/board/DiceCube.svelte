<script lang="ts">
	import { DICE_FACE_ROTATIONS } from '$lib/choreography';

	let { value, rolling = false }: { value: number | null; rolling?: boolean } = $props();

	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
	const FACES = [1, 2, 3, 4, 5, 6] as const;
	const FACE_CLASS: Record<number, string> = {
		1: 'face-front',
		2: 'face-top',
		3: 'face-right',
		4: 'face-left',
		5: 'face-bottom',
		6: 'face-back',
	};
</script>

<div class="dice-scene" aria-hidden="true">
	<div
		class="dice-cube {rolling ? 'dice-tumbling' : ''}"
		style={rolling || value === null ? '' : `transform: ${DICE_FACE_ROTATIONS[value]};`}
	>
		{#each FACES as face (face)}
			<div class="dice-face {FACE_CLASS[face]}">
				<div class="pips">
					{#each Array.from({ length: 9 }, (_, i) => i) as cell (cell)}
						<span class="pip {PIPS[face]?.includes(cell) ? 'pip-on' : ''}"></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		width: var(--dice-size, 44px);
		height: var(--dice-size, 44px);
		perspective: 300px;
	}
	.dice-cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}
	.dice-tumbling {
		animation: dice-tumble 650ms linear;
	}
	.dice-face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: #0d1526;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.14);
		backface-visibility: hidden;
	}
	.face-front { transform: translateZ(calc(var(--dice-size, 44px) / 2)); }
	.face-back { transform: rotateY(180deg) translateZ(calc(var(--dice-size, 44px) / 2)); }
	.face-right { transform: rotateY(90deg) translateZ(calc(var(--dice-size, 44px) / 2)); }
	.face-left { transform: rotateY(-90deg) translateZ(calc(var(--dice-size, 44px) / 2)); }
	.face-top { transform: rotateX(90deg) translateZ(calc(var(--dice-size, 44px) / 2)); }
	.face-bottom { transform: rotateX(-90deg) translateZ(calc(var(--dice-size, 44px) / 2)); }
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: 70%;
		height: 70%;
	}
	.pip {
		border-radius: 999px;
	}
	.pip-on {
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
	@keyframes dice-tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		25% { transform: rotateX(220deg) rotateY(160deg) rotateZ(60deg); }
		50% { transform: rotateX(480deg) rotateY(360deg) rotateZ(-40deg); }
		75% { transform: rotateX(700deg) rotateY(540deg) rotateZ(30deg); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(0deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube { transition: none; }
		.dice-tumbling { animation: none; }
	}
</style>
