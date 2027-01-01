<script lang="ts">
	import { FACE_STYLE, FACE_TRANSFORMS, PIPS } from "./diceFaces.js";

	interface Props {
		value: number;
		animating: boolean;
	}
	let { value, animating }: Props = $props();
</script>

<div class="die-scene" data-dice={value} data-animating={animating}>
	<div class="die {animating ? 'tumbling' : ''}" style="transform: {FACE_TRANSFORMS[value] ?? FACE_TRANSFORMS[1]}">
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="face" style={FACE_STYLE[face]}>
				{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as slot (slot)}
					<span class="pip {PIPS[face]?.includes(slot) ? 'on' : ''}"></span>
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.die-scene {
		width: 56px;
		height: 56px;
		perspective: 320px;
	}
	.die {
		position: relative;
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
		transition: transform 220ms ease-out;
	}
	.die.tumbling {
		animation: tumble 650ms cubic-bezier(0.3, 0.7, 0.4, 1) forwards;
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 8px;
		background: linear-gradient(145deg, #182640, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pip {
		width: 9px;
		height: 9px;
		margin: auto;
		border-radius: 50%;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 5px rgba(75, 225, 255, 0.7);
	}
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0); }
		25% { transform: rotateX(320deg) rotateY(240deg) rotateZ(90deg) translateY(-10px); }
		55% { transform: rotateX(640deg) rotateY(520deg) rotateZ(210deg) translateY(2px); }
		80% { transform: rotateX(860deg) rotateY(700deg) rotateZ(330deg) translateY(-5px); }
		100% { transform: rotateX(1080deg) rotateY(900deg) rotateZ(360deg) translateY(0); }
	}
	@media (prefers-reduced-motion: reduce) {
		.die.tumbling { animation: none; }
		.die { transition: none; }
	}
</style>
