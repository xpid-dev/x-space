<script lang="ts">
	interface Props {
		value: number;
		rolling?: boolean;
		label: string;
	}
	let { value, rolling = false, label }: Props = $props();

	// Face placement: 1 front, 6 back, 2 right, 5 left, 3 top, 4 bottom.
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateY(0deg) translateZ(28px)",
		2: "rotateY(90deg) translateZ(28px)",
		3: "rotateX(90deg) translateZ(28px)",
		4: "rotateX(-90deg) translateZ(28px)",
		5: "rotateY(-90deg) translateZ(28px)",
		6: "rotateY(180deg) translateZ(28px)",
	};
	// Inverse rotation that brings a face to the front.
	const SHOW: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(0deg) rotateY(-90deg)",
		3: "rotateX(-90deg) rotateY(0deg)",
		4: "rotateX(90deg) rotateY(0deg)",
		5: "rotateX(0deg) rotateY(90deg)",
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
</script>

<div class="dice-scene" data-dice={label} data-dice-value={value} role="img" aria-label="{label}: {value}">
	<div class="dice-cube {rolling ? 'rolling' : ''}" style="transform: {SHOW[value] ?? SHOW[1]}">
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="dice-face" style="transform: {FACE_TRANSFORM[face]}">
				{#each Array.from({ length: 9 }, (_, i) => i) as cell (cell)}
					<span class="pip {(PIPS[face] ?? []).includes(cell) ? 'on' : ''}"></span>
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		width: 56px;
		height: 56px;
		perspective: 320px;
		display: grid;
		place-items: center;
	}
	.dice-cube {
		position: relative;
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}
	.dice-cube.rolling {
		animation: tumble 750ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	.dice-face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 9px;
		gap: 2px;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid #2a3852;
		border-radius: 7px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pip {
		width: 9px;
		height: 9px;
		border-radius: 999px;
		justify-self: center;
		align-self: center;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 5px rgba(75, 225, 255, 0.7);
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		35% {
			transform: rotateX(420deg) rotateY(300deg) rotateZ(60deg) translateY(-14px);
		}
		70% {
			transform: rotateX(700deg) rotateY(640deg) rotateZ(-40deg) translateY(-4px);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(0deg) translateY(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube,
		.dice-cube.rolling {
			animation: none;
			transition: none;
		}
	}
</style>
