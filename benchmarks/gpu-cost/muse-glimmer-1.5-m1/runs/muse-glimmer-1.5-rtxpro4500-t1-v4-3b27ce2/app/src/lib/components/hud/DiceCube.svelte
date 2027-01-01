<script lang="ts">
	import { diceOrientation, facePips } from "$lib/components/board/choreography";

	let { value, tumbling = false }: { value: number; tumbling?: boolean } = $props();
	const orientation = $derived(diceOrientation(value));
	const faceTransforms: Record<number, string> = {
		1: "translateZ(var(--dice-half))",
		2: "rotateY(90deg) translateZ(var(--dice-half))",
		3: "rotateX(90deg) translateZ(var(--dice-half))",
		4: "rotateX(-90deg) translateZ(var(--dice-half))",
		5: "rotateY(-90deg) translateZ(var(--dice-half))",
		6: "rotateY(180deg) translateZ(var(--dice-half))",
	};
</script>

<div class="dice-scene" aria-hidden="true">
	<div
		class="dice {tumbling ? 'dice--tumbling' : ''}"
		style={tumbling
			? undefined
			: `transform: rotateX(${orientation.rotateX}deg) rotateY(${orientation.rotateY}deg);`}
	>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="dice__face" style="transform: {faceTransforms[face]}">
				<div class="dice__pips">
					{#each facePips(face) as pip, i (i)}
						<span class="dice__pip {pip ? 'dice__pip--on' : ''}"></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		--dice-half: 28px;
		perspective: 320px;
		width: 56px;
		height: 56px;
		flex: none;
	}
	.dice {
		position: relative;
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
		transition: transform 160ms ease-out;
	}
	.dice--tumbling {
		animation: tumble 700ms cubic-bezier(0.3, 0.6, 0.4, 1) forwards;
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		55% {
			transform: rotateX(540deg) rotateY(720deg) rotateZ(180deg) translateY(-10px);
		}
		100% {
			transform: rotateX(720deg) rotateY(1080deg) rotateZ(360deg);
		}
	}
	.dice__face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: #0d1526;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.dice__pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		gap: 3px;
		width: 34px;
		height: 34px;
	}
	.dice__pip {
		border-radius: 50%;
		background: transparent;
	}
	.dice__pip--on {
		background: var(--signal-ion);
		box-shadow: 0 0 5px rgba(75, 225, 255, 0.7);
	}
	@media (max-width: 640px) {
		.dice-scene {
			--dice-half: 23px;
			width: 46px;
			height: 46px;
		}
		.dice {
			width: 46px;
			height: 46px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dice {
			transition: none;
		}
		.dice--tumbling {
			animation: none;
		}
	}
</style>
