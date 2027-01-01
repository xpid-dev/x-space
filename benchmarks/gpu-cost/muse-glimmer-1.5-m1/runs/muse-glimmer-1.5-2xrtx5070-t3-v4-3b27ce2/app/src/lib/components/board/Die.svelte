<script lang="ts">
	import { dieFacePlacement, dieFaceTransform } from "./choreography";

	let {
		value,
		tumbling = false,
	}: { value: number; tumbling?: boolean } = $props();

	const show = $derived(dieFaceTransform(value));
	const FACE_BG: Record<number, string> = { 1: "#0d1626", 2: "#1a2a47", 3: "#0a1220", 4: "#111c30", 5: "#080f1c", 6: "#131f36" };
	const PIPS: Record<number, Array<[number, number]>> = {
		1: [[50, 50]],
		2: [[28, 28], [72, 72]],
		3: [[28, 28], [50, 50], [72, 72]],
		4: [[28, 28], [72, 28], [28, 72], [72, 72]],
		5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
		6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
	};
</script>

<div
	class="die-scene"
	role="img"
	aria-label="Die showing {value}"
	data-die-value={value}
>
	<div class="die-tilt">
	<div
		class="die {tumbling ? 'tumbling' : ''}"
		style="--final-x: {show.rotateX}deg; --final-y: {show.rotateY}deg; transform: rotateX({show.rotateX}deg) rotateY({show.rotateY}deg);"
	>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			{@const place = dieFacePlacement(face)}
			<div
				class="face"
				style="transform: rotateX({place.rotateX}deg) rotateY({place.rotateY}deg) translateZ(26px);"
			>
				<svg viewBox="0 0 100 100" class="h-full w-full" aria-hidden="true">
					<rect x="4" y="4" width="92" height="92" rx="10" fill={FACE_BG[face]} stroke="#3a4d6e" stroke-width="2" />
					{#each PIPS[face] ?? [] as [cx, cy] (cx + '-' + cy)}
						<circle {cx} {cy} r="9" fill={face === 1 ? "#ffb84d" : "#4be1ff"} />
					{/each}
				</svg>
			</div>
		{/each}
	</div>
	</div>
</div>

<style>
	.die-scene { perspective: 400px; width: 52px; height: 52px; }
	.die-tilt { transform: rotateX(-14deg) rotateY(-18deg); transform-style: preserve-3d; }
	.die {
		position: relative;
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
	}
	.face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
	}
	.die.tumbling {
		animation: tumble 650ms cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
	}
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		30% { transform: rotateX(calc(var(--final-x) + 540deg)) rotateY(calc(var(--final-y) + 720deg)) rotateZ(40deg); }
		65% { transform: rotateX(calc(var(--final-x) + 180deg)) rotateY(calc(var(--final-y) + 180deg)) rotateZ(-18deg); }
		100% { transform: rotateX(var(--final-x)) rotateY(var(--final-y)) rotateZ(0deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.die.tumbling { animation: none; }
	}
</style>
