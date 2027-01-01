<script lang="ts">
	let { value, rolling }: { value: number; rolling: boolean } = $props();

	// Rotation that brings each face to the front of the viewer.
	const FRONT_ROT: Record<number, [number, number]> = {
		1: [0, 0],
		2: [-90, 0],
		3: [0, -90],
		4: [0, 90],
		5: [90, 0],
		6: [0, 180],
	};
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateY(0deg) translateZ(28px)",
		6: "rotateY(180deg) translateZ(28px)",
		3: "rotateY(90deg) translateZ(28px)",
		4: "rotateY(-90deg) translateZ(28px)",
		2: "rotateX(90deg) translateZ(28px)",
		5: "rotateX(-90deg) translateZ(28px)",
	};
	const PIPS: Record<number, [number, number][]> = {
		1: [[50, 50]],
		2: [[28, 28], [72, 72]],
		3: [[28, 28], [50, 50], [72, 72]],
		4: [[28, 28], [72, 28], [28, 72], [72, 72]],
		5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
		6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
	};

	let spins = $state(0);
	$effect(() => {
		if (rolling) spins += 1;
	});
	const [rx, ry] = $derived(FRONT_ROT[value] ?? [0, 0]);
	const transform = $derived(`rotateX(${rx + 360 * spins}deg) rotateY(${ry + 360 * spins}deg)`);
</script>

<div class="dice-scene" aria-label={`Die showing ${value}`} role="img">
	<div class="dice-cube" style={`transform:${transform}`}>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="dice-face" style={`transform:${FACE_TRANSFORM[face]}`}>
				{#each PIPS[face] as pip (pip.join("-"))}
					<span class="pip" style={`left:${pip[0]}%;top:${pip[1]}%`}></span>
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		width: 56px;
		height: 56px;
		perspective: 400px;
	}
	.dice-cube {
		position: relative;
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
		transition: transform 700ms cubic-bezier(0.2, 0.8, 0.25, 1);
	}
	.dice-face {
		position: absolute;
		inset: 0;
		display: block;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.15);
	}
	.pip {
		position: absolute;
		width: 9px;
		height: 9px;
		border-radius: 999px;
		transform: translate(-50%, -50%);
		background: var(--signal-ion);
		box-shadow: 0 0 6px rgba(75, 225, 255, 0.7);
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube {
			transition: none;
		}
	}
</style>
